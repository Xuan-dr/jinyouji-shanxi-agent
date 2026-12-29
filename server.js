#!/usr/bin/env node
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { config, llmConfigured } = require('./src/config');
const userApi = require('./src/user-config');
const { initVoiceRuntime, transcribeAudio, synthesizeSpeech, VoiceError } = require('./src/voice');
const {
  analyzeQuery,
} = require('./src/analyzer');
const { generateDemoAnswer } = require('./src/demo-engine');
const {
  buildModelMessages,
  streamModelResponse,
} = require('./src/llm');
const {
  attractionSummary,
  attractionDetail,
  serializeKnowledgeBase,
  dataStats,
  getAttraction,
} = require('./src/knowledge');

const APP_NAME = '晋游记';
const APP_VERSION = '0.1.0-preview';
const PUBLIC_DIR = path.join(config.root, 'public');
const runtime = initVoiceRuntime();
const sessions = new Map();
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_SESSIONS = 200;
const DEMO_STREAM_DELAY_MS = Number(process.env.DEMO_STREAM_DELAY_MS) || 14;
const MAX_CHAT_BODY = 320 * 1024;
const serverMode = llmConfigured() ? 'vendor' : 'demo';

const INTENT_LABELS = {
  greeting: '问候',
  capability: '能力介绍',
  route: '路线规划',
  attraction: '景点问答',
  city: '城市玩法',
  food: '山西美食',
  season: '季节与天气',
  transport: '交通方式',
  budget: '费用预算',
  tips: '实用提醒',
  overview: '山西概览',
  'followup-day': '追问某一天',
  'plan-practical': '追问门票与预算',
  'plan-transport': '追问交通',
  'plan-stay': '追问住宿',
  'plan-refine': '调整节奏',
  general: '一般咨询',
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function securityHeaders() {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; media-src 'self' blob: data:; font-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  };
}

function setHeaders(res, extra = {}) {
  for (const [key, value] of Object.entries({ ...securityHeaders(), ...extra })) {
    res.setHeader(key, value);
  }
}

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  setHeaders(res, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.writeHead(status);
  res.end(body);
}

function sanitizeSessionId(input) {
  if (typeof input !== 'string') return null;
  return /^[A-Za-z0-9_-]{8,80}$/.test(input) ? input : null;
}

function getSession(id) {
  if (!id) return null;
  const session = sessions.get(id);
  if (!session) return null;
  if (Date.now() - (session.updatedAt || 0) > SESSION_TTL_MS) {
    sessions.delete(id);
    return null;
  }
  session.updatedAt = Date.now();
  sessions.set(id, session);
  return session;
}

function updateSession(id, patch) {
  if (!id || !patch || Object.keys(patch).length === 0) return;
  const current = sessions.get(id) || {};
  const next = { ...current, ...patch, updatedAt: Date.now() };
  sessions.set(id, next);
  if (sessions.size > MAX_SESSIONS) {
    const oldest = Array.from(sessions.entries()).sort(
      (a, b) => (a[1].updatedAt || 0) - (b[1].updatedAt || 0),
    )[0];
    if (oldest) sessions.delete(oldest[0]);
  }
}

function cleanupSessions() {
  const cutoff = Date.now() - SESSION_TTL_MS;
  for (const [id, session] of sessions.entries()) {
    if ((session.updatedAt || 0) < cutoff) sessions.delete(id);
  }
}
setInterval(cleanupSessions, 20 * 60 * 1000).unref();

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
      try {
        req.destroy();
      } catch {
        // ignore
      }
    };
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        const error = new Error('请求内容过大');
        error.statusCode = 413;
        fail(error);
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on('error', fail);
    req.on('aborted', () => {
      const error = new Error('请求已中断');
      error.statusCode = 499;
      fail(error);
    });
  });
}

async function readJson(req, limit = 64 * 1024) {
  const buffer = await readBody(req, limit);
  if (!buffer.length) return {};
  try {
    return JSON.parse(buffer.toString('utf8'));
  } catch {
    const error = new Error('JSON 格式不正确');
    error.statusCode = 400;
    throw error;
  }
}

function unique(items) {
  return Array.from(new Set(items.filter(Boolean)));
}

function sourceItems(ids) {
  return unique(ids || [])
    .map((id) => getAttraction(id))
    .filter(Boolean)
    .map(attractionSummary);
}

function normalizeClientMessages(messages) {
  if (!Array.isArray(messages)) return [];
  return messages
    .filter((message) => message && ['user', 'assistant'].includes(message.role))
    .filter((message) => typeof message.content === 'string')
    .slice(-12)
    .map((message) => ({
      role: message.role,
      content: message.content.trim().slice(0, 4000),
    }))
    .filter((message) => message.content);
}

function writeSse(res, event, data) {
  if (res.writableEnded || res.destroyed) return false;
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    return true;
  } catch {
    return false;
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function splitForStreaming(text) {
  const pieces = String(text || '')
    .split(/(?<=[。！？!?；;])|(?<=\n)/)
    .filter((piece) => piece.length);
  const result = [];
  for (const piece of pieces) {
    if (piece.length <= 52) {
      result.push(piece);
      continue;
    }
    const segments = piece.split(/(?<=[，,、：:])/).filter(Boolean);
    let buffer = '';
    for (const segment of segments) {
      if ((buffer + segment).length > 34 && buffer) {
        result.push(buffer);
        buffer = '';
      }
      buffer += segment;
    }
    if (buffer) result.push(buffer);
  }
  return result;
}

function voiceMeta() {
  return {
    asr: {
      mode: runtime.asr.mode,
      vendor: runtime.asr.vendor,
      local: runtime.asr.local,
      fallbackLocal: runtime.asr.fallbackLocal,
    },
    tts: {
      mode: runtime.tts.mode,
      vendor: runtime.tts.vendor,
    },
  };
}

function publicStatus(visitorId) {
  const personalApi = userApi.getPublicConfig(visitorId);
  const turn = userApi.getTurnContext(visitorId);
  const mode = turn.llm ? 'vendor' : 'demo';
  return {
    ok: true,
    app: { name: APP_NAME, version: APP_VERSION, stage: 'preview' },
    mode,
    provider: turn.llm ? turn.llm.providerName : '本地演示引擎',
    model: turn.llm ? turn.llm.model : null,
    personal: Boolean(turn.personal),
    personalApi,
    knowledge: {
      ...dataStats(),
      provinces: 1,
    },
    voice: voiceMeta(),
    serverTime: new Date().toISOString(),
    disclaimer: '票价、开放时间与预约政策可能调整，请以景区官方最新公示为准。',
  };
}

function stageEvent(send, key, label, state, detail = '') {
  send('stage', { key, label, detail, state });
}

function intentStagePlan(analysis) {
  const plan = [];
  plan.push({
    key: 'understand',
    label: '理解你的问题',
    detail: `意图：${INTENT_LABELS[analysis.intent] || '咨询'}`,
    delay: 80,
  });
  if (['greeting', 'capability'].includes(analysis.intent)) {
    return plan;
  }
  if (
    ['followup-day', 'plan-practical', 'plan-transport', 'plan-stay', 'plan-refine'].includes(
      analysis.intent,
    )
  ) {
    plan.push({
      key: 'review',
      label: '回看这版行程',
      detail: analysis.plan ? `${analysis.plan.days} 天方案` : '结合上一版路线',
      delay: 110,
    });
    return plan;
  }
  plan.push({
    key: 'retrieve',
    label: '查阅山西知识',
    detail: `参考 ${Math.max(analysis.contextIds.length, analysis.sources.length, 1)} 条知识`,
    delay: 110,
  });
  if (analysis.intent === 'route' && analysis.plan) {
    plan.push({
      key: 'plan',
      label: '规划路线',
      detail: `${analysis.plan.days} 天 · ${analysis.plan.route.length} 站`,
      delay: 130,
    });
  }
  return plan;
}

async function handleChat(req, res) {
  let body;
  try {
    body = await readJson(req, MAX_CHAT_BODY);
  } catch (error) {
    sendJson(res, error.statusCode || 400, { error: error.message, code: 'BAD_REQUEST' });
    return;
  }

  const clientMessages = normalizeClientMessages(body.messages);
  if (!clientMessages.length) {
    sendJson(res, 400, { error: '至少需要一条用户消息', code: 'NO_MESSAGES' });
    return;
  }
  const lastMessage = clientMessages[clientMessages.length - 1];
  if (lastMessage.role !== 'user' || !lastMessage.content) {
    sendJson(res, 400, { error: '最后一条消息必须来自用户', code: 'LAST_MESSAGE_NOT_USER' });
    return;
  }

  const providedSessionId = sanitizeSessionId(body.sessionId);
  const sessionId = providedSessionId || crypto.randomUUID();
  const voice = Boolean(body.voice);
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  const sessionBefore = getSession(sessionId) || {};
  const turnContext = userApi.getTurnContext(req.visitorId);
  const activeLlm = turnContext.llm;
  const chatMode = activeLlm ? 'vendor' : 'demo';
  const abortController = new AbortController();
  let heartbeat = null;
  let closed = false;
  let sseStarted = false;
  let finalMode = chatMode;
  let fallbackUsed = false;
  let finalIntent = 'general';
  let emittedChars = 0;

  const markClosed = () => {
    closed = true;
    if (!res.writableEnded) abortController.abort(new Error('client disconnected'));
  };
  res.on('close', markClosed);
  req.on('aborted', markClosed);

  const send = (event, data) => {
    if (closed || res.destroyed) return false;
    return writeSse(res, event, data);
  };

  try {
    const analysis = analyzeQuery(lastMessage.content, { session: sessionBefore, voice });
    finalIntent = analysis.intent;
    const promptSession = { ...sessionBefore, ...analysis.sessionPatch };
    updateSession(sessionId, analysis.sessionPatch);

    setHeaders(res, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.writeHead(200);
    sseStarted = true;
    res.write(': connected\n\n');
    heartbeat = setInterval(() => {
      if (!closed) {
        try {
          res.write(': keep-alive\n\n');
        } catch {
          // ignore
        }
      }
    }, 15000);

    const metaFor = (mode, extra = {}) => ({
      requestId,
      sessionId,
      mode,
      provider: mode === 'vendor' && activeLlm ? activeLlm.providerName : '本地演示引擎',
      model: mode === 'vendor' && activeLlm ? activeLlm.model : null,
      personal: mode === 'vendor' ? Boolean(turnContext.personal) : false,
      intent: analysis.intent,
      voice,
      knowledge: dataStats(),
      ...extra,
    });

    send('meta', metaFor(finalMode, { voiceRuntime: voiceMeta() }));

    const stages = intentStagePlan(analysis);
    for (const stage of stages) {
      if (closed) return;
      stageEvent(send, stage.key, stage.label, 'running', stage.detail);
      await wait(stage.delay);
      if (closed) return;
      stageEvent(send, stage.key, stage.label, 'done', stage.detail);
      if (stage.key === 'retrieve' && analysis.sources.length) {
        send('sources', { items: sourceItems(analysis.sources) });
      }
      if (stage.key === 'plan' && analysis.plan) {
        send('plan', { plan: analysis.plan });
      }
      if (stage.key === 'review' && analysis.sources.length) {
        send('sources', { items: sourceItems(analysis.sources) });
      }
    }
    if (analysis.plan && !stages.some((stage) => stage.key === 'plan')) {
      // 兜底：路线意图如果只生成了方案而没走到 plan stage，也要把卡片发给前端。
      send('plan', { plan: analysis.plan });
    }

    if (closed) return;
    const composeDetail = activeLlm
      ? `${activeLlm.providerName} · ${activeLlm.model} · ${turnContext.personal ? '你的 API' : '后端模型'}流式生成`
      : '本地知识库 · 逐句流式回答';
    stageEvent(send, 'compose', '组织回答', 'running', composeDetail);

    const runDemo = async (fallback = false) => {
      finalMode = 'demo';
      if (fallback) fallbackUsed = true;
      if (fallback) {
        send('meta', metaFor('demo', { fallback: true }));
        send('notice', {
          text: '模型接口暂时不可用，已切换到本地演示引擎回答。',
          tone: 'warn',
        });
        stageEvent(send, 'compose', '切换本地引擎', 'running', '保留已经做的检索与路线规划');
      }
      const answer = generateDemoAnswer(analysis, promptSession);
      const pieces = splitForStreaming(answer);
      for (const piece of pieces) {
        if (closed) return;
        emittedChars += piece.length;
        send('delta', { text: piece });
        await wait(DEMO_STREAM_DELAY_MS);
      }
    };

    if (activeLlm) {
      try {
        const messages = buildModelMessages(analysis, promptSession, clientMessages);
        let hadDelta = false;
        for await (const content of streamModelResponse({
          messages,
          signal: abortController.signal,
          llm: activeLlm,
        })) {
          if (closed) return;
          if (!content) continue;
          hadDelta = true;
          emittedChars += content.length;
          send('delta', { text: content });
        }
        if (!hadDelta) {
          throw new Error('模型没有返回内容');
        }
      } catch (error) {
        if (closed) return;
        if (error?.name === 'AbortError') {
          send('notice', { text: '已停止生成。', tone: 'info' });
          finalMode = 'vendor';
        } else if (!emittedChars) {
          console.warn(`[llm] fallback: ${String(error?.detail || error?.message || error).slice(0, 400)}`);
          await runDemo(true);
        } else {
          console.warn(`[llm] interrupted: ${String(error?.detail || error?.message || error).slice(0, 400)}`);
          send('notice', { text: '模型连接中断，已保留当前生成的内容。', tone: 'warn' });
          finalMode = 'vendor';
        }
      }
    } else {
      await runDemo(false);
    }

    if (closed) return;
    stageEvent(send, 'compose', '组织回答', 'done', finalMode === 'vendor' ? '模型流式生成完成' : '本地知识库回答完成');
    const done = send('done', {
      requestId,
      mode: finalMode,
      fallback: fallbackUsed,
      elapsedMs: Date.now() - startedAt,
    });
    if (!done) return;
    console.log(
      `[chat] ${requestId.slice(0, 8)} mode=${finalMode}${fallbackUsed ? ' fallback' : ''} intent=${finalIntent} ms=${Date.now() - startedAt} chars=${emittedChars}`,
    );
  } catch (error) {
    if (!closed) {
      console.error(`[chat] error: ${String(error?.stack || error).slice(0, 800)}`);
      if (!sseStarted) {
        if (!res.writableEnded) sendJson(res, 500, { error: '服务暂时不可用，请稍后再试', code: 'INTERNAL_ERROR' });
      } else {
        send('error', { message: '服务暂时不可用，请稍后再试', code: 'INTERNAL_ERROR' });
        send('done', { requestId, mode: finalMode, fallback: fallbackUsed, elapsedMs: Date.now() - startedAt });
      }
    }
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    if (!res.writableEnded) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
  }
}

async function handleTranscribe(req, res) {
  if (runtime.asr.mode === 'none') {
    sendJson(res, 503, { error: '后端没有可用的语音识别服务', code: 'ASR_NOT_CONFIGURED' });
    return;
  }
  let buffer;
  try {
    buffer = await readBody(req, 20 * 1024 * 1024);
  } catch (error) {
    sendJson(res, error.statusCode || 400, { error: error.message || '读取音频失败', code: 'BAD_AUDIO' });
    return;
  }
  try {
    const result = await transcribeAudio(buffer, req.headers['content-type'], runtime);
    console.log(`[voice] transcribe engine=${result.engine} chars=${result.text.length}`);
    sendJson(res, 200, result);
  } catch (error) {
    if (error instanceof VoiceError) {
      if (error.detail) console.warn(`[voice] transcribe detail: ${String(error.detail).slice(0, 300)}`);
      sendJson(res, error.statusCode || 500, { error: error.message, code: error.code });
    } else {
      console.error(`[voice] transcribe error: ${String(error?.stack || error).slice(0, 500)}`);
      sendJson(res, 500, { error: '语音识别失败', code: 'ASR_ERROR' });
    }
  }
}

async function handleSynthesize(req, res) {
  if (runtime.tts.mode !== 'vendor') {
    sendJson(res, 503, { error: '后端未配置 TTS API', code: 'TTS_NOT_CONFIGURED' });
    return;
  }
  let body;
  try {
    body = await readJson(req, 16 * 1024);
  } catch (error) {
    sendJson(res, error.statusCode || 400, { error: error.message, code: 'BAD_REQUEST' });
    return;
  }
  try {
    const result = await synthesizeSpeech(body.text, runtime);
    setHeaders(res, {
      'Content-Type': result.contentType,
      'Content-Length': result.buffer.length,
      'Cache-Control': 'no-store',
    });
    res.writeHead(200);
    res.end(result.buffer);
  } catch (error) {
    if (error instanceof VoiceError) {
      if (error.detail) console.warn(`[voice] tts detail: ${String(error.detail).slice(0, 300)}`);
      sendJson(res, error.statusCode || 500, { error: error.message, code: error.code });
    } else {
      console.error(`[voice] tts error: ${String(error?.stack || error).slice(0, 500)}`);
      sendJson(res, 500, { error: '语音合成失败', code: 'TTS_ERROR' });
    }
  }
}

async function handleSettings(req, res) {
  if (req.method === 'GET') {
    const api = userApi.getPublicConfig(req.visitorId);
    const turn = userApi.getTurnContext(req.visitorId);
    sendJson(res, 200, {
      ok: true,
      api,
      mode: turn.llm ? 'vendor' : 'demo',
      provider: turn.llm ? turn.llm.providerName : '本地演示引擎',
      model: turn.llm ? turn.llm.model : null,
      personal: Boolean(turn.personal),
      forceDemo: Boolean(config.forceDemo),
    });
    return;
  }
  if (req.method === 'DELETE') {
    userApi.clearPersonalApi(req.visitorId);
    sendJson(res, 200, { ok: true, api: { configured: false } });
    return;
  }
  if (req.method === 'POST') {
    let body;
    try {
      body = await readJson(req, 16 * 1024);
    } catch (error) {
      sendJson(res, error.statusCode || 400, { error: error.message || '请求内容不正确', code: 'BAD_REQUEST' });
      return;
    }
    try {
      const api = await userApi.savePersonalApi(req.visitorId, {
        baseUrl: body.baseUrl,
        model: body.model,
        apiKey: body.apiKey,
      });
      console.log(`[api-key] personal config enabled provider=${api.providerName} model=${api.model}`);
      sendJson(res, 200, {
        ok: true,
        api,
        mode: 'vendor',
        provider: api.providerName,
        model: api.model,
        personal: true,
      });
    } catch (error) {
      if (error instanceof userApi.UserApiError) {
        console.warn(`[api-key] ${error.code || 'failed'}: ${String(error.message || '').slice(0, 200)}`);
        sendJson(res, error.statusCode || 400, {
          error: error.message || 'API 配置没有通过校验',
          code: error.code || 'API_SETTINGS_ERROR',
        });
      } else {
        console.error(`[api-key] unexpected error: ${String(error?.stack || error).slice(0, 500)}`);
        sendJson(res, 500, { error: '保存 API 配置时出现了问题', code: 'API_SETTINGS_ERROR' });
      }
    }
    return;
  }
  sendJson(res, 405, { error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' });
}

function serveStatic(req, res, pathname) {
  if (!['GET', 'HEAD'].includes(req.method)) {
    sendJson(res, 405, { error: 'Method not allowed', code: 'METHOD_NOT_ALLOWED' });
    return;
  }
  try {
    const normalized = decodeURIComponent(pathname);
    const relative = normalized === '/' ? 'index.html' : normalized.replace(/^\/+/, '');
    if (relative.includes('\0')) {
      sendJson(res, 400, { error: 'Bad path', code: 'BAD_PATH' });
      return;
    }
    const resolved = path.resolve(PUBLIC_DIR, relative);
    if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== PUBLIC_DIR) {
      sendJson(res, 403, { error: 'Forbidden', code: 'FORBIDDEN' });
      return;
    }
    let stat;
    try {
      stat = fs.statSync(resolved);
    } catch {
      sendJson(res, 404, { error: 'Not found', code: 'NOT_FOUND' });
      return;
    }
    if (!stat.isFile()) {
      sendJson(res, 404, { error: 'Not found', code: 'NOT_FOUND' });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    setHeaders(res, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
    });
    res.writeHead(200);
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(resolved);
    stream.on('error', () => {
      if (!res.writableEnded) res.end();
    });
    stream.pipe(res);
  } catch (error) {
    sendJson(res, 400, { error: 'Bad path', code: 'BAD_PATH' });
  }
}

async function handleApi(req, res, pathname) {
  const visitorId = userApi.ensureVisitorCookie(req, res);
  if (req.method === 'GET' && (pathname === '/api/status' || pathname === '/api/health')) {
    sendJson(res, 200, publicStatus(visitorId));
    return;
  }
  if (req.method === 'GET' && pathname === '/api/knowledge') {
    sendJson(res, 200, serializeKnowledgeBase());
    return;
  }
  const attractionMatch = pathname.match(/^\/api\/attractions\/([^/]+)$/);
  if (req.method === 'GET' && attractionMatch) {
    let id;
    try {
      id = decodeURIComponent(attractionMatch[1]);
    } catch {
      id = attractionMatch[1];
    }
    const attr = getAttraction(id);
    if (!attr) {
      sendJson(res, 404, { error: '没有找到这个景点', code: 'ATTRACTION_NOT_FOUND' });
      return;
    }
    sendJson(res, 200, attractionDetail(attr));
    return;
  }
  if (['GET', 'POST', 'DELETE'].includes(req.method) && pathname === '/api/settings') {
    await handleSettings(req, res);
    return;
  }
  if (req.method === 'POST' && pathname === '/api/chat') {
    await handleChat(req, res);
    return;
  }
  if (req.method === 'POST' && pathname === '/api/voice/transcribe') {
    await handleTranscribe(req, res);
    return;
  }
  if (req.method === 'POST' && pathname === '/api/voice/synthesize') {
    await handleSynthesize(req, res);
    return;
  }
  sendJson(res, 404, { error: 'API 接口不存在', code: 'API_NOT_FOUND' });
}

const server = http.createServer(async (req, res) => {
  let pathname;
  try {
    const host = req.headers.host || `127.0.0.1:${config.port}`;
    pathname = decodeURIComponent(new URL(req.url, `http://${host}`).pathname);
  } catch {
    sendJson(res, 400, { error: '请求地址不正确', code: 'BAD_URL' });
    return;
  }
  if (pathname.startsWith('/api/')) {
    try {
      await handleApi(req, res, pathname);
    } catch (error) {
      console.error(`[api] ${String(error?.stack || error).slice(0, 600)}`);
      if (!res.headersSent) sendJson(res, 500, { error: '服务暂时不可用', code: 'INTERNAL_ERROR' });
      else if (!res.writableEnded) res.end();
    }
    return;
  }
  serveStatic(req, res, pathname);
});

server.onerror = (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`端口 ${config.port} 已被占用，请设置 PORT=其他端口 后重试。`);
  } else {
    console.error(`服务启动失败: ${error.message}`);
  }
};

server.listen(config.port, config.host, () => {
  console.log('');
  console.log(`  ${APP_NAME} · 山西旅行智能体（${APP_VERSION}）`);
  console.log(`  地址: http://127.0.0.1:${config.port}`);
  console.log(`  模式: ${serverMode === 'vendor' ? `已接入 ${config.llm.providerName} / ${config.llm.model}` : '演示引擎（访客可在页面填写自己的 API）'}`);
  console.log(`  知识库: ${dataStats().attractions} 处景点 / ${dataStats().cities} 个地市 / ${dataStats().foods} 种风物`);
  console.log(`  语音: ASR=${runtime.asr.mode} · TTS=${runtime.tts.mode}`);
  if (runtime.asr.mode === 'local') console.log('  本地语音识别: Vosk 小模型（后端识别）');
  console.log('');
});

function shutdown() {
  console.log('\n正在关闭预览服务…');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
