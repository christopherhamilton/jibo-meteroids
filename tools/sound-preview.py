"""Render what sound.js asks Chrome to play, so the laser can be heard without a robot.

    python3 tools/sound-preview.py /tmp/laser.wav
    ffmpeg -y -i /tmp/laser.wav -codec:a libmp3lame -q:a 2 preview/laser.mp3

These numbers are a copy of sound.js (1600 -> 520 -> 150 Hz over 110 ms, sawtooth break,
sine thump); if the sweep changes there, change it here and re-render, or the mp3 stops
being evidence. WebAudio's exponentialRampToValueAtTime is log-linear in time, and the
browser's square is band-limited, so the aliasing is tamed with a gentle low-pass.
"""
import sys
import numpy as np
from scipy.io import wavfile

SR = 44100


def sweep(t, points):
    """Frequency at time t, from [(time, hz), ...] with log-linear segments."""
    for (t0, f0), (t1, f1) in zip(points, points[1:]):
        if t <= t1:
            k = (t - t0) / (t1 - t0)
            return f0 * (f1 / f0) ** max(0.0, k)
    return points[-1][1]


def voice(shape, points, length, volume, decay_to=0.0001):
    n = int(length * SR)
    ts = np.arange(n) / SR
    f = np.array([sweep(x, points) for x in ts])
    phase = 2 * np.pi * np.cumsum(f) / SR
    if shape == 'square':
        wave = np.sign(np.sin(phase))
    elif shape == 'sawtooth':
        wave = 2 * ((phase / (2 * np.pi)) % 1.0) - 1
    else:
        wave = np.sin(phase)
    env = volume * (decay_to / volume) ** (ts / length)
    return wave * env


def lowpass(x, cutoff=9000, order=2):
    from numpy.fft import rfft, irfft, rfftfreq
    spec = rfft(x)
    freqs = rfftfreq(len(x), 1 / SR)
    spec /= np.sqrt(1 + (freqs / cutoff) ** (2 * order))
    return irfft(spec, len(x))


def shot():
    return lowpass(voice('square', [(0, 1600), (0.035, 520), (0.11, 150)], 0.11, 0.08))


def boom():
    return lowpass(voice('sawtooth', [(0, 160), (0.15, 40)], 0.15, 0.09), 4000)


def thump():
    return voice('sine', [(0, 110), (0.32, 30)], 0.32, 0.14)


end = 0.80
mix = np.zeros(int(end * SR) + 1)
a_shot = shot()
for at in (0.00, 0.11, 0.22):          # three taps at the 100 ms cool-down
    i = int(at * SR)
    mix[i:i + len(a_shot)] += a_shot
b = boom(); i = int(0.30 * SR); mix[i:i + len(b)] += b
t = thump(); i = int(0.45 * SR); mix[i:i + len(t)] += t
mix /= np.max(np.abs(mix))
mix *= 0.89                            # about -1 dBFS after the peak is found
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/laser.wav'
wavfile.write(out, SR, (mix * 32767).astype('<i2'))
print(out, round(len(mix) / SR, 3), 's')
