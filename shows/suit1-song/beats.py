"""Beat times for the song: kick-weighted onsets, tracked with a strong tempo prior.
Usage: python beats.py song.wav beats.json   (song.wav: ffmpeg -i song.mp3 -ac 1 -ar 22050 song.wav)"""
import json, sys
import numpy as np, librosa
y, sr = librosa.load(sys.argv[1], sr=22050)
hop = 128
S = np.abs(librosa.stft(y, n_fft=2048, hop_length=hop)); f = librosa.fft_frequencies(sr=sr, n_fft=2048)
low = librosa.onset.onset_strength(S=librosa.amplitude_to_db(S[f < 150]), sr=sr, hop_length=hop)
full = librosa.onset.onset_strength(S=librosa.amplitude_to_db(S), sr=sr, hop_length=hop)
env = low / low.max() + 0.6 * full / full.max()
tempo, b = librosa.beat.beat_track(onset_envelope=env, sr=sr, hop_length=hop, start_bpm=132.5, tightness=1600, units='time')
json.dump({'beats': [round(float(x), 4) for x in b]}, open(sys.argv[2], 'w'))
print(len(b), 'beats')
