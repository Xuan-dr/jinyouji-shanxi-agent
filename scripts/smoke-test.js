#!/usr/bin/env node
/* 本地冒烟测试：临时启动演示模式服务，验证知识库、景点详情和流式路线问答。 */
const { spawn } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.TEST_PORT) || 4191;
const BASE = `http://127.0.0.1:${PORT}`;

const child = spawn(process.execPath, ['server.js'], {
  cwd: ROOT,
  env: {
    ...process.env,
    PORT: String(PORT),
    HOST: '127.0.0.1',
    FORCE_DEMO: '1',
    DEMO_STREAM_DELAY_MS: '2',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let childLog = '';
child.stdout.on('data', (chunk) => {
  childLog += chunk.toString();
});
child.stderr.on('data', (chunk) => {
  childLog += chunk.toString();
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function waitForServer() {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE}/api/status`);
      if (response.ok) return;
    } catch (error) {
      // 服务还在启动
    }
    await sleep(200);
  }
  throw new Error(`服务没有在 20 秒内启动：\n${childLog.slice(-1200)}`);
}

async function readChat(question, sessionId) {
  const response = await fetch(`${BASE}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: question }],
      sessionId,
    }),
  });
  assert(response.ok, `chat 返回 ${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const events = [];
  let buffer = '';
  let text = '';
  let sawDone = false;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let separator;
    while ((separator = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, separator);
      buffer = buffer.slice(separator + 2);
      if (!block.trim() || block.startsWith(':')) continue;
      let event = 'message';
      const dataLines = [];
      for (const line of block.split('\n')) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
      }
      if (!dataLines.length) continue;
      let payload;
      try {
        payload = JSON.parse(dataLines.join('\n'));
      } catch (error) {
        continue;
      }
      events.push({ event, payload });
      if (event === 'delta') text += payload.text || '';
      if (event === 'done') sawDone = true;
    }
  }
  return { events, text, sawDone };
}

(async () => {
  try {
    await waitForServer();

    const status = await (await fetch(`${BASE}/api/status`)).json();
    assert(status.mode === 'demo', `期望演示模式，实际 ${status.mode}`);
    assert(status.knowledge.cities === 11, '知识库城市数量不等于 11');
    assert(status.knowledge.attractions === 60, '知识库景点数量不等于 60');
    assert(status.voice, '状态接口没有语音能力字段');

    const settingsRes = await fetch(`${BASE}/api/settings`);
    const settings = await settingsRes.json();
    const visitorCookie = settingsRes.headers.get('set-cookie') || '';
    assert(settingsRes.ok && settings.api && settings.api.configured === false, 'API 设置接口返回不正确');
    assert(/HttpOnly/i.test(visitorCookie), '访客 Cookie 缺少 HttpOnly');
    assert(!visitorCookie.includes('test-key'), 'Cookie 意外包含 API Key');

    const knowledge = await (await fetch(`${BASE}/api/knowledge`)).json();
    assert(knowledge.attractions.length === 60, '景点列表数量不正确');

    const detail = await (await fetch(`${BASE}/api/attractions/yungang`)).json();
    assert(detail.name === '云冈石窟', '景点详情接口返回不正确');
    assert(detail.highlights.length >= 3, '景点详情缺少看点');

    const route = await readChat('从大同、五台山到平遥，6天怎么排？', 'smoke-route-0001');
    const planEvent = route.events.find((item) => item.event === 'plan');
    const metaEvent = route.events.find((item) => item.event === 'meta');
    const sourceEvent = route.events.find((item) => item.event === 'sources');
    assert(metaEvent && metaEvent.payload.mode === 'demo', '路线问答 meta 不正确');
    assert(planEvent && planEvent.payload.plan, '路线问答没有返回 plan');
    assert(planEvent.payload.plan.days === 6, '路线天数不是 6 天');
    assert(planEvent.payload.plan.route.join('-') === '大同-五台山-平遥', '路线顺序不正确');
    assert(route.text.length > 100, '路线回答文字过短');
    assert(sourceEvent && sourceEvent.payload.items.length, '路线问答没有知识卡片');
    assert(route.sawDone, '路线问答没有 done 事件');

    const followup = await readChat('第二天怎么安排', 'smoke-route-0001');
    assert(followup.text.includes('D2'), '追问“第二天”没有返回 D2 行程');

    const attraction = await readChat('云冈石窟门票多少钱？', 'smoke-attr-0001');
    assert(attraction.text.includes('¥120') || attraction.text.includes('120'), '景点门票回答不正确');

    console.log('冒烟测试通过：状态 / 知识库 / 景点详情 / 6 天路线 / 第二天追问 / 景点门票');
    console.log(`- 路线：${planEvent.payload.plan.title}`);
    console.log(`- 路线长度：${route.text.length} 字符，共 ${route.events.length} 个 SSE 事件`);
  } catch (error) {
    console.error(`冒烟测试失败：${error.message}`);
    if (childLog) console.error(childLog.slice(-2000));
    process.exitCode = 1;
  } finally {
    child.kill('SIGTERM');
    setTimeout(() => process.exit(process.exitCode || 0), 300).unref();
  }
})();
