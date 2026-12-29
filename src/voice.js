const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawnSync } = require('child_process');
const { promisify } = require('util');
const {
  config,
  asrVendorConfigured,
  ttsVendorConfigured,
} = require('./config');

const execFileAsync = promisify(execFile);
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;

class VoiceError extends Error {
  constructor(message, statusCode = 500, code = 'VOICE_ERROR', detail = '') {
    super(message);
    this.name = 'VoiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.detail = detail;
  }
}

function localAvailability() {
  const workerExists = fs.existsSync(config.voice.worker);
  const modelDir = config.voice.modelDir;
  const modelExists = fs.existsSync(path.join(modelDir, 'conf')) || fs.existsSync(path.join(modelDir, 'am'));
  const python = spawnSync(config.voice.python, ['-c', 'import vosk, wave'], {
    timeout: 8000,
    encoding: 'utf8',
  });
  const ffmpeg = spawnSync(config.voice.ffmpeg, ['-version'], { timeout: 8000, encoding: 'utf8' });
  const pythonAvailable = python.status === 0;
  const ffmpegAvailable = ffmpeg.status === 0;
  const available =
    Boolean(config.voice.localEnabled) &&
    workerExists &&
    modelExists &&
    pythonAvailable &&
    ffmpegAvailable;
  return {
    available,
    workerExists,
    modelExists,
    modelDir,
    pythonAvailable,
    ffmpegAvailable,
    reason: available
      ? null
      : !config.voice.localEnabled
        ? 'LOCAL_ASR 被禁用'
        : !workerExists
          ? '找不到本地语音脚本'
          : !modelExists
            ? '未找到 Vosk 模型'
            : !pythonAvailable
              ? 'Python 中未安装 vosk'
              : !ffmpegAvailable
                ? '未安装 ffmpeg'
                : '未知原因',
  };
}

function initVoiceRuntime() {
  const local = localAvailability();
  const vendorAsr = asrVendorConfigured();
  const vendorTts = ttsVendorConfigured();
  const requestedMode = config.asr.mode || 'auto';
  let asrMode = 'none';
  if (requestedMode === 'off') asrMode = 'none';
  else if (requestedMode === 'local') asrMode = local.available ? 'local' : 'none';
  else if (requestedMode === 'vendor') asrMode = vendorAsr ? 'vendor' : 'none';
  else asrMode = vendorAsr ? 'vendor' : local.available ? 'local' : 'none';

  return {
    local,
    asr: {
      mode: asrMode,
      vendor: vendorAsr,
      local: local.available,
      requestedMode,
      // auto 模式下，厂商 ASR 失败可以回退到本地识别。
      fallbackLocal: requestedMode === 'auto' && vendorAsr && local.available,
    },
    tts: {
      mode: vendorTts ? 'vendor' : 'browser',
      vendor: vendorTts,
    },
  };
}

function extensionForMime(contentType) {
  const mime = String(contentType || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'm4a';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  return 'webm';
}

function safeTempDir() {
  const base = path.resolve(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(base, 'jinyouji-voice-'));
  const resolved = path.resolve(dir);
  if (!resolved.startsWith(base + path.sep)) {
    throw new VoiceError('无法创建临时目录', 500, 'TEMP_DIR_ERROR');
  }
  return resolved;
}

function removeTempDir(dir) {
  try {
    const base = path.resolve(os.tmpdir());
    const resolved = path.resolve(dir);
    if (resolved.startsWith(base + path.sep)) fs.rmSync(resolved, { recursive: true, force: true });
  } catch {
    // 临时文件清理失败不影响主流程。
  }
}

function upstreamTimeoutSignal(ms) {
  try {
    return AbortSignal.timeout(ms);
  } catch {
    return undefined;
  }
}

async function vendorTranscribe(buffer, contentType) {
  if (!asrVendorConfigured()) {
    throw new VoiceError('后端未配置语音识别 API', 503, 'ASR_NOT_CONFIGURED');
  }
  const form = new FormData();
  const mime = String(contentType || 'audio/webm').split(';')[0] || 'audio/webm';
  const blob = new Blob([buffer], { type: mime });
  form.append('file', blob, `speech.${extensionForMime(contentType)}`);
  form.append('model', config.asr.model);
  if (config.asr.language) form.append('language', config.asr.language);

  let response;
  try {
    response = await fetch(config.asr.endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.asr.apiKey}` },
      body: form,
      signal: upstreamTimeoutSignal(config.asr.timeoutMs),
    });
  } catch (error) {
    throw new VoiceError('语音识别服务暂时不可用', 502, 'ASR_UPSTREAM_UNREACHABLE', String(error?.message || error));
  }
  if (!response.ok) {
    let detail = '';
    try {
      detail = (await response.text()).slice(0, 500);
    } catch {
      // ignore
    }
    throw new VoiceError('语音识别服务返回错误', 502, 'ASR_UPSTREAM_ERROR', `HTTP ${response.status}: ${detail}`);
  }
  let data;
  try {
    data = await response.json();
  } catch (error) {
    throw new VoiceError('语音识别返回格式异常', 502, 'ASR_BAD_RESPONSE', String(error?.message || error));
  }
  const text = String(data?.text || '').trim();
  if (!text) throw new VoiceError('没有识别到清晰语音，请靠近麦克风再说一次', 422, 'ASR_EMPTY');
  return text;
}

async function localTranscribe(buffer, contentType) {
  if (!asrVendorConfigured() && !config.voice.localEnabled) {
    throw new VoiceError('本地语音识别已关闭', 503, 'ASR_NOT_CONFIGURED');
  }
  const tempDir = safeTempDir();
  try {
    const inputPath = path.join(tempDir, `input.${extensionForMime(contentType)}`);
    const wavPath = path.join(tempDir, 'input-16k.wav');
    fs.writeFileSync(inputPath, buffer);
    await execFileAsync(
      config.voice.ffmpeg,
      ['-hide_banner', '-loglevel', 'error', '-y', '-i', inputPath, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wavPath],
      { timeout: 30000, maxBuffer: 2 * 1024 * 1024 },
    );
    const { stdout } = await execFileAsync(
      config.voice.python,
      [config.voice.worker, config.voice.modelDir, wavPath],
      { timeout: 60000, maxBuffer: 2 * 1024 * 1024 },
    );
    const lines = String(stdout || '')
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);
    const parsed = JSON.parse(lines[lines.length - 1] || '{}');
    if (parsed.error) throw new Error(parsed.error);
    const text = String(parsed.text || '').trim();
    if (!text) throw new VoiceError('没有识别到清晰语音，请靠近麦克风再说一次', 422, 'ASR_EMPTY');
    return text;
  } catch (error) {
    if (error instanceof VoiceError) throw error;
    throw new VoiceError('本地语音识别失败', 500, 'ASR_LOCAL_ERROR', String(error?.message || error));
  } finally {
    removeTempDir(tempDir);
  }
}

async function transcribeAudio(buffer, contentType, runtime) {
  if (!buffer || !buffer.length) throw new VoiceError('没有收到音频', 400, 'ASR_NO_AUDIO');
  if (buffer.length > MAX_AUDIO_BYTES) throw new VoiceError('录音太长了，请控制在 20MB 以内', 413, 'ASR_TOO_LARGE');

  const mode = runtime?.asr?.mode || 'none';
  if (mode === 'none') {
    throw new VoiceError('后端没有可用的语音识别服务', 503, 'ASR_NOT_CONFIGURED');
  }
  if (mode === 'vendor') {
    try {
      const text = await vendorTranscribe(buffer, contentType);
      return { text, engine: 'vendor-asr' };
    } catch (error) {
      if (runtime?.asr?.fallbackLocal) {
        const fallback = await localTranscribe(buffer, contentType);
        return { text: fallback, engine: 'local-vosk' };
      }
      throw error;
    }
  }
  if (mode === 'local') {
    const text = await localTranscribe(buffer, contentType);
    return { text, engine: 'local-vosk' };
  }
  throw new VoiceError('后端没有可用的语音识别服务', 503, 'ASR_NOT_CONFIGURED');
}

async function synthesizeSpeech(text, runtime) {
  const input = String(text || '').trim();
  if (!input) throw new VoiceError('没有可朗读的文字', 400, 'TTS_NO_TEXT');
  if (input.length > 3000) throw new VoiceError('朗读文本太长了', 413, 'TTS_TOO_LONG');
  if (!runtime?.tts?.vendor || !ttsVendorConfigured()) {
    throw new VoiceError('后端未配置 TTS API', 503, 'TTS_NOT_CONFIGURED');
  }
  let response;
  try {
    response = await fetch(config.tts.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.tts.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.tts.model,
        input,
        voice: config.tts.voice,
        response_format: config.tts.format,
        speed: 1.0,
      }),
      signal: upstreamTimeoutSignal(config.tts.timeoutMs),
    });
  } catch (error) {
    throw new VoiceError('语音合成服务暂时不可用', 502, 'TTS_UPSTREAM_UNREACHABLE', String(error?.message || error));
  }
  if (!response.ok) {
    let detail = '';
    try {
      detail = (await response.text()).slice(0, 500);
    } catch {
      // ignore
    }
    throw new VoiceError('语音合成服务返回错误', 502, 'TTS_UPSTREAM_ERROR', `HTTP ${response.status}: ${detail}`);
  }
  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (!buffer.length) throw new VoiceError('语音合成返回空音频', 502, 'TTS_EMPTY');
  const contentType = response.headers.get('content-type') || 'audio/mpeg';
  return { buffer, contentType };
}

module.exports = {
  initVoiceRuntime,
  transcribeAudio,
  synthesizeSpeech,
  vendorTranscribe,
  localTranscribe,
  VoiceError,
  MAX_AUDIO_BYTES,
};
