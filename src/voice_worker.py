#!/usr/bin/env python3
"""本地中文语音转写（Vosk 小模型）。由 Node 后端调用，不对外监听端口。"""
import json
import re
import sys
import wave


def normalize_text(text: str) -> str:
    text = (text or "").strip()
    # Vosk 的中文结果常以空格分词；合并汉字之间的空格，保留英文/数字之间的空格。
    text = re.sub(r"(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])", "", text)
    text = re.sub(r"\s+([，。！？、；：,.!?;:])", r"\1", text)
    text = re.sub(r"([，。！？、；：])\s+", r"\1", text)
    return text.strip()


def main() -> int:
    if len(sys.argv) < 3:
        print(json.dumps({"error": "usage: voice_worker.py <model_dir> <wav_path>"}, ensure_ascii=False))
        return 2
    model_dir, wav_path = sys.argv[1], sys.argv[2]
    try:
        from vosk import KaldiRecognizer, Model, SetLogLevel

        SetLogLevel(-1)
        model = Model(model_dir)
        recognizer = KaldiRecognizer(model, 16000)
        pieces = []
        with wave.open(wav_path, "rb") as wav:
            if wav.getnchannels() != 1 or wav.getframerate() != 16000:
                print(json.dumps({"error": "wav must be 16k mono"}, ensure_ascii=False))
                return 3
            while True:
                data = wav.readframes(4000)
                if not data:
                    break
                if recognizer.AcceptWaveform(data):
                    result = json.loads(recognizer.Result())
                    if result.get("text"):
                        pieces.append(result["text"])
        final = json.loads(recognizer.FinalResult())
        if final.get("text"):
            pieces.append(final["text"])
        print(json.dumps({"text": normalize_text(" ".join(pieces))}, ensure_ascii=False))
        return 0
    except Exception as exc:  # noqa: BLE001 - worker must return JSON errors
        print(json.dumps({"error": f"{type(exc).__name__}: {exc}"}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
