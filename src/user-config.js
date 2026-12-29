const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');
const { config, endpoint, providerLabel } = require('./config');

/**
 * 访客自己的模型 API 配置。
 *
 * - 每个浏览器通过一个随机、HttpOnly 的访客 Cookie 关联到服务端内存里的配置；
 * - API Key 不写日志、不回传、不进入页面源码；
 * - 服务端只用它向访客指定的 OpenAI 兼容接口发起请求；
 * - 服务重启后内存配置会清空。正式产品应换成带登录与加密存储的数据库。
 */

const COOKIE_NAME = 'jy_visitor';
const COOKIE_MAX_AGE_SECONDS = 24 * 60 * 60;
const CONFIG_TTL_MS = COOKIE_MAX_AGE_SECONDS * 1000;
const MAX_CONFIGS = 400;
const TEST_TIMEOUT_MS = 20000;
const storedConfigs = new Map();

class UserApiError extends Error {
  constructor(message, statusCode = 400, code = 'USER_API_ERROR', detail = '') {
    super(message);
    this.name = 'UserApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.detail = detail;
  }
}

function parseCookies(header) {
  const result = {};
  if (!header) return result;
  for (const part of String(header).split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    const rawValue = part.slice(separator + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }
  return result;
}

function shouldUseSecureCookie(req) {
  const forwarded = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (forwarded === 'https' || Boolean(req.socket && req.socket.encrypted)) return true;
  const hostHeader = String(req.headers.host || '').toLowerCase();
  if (!hostHeader) return false;
  const host = hostHeader.startsWith('[')
    ? hostHeader.slice(0, hostHeader.indexOf(']') + 1)
    : hostHeader.split(':')[0];
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '0.0.0.0') {
    return false;
  }
  const family = net.isIP(host.replace(/^\[|\]$/g, ''));
  if (family === 4) {
    const octets = host.split('.').map(Number);
    const a = octets[0];
    const b = octets[1];
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 169 && b === 254) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
  }
  if (family === 6) {
    const lower = host.replace(/^\[|\]$/g, '').toLowerCase();
    if (lower === '::1' || lower.startsWith('fe80') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return false;
    }
  }
  // 非本机/内网主机默认视为公网 HTTPS 部署；公共隧道会把 Host 传过来。
  return true;
}

function ensureVisitorCookie(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  let visitorId = cookies[COOKIE_NAME];
  if (!visitorId || !/^[A-Za-z0-9_-]{20,100}$/.test(visitorId)) {
    visitorId = crypto.randomBytes(24).toString('base64url');
    const parts = [
      `${COOKIE_NAME}=${visitorId}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${COOKIE_MAX_AGE_SECONDS}`,
    ];
    if (shouldUseSecureCookie(req)) parts.push('Secure');
    res.setHeader('Set-Cookie', parts.join('; '));
  }
  req.visitorId = visitorId;
  return visitorId;
}

function pruneConfigs() {
  const now = Date.now();
  for (const [id, item] of storedConfigs.entries()) {
    if (now - (item.lastUsedAt || 0) > CONFIG_TTL_MS) storedConfigs.delete(id);
  }
  if (storedConfigs.size > MAX_CONFIGS) {
    const oldest = Array.from(storedConfigs.entries()).sort(
      (a, b) => (a[1].lastUsedAt || 0) - (b[1].lastUsedAt || 0),
    );
    while (storedConfigs.size > MAX_CONFIGS && oldest.length) {
      const [id] = oldest.shift();
      storedConfigs.delete(id);
    }
  }
}

function getUserConfig(visitorId) {
  if (!visitorId) return null;
  const entry = storedConfigs.get(visitorId);
  if (!entry) return null;
  if (Date.now() - (entry.lastUsedAt || 0) > CONFIG_TTL_MS) {
    storedConfigs.delete(visitorId);
    return null;
  }
  entry.lastUsedAt = Date.now();
  return entry;
}

function keySuffix(apiKey) {
  const key = String(apiKey || '');
  if (key.length < 12) return '••••';
  return key.slice(-4);
}

function publicApiMeta(entry) {
  if (!entry) return { configured: false };
  return {
    configured: true,
    providerName: entry.providerName,
    model: entry.model,
    baseUrl: entry.baseUrl,
    keySuffix: keySuffix(entry.apiKey),
    updatedAt: new Date(entry.updatedAt).toISOString(),
    expiresAt: new Date(entry.lastUsedAt + CONFIG_TTL_MS).toISOString(),
  };
}

function getPublicConfig(visitorId) {
  return publicApiMeta(getUserConfig(visitorId));
}

function llmFromEntry(entry) {
  if (!entry) return null;
  return {
    apiKey: entry.apiKey,
    baseUrl: entry.baseUrl,
    endpoint: entry.endpoint,
    model: entry.model,
    providerName: entry.providerName,
    temperature: config.llm.temperature,
    maxTokens: config.llm.maxTokens,
    timeoutMs: config.llm.timeoutMs,
  };
}

function getPersonalLlm(visitorId) {
  if (config.forceDemo) return null;
  return llmFromEntry(getUserConfig(visitorId));
}

function getGlobalLlm() {
  if (config.forceDemo || !config.llm.apiKey) return null;
  return config.llm;
}

function isDisallowedIp(rawAddress) {
  const address = String(rawAddress || '').trim();
  const family = net.isIP(address);
  if (family === 4) {
    const octets = address.split('.').map(Number);
    if (octets.length !== 4 || octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) {
      return true;
    }
    const [a, b, c] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
    if (a === 192 && b === 88 && c === 99) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a === 198 && b === 51 && c === 100) return true;
    if (a === 203 && b === 0 && c === 113) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    const lower = address.toLowerCase();
    const firstGroup = parseInt(lower.split(':')[0], 16);
    // 只接受 2000::/3 全球单播地址；回环、ULA、链路本地、IPv4 映射等一律拒绝。
    if (!Number.isFinite(firstGroup) || firstGroup < 0x2000 || firstGroup > 0x3fff) return true;
    if (lower.startsWith('2001:db8') || lower.startsWith('2001:10') || lower.startsWith('2001:20')) return true;
    if (lower.startsWith('2001:0:') || lower.startsWith('2001:0000:')) return true;
    return false;
  }
  return true;
}

function lookupAddresses(hostname) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error('域名解析超时'));
    }, 5000);
    dns
      .lookup(hostname, { all: true, verbatim: true })
      .then((addresses) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(addresses);
      })
      .catch((error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      });
  });
}

async function verifyEndpointSafety(entry) {
  if (config.userApiAllowPrivate) return;
  let url;
  try {
    url = new URL(entry.baseUrl);
  } catch {
    throw new UserApiError('Base URL 格式不正确', 400, 'API_BASE_INVALID');
  }
  if (url.protocol !== 'https:') {
    throw new UserApiError('Base URL 必须使用 HTTPS', 400, 'API_BASE_INSECURE');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.lan')
  ) {
    throw new UserApiError('Base URL 不能指向本机或内网地址', 400, 'API_BASE_PRIVATE');
  }
  const literalFamily = net.isIP(hostname);
  if (literalFamily) {
    if (isDisallowedIp(hostname)) {
      throw new UserApiError('Base URL 不能指向本机或内网地址', 400, 'API_BASE_PRIVATE');
    }
    return;
  }
  if (!hostname.includes('.')) {
    throw new UserApiError('Base URL 必须使用公网域名', 400, 'API_BASE_PRIVATE');
  }
  let addresses;
  try {
    addresses = await lookupAddresses(hostname);
  } catch (error) {
    throw new UserApiError('无法解析这个 Base URL 的域名', 400, 'API_DNS_ERROR', String(error?.message || error));
  }
  if (!addresses.length) {
    throw new UserApiError('无法解析这个 Base URL 的域名', 400, 'API_DNS_ERROR');
  }
  if (addresses.some((item) => isDisallowedIp(item.address))) {
    throw new UserApiError('Base URL 不能解析到本机或内网地址', 400, 'API_BASE_PRIVATE');
  }
}

function redact(value, secret) {
  let text = String(value == null ? '' : value);
  const key = String(secret || '');
  if (key) text = text.split(key).join('***');
  return text.slice(0, 500);
}

function normalizeApiInput(input, existing) {
  const baseRaw = String(
    input && input.baseUrl != null ? input.baseUrl : existing?.baseUrl || '',
  ).trim();
  const modelRaw = String(input && input.model != null ? input.model : existing?.model || '').trim();
  const inputKey = String(input && input.apiKey != null ? input.apiKey : '').trim();
  const apiKey = inputKey || (existing?.apiKey || '');
  if (!baseRaw) throw new UserApiError('请填写 Base URL', 400, 'API_BASE_REQUIRED');
  if (!modelRaw) throw new UserApiError('请填写模型名称', 400, 'API_MODEL_REQUIRED');
  if (!apiKey) throw new UserApiError('请填写 API Key', 400, 'API_KEY_REQUIRED');
  if (baseRaw.length > 400) throw new UserApiError('Base URL 太长了', 400, 'API_BASE_INVALID');
  if (modelRaw.length > 120 || /[\u0000-\u001f\u007f]/.test(modelRaw)) {
    throw new UserApiError('模型名称格式不正确', 400, 'API_MODEL_INVALID');
  }
  if (apiKey.length > 1024 || /[\u0000-\u001f\u007f]/.test(apiKey)) {
    throw new UserApiError('API Key 格式不正确', 400, 'API_KEY_INVALID');
  }
  let url;
  try {
    url = new URL(baseRaw);
  } catch {
    throw new UserApiError('Base URL 格式不正确', 400, 'API_BASE_INVALID');
  }
  if (url.protocol !== 'https:' && !(config.userApiAllowPrivate && url.protocol === 'http:')) {
    throw new UserApiError('Base URL 必须使用 HTTPS', 400, 'API_BASE_INSECURE');
  }
  if (url.username || url.password) {
    throw new UserApiError('Base URL 不能包含账号密码', 400, 'API_BASE_INVALID');
  }
  if (url.search || url.hash) {
    throw new UserApiError('Base URL 不要带查询参数或锚点', 400, 'API_BASE_INVALID');
  }
  let pathname = url.pathname.replace(/\/+$/, '');
  if (pathname.endsWith('/chat/completions')) {
    pathname = pathname.slice(0, -'/chat/completions'.length).replace(/\/+$/, '');
  }
  url.pathname = pathname || '/';
  url.search = '';
  url.hash = '';
  const baseUrl = url.toString().replace(/\/+$/, '');
  const rawProvider = providerLabel(baseUrl);
  const providerName = rawProvider.length > 28 ? `${rawProvider.slice(0, 27)}…` : rawProvider;
  return {
    apiKey,
    baseUrl,
    endpoint: endpoint(baseUrl, '/chat/completions'),
    model: modelRaw,
    providerName,
  };
}

function upstreamErrorText(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  try {
    const data = JSON.parse(raw);
    return String(data?.error?.message || data?.message || raw);
  } catch {
    return raw;
  }
}

async function testConnection(entry) {
  await verifyEndpointSafety(entry);
  const startedAt = Date.now();
  let response;
  try {
    response = await fetch(entry.endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${entry.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: entry.model,
        messages: [{ role: 'user', content: '只回复两个字符：OK' }],
        stream: false,
      }),
      signal: AbortSignal.timeout(TEST_TIMEOUT_MS),
    });
  } catch (error) {
    if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new UserApiError('连接超时：接口在 20 秒内没有响应', 504, 'API_TEST_TIMEOUT');
    }
    throw new UserApiError(
      '连不上这个 API 地址，请检查 Base URL 和网络',
      502,
      'API_TEST_UNREACHABLE',
      redact(error?.cause?.message || error?.message || error, entry.apiKey),
    );
  }

  const bodyText = await response.text().catch(() => '');
  if (!response.ok) {
    let message = `模型接口返回 HTTP ${response.status}`;
    let code = 'API_TEST_FAILED';
    if (response.status === 401 || response.status === 403) {
      message = 'API Key 无效，或没有调用这个模型的权限';
      code = 'API_TEST_AUTH_FAILED';
    } else if (response.status === 404) {
      message = '接口地址或模型不存在，请检查 Base URL（是否包含 /v1）和模型名称';
      code = 'API_TEST_NOT_FOUND';
    } else if (response.status === 429) {
      message = 'API 额度不足或请求过于频繁，请稍后再试';
      code = 'API_TEST_RATE_LIMITED';
    }
    throw new UserApiError(
      message,
      502,
      code,
      redact(upstreamErrorText(bodyText), entry.apiKey),
    );
  }

  let parsed = null;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    parsed = null;
  }
  if (parsed && parsed.error) {
    const message = parsed.error.message || parsed.message || '模型接口返回了错误';
    throw new UserApiError('模型接口返回了错误', 502, 'API_TEST_UPSTREAM_ERROR', redact(message, entry.apiKey));
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new UserApiError('接口返回的不是有效 JSON，请检查 Base URL', 502, 'API_TEST_BAD_RESPONSE');
  }
  if (!Array.isArray(parsed.choices) || !parsed.choices.length) {
    throw new UserApiError(
      '这个接口没有返回 OpenAI 兼容的 choices，无法作为聊天模型使用',
      502,
      'API_TEST_INCOMPATIBLE',
    );
  }
  return { latencyMs: Date.now() - startedAt };
}

async function savePersonalApi(visitorId, input) {
  if (!visitorId) throw new UserApiError('缺少访客标识', 400, 'VISITOR_MISSING');
  if (config.forceDemo) {
    throw new UserApiError('服务端当前开启了强制演示模式，暂不接受个人 API', 503, 'FORCE_DEMO');
  }
  const existing = getUserConfig(visitorId);
  const normalized = normalizeApiInput(input, existing);
  await testConnection(normalized);
  const now = Date.now();
  storedConfigs.set(visitorId, {
    ...normalized,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
    lastUsedAt: now,
  });
  pruneConfigs();
  return publicApiMeta(storedConfigs.get(visitorId));
}

function clearPersonalApi(visitorId) {
  if (!visitorId) return;
  storedConfigs.delete(visitorId);
}

function getTurnContext(visitorId) {
  const personal = getPersonalLlm(visitorId);
  const global = personal ? null : getGlobalLlm();
  return { personal: Boolean(personal), llm: personal || global };
}

setInterval(pruneConfigs, 10 * 60 * 1000).unref();

module.exports = {
  UserApiError,
  ensureVisitorCookie,
  getUserConfig,
  getPublicConfig,
  getPersonalLlm,
  getTurnContext,
  getGlobalLlm,
  llmFromEntry,
  savePersonalApi,
  clearPersonalApi,
  normalizeApiInput,
  testConnection,
};
