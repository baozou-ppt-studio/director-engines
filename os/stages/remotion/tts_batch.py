#!/usr/bin/env python3
"""Batch TTS for the Remotion stage: one model load for every line of a short.

stdin: {"voices": {...}, "speed": 1.0, "items": [{"id", "text", "voice", "emotion", "out"}]}
stdout: [{"id", "out", "durationSec"}]
Reuses sherpa_tts.synth / speakable from os/audio/tts (models via $DIRECTOR_TTS_MODELS).
"""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "audio", "tts"))
import numpy as np  # noqa: E402
import soundfile as sf  # noqa: E402
import sherpa_tts as T  # noqa: E402

job = json.load(sys.stdin)
T.VOICES.update(job.get("voices") or {})
res = []
for it in job["items"]:
    x, sr = T.synth(it["text"], it.get("voice", "default"), it.get("emotion", "neutral"), job.get("speed", 1.0))
    x = T.resample(x, sr, 44100)
    nz = np.flatnonzero(np.abs(x) > 0.01)  # trim engine padding so timing follows speech
    if len(nz):
        x = x[max(0, nz[0] - 441): nz[-1] + 2205]
    x = x * min(1.0, 0.89 / float(np.abs(x).max() or 1))
    sf.write(it["out"], x, 44100, subtype="PCM_16")
    res.append({"id": it["id"], "out": it["out"], "durationSec": round(len(x) / 44100, 3)})
json.dump(res, sys.stdout)
