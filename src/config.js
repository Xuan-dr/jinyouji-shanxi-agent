const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function parseEnvValue(raw) {
  let value = raw.trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return value.replace(/\\n/g, '\n');
}

function loadEnvFile(filePath = path.join(ROOT, '.env')) {
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] === undefined) {
      process.env[key] = parseEnvValue(rawValue);
    }
  }
}

loadEnvFile();

function cleanBaseUrl(value, fallback) {
  const base = (value || fallback || '').trim().replace(/\/+$/, '');
  return base;
}

function endpoint(base, suffix) {
  if (!base) return '';
  if (base.endsWith(suffix)) return base;
  return `${base}${suffix}`;
}

function numberFromEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function providerLabel(baseUrl) {
  const raw = String(baseUrl || '');
  if (raw.includes('api.deepseek.com')) return 'DeepSeek';
  if (raw.includes('api.openai.com')) return 'OpenAI';
  if (raw.includes('dashscope.aliyuncs.com')) return '通义千问';
  if (raw.includes('api.moonshot.cn')) return 'Kimi';
  if (raw.includes('ark.cn-beijing.volces.com')) return '豆包';
  if (raw.includes('open.bigmodel.cn')) return '智谱';
  if (raw.includes('api.siliconflow.cn')) return '硅基流动';
  if (raw.includes('api.groq.com')) return 'Groq';
  if (raw.includes('openrouter.ai')) return 'OpenRouter';
  if (raw.includes('generativelanguage.googleapis.com')) return 'Google Gemini';
  if (raw.includes('api.together.xyz')) return 'Together';
  try {
    return new URL(raw).hostname.replace(/^api\./, '');
  } catch {
    return '模型接口';
  }
}

const llmBaseUrl = cleanBaseUrl(process.env.LLM_BASE_URL, 'https://api.deepseek.com/v1');
const asrBaseUrl = cleanBaseUrl(process.env.ASR_BASE_URL, llmBaseUrl);
const ttsBaseUrl = cleanBaseUrl(process.env.TTS_BASE_URL, llmBaseUrl);

const config = {
  root: ROOT,
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT) || 4173,
  forceDemo: process.env.FORCE_DEMO === '1' || process.env.FORCE_DEMO === 'true',
  llm: {
    apiKey: (process.env.LLM_API_KEY || '').trim(),
    baseUrl: llmBaseUrl,
    endpoint: endpoint(llmBaseUrl, '/chat/completions'),
    model: (process.env.LLM_MODEL || 'deepseek-chat').trim(),
    temperature: Number(process.env.LLM_TEMPERATURE) || 0.55,
    maxTokens: Number(process.env.LLM_MAX_TOKENS) || 1400,
    timeoutMs: numberFromEnv('LLM_TIMEOUT_MS', 60000),
    providerName: (process.env.LLM_PROVIDER_NAME || providerLabel(llmBaseUrl)).trim(),
  },
  asr: {
    apiKey: (process.env.ASR_API_KEY || '').trim(),
    baseUrl: asrBaseUrl,
    endpoint: endpoint(asrBaseUrl, '/audio/transcriptions'),
    model: (process.env.ASR_MODEL || 'whisper-1').trim(),
    language: (process.env.ASR_LANGUAGE || 'zh').trim(),
    mode: (process.env.ASR_MODE || 'auto').trim().toLowerCase(),
    timeoutMs: numberFromEnv('ASR_TIMEOUT_MS', 45000),
  },
  tts: {
    apiKey: (process.env.TTS_API_KEY || '').trim(),
    baseUrl: ttsBaseUrl,
    endpoint: endpoint(ttsBaseUrl, '/audio/speech'),
    model: (process.env.TTS_MODEL || 'tts-1').trim(),
    voice: (process.env.TTS_VOICE || 'alloy').trim(),
    format: (process.env.TTS_FORMAT || 'mp3').trim(),
    timeoutMs: numberFromEnv('TTS_TIMEOUT_MS', 30000),
  },
  userApiAllowPrivate: process.env.USER_API_ALLOW_PRIVATE === '1',
  voice: {
    localEnabled: process.env.LOCAL_ASR !== '0',
    modelDir:
      process.env.VOSK_MODEL_DIR ||
      path.join(ROOT, 'models', 'vosk-model-small-cn-0.22'),
    python: process.env.PYTHON_BIN || 'python3',
    ffmpeg: process.env.FFMPEG_BIN || 'ffmpeg',
    worker: path.join(ROOT, 'src', 'voice_worker.py'),
  },
};

function llmConfigured() {
  return Boolean(config.llm.apiKey && !config.forceDemo);
}

function asrVendorConfigured() {
  return Boolean(config.asr.apiKey && config.asr.baseUrl && config.asr.endpoint);
}

function ttsVendorConfigured() {
  return Boolean(config.tts.apiKey && config.tts.baseUrl && config.tts.endpoint);
}

module.exports = {
  config,
  loadEnvFile,
  llmConfigured,
  asrVendorConfigured,
  ttsVendorConfigured,
  endpoint,
  providerLabel,
};
