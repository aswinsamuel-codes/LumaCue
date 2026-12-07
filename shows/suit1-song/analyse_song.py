import librosa, numpy as np, json, sys
y, sr = librosa.load(sys.argv[1], sr=22050)
dur = len(y)/sr
hop = 512
tempo, beats = librosa.beat.beat_track(y=y, sr=sr, hop_length=hop, units='time')
onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
onsets = librosa.onset.onset_detect(onset_envelope=onset_env, sr=sr, hop_length=hop, units='time')
rms = librosa.feature.rms(y=y, hop_length=hop)[0]
t = librosa.times_like(rms, sr=sr, hop_length=hop)
# bands: low (kick/bass), mid, high (hats)
S = np.abs(librosa.stft(y, hop_length=hop))
f = librosa.fft_frequencies(sr=sr)
low = S[f<150].mean(0); mid = S[(f>=150)&(f<2000)].mean(0); high = S[f>=4000].mean(0)
def norm(a): a = a/ (np.percentile(a,98)+1e-9); return np.clip(a,0,1.5)
low, mid, high, rmsn = norm(low), norm(mid), norm(high), norm(rms)
# sections via structural segmentation on chroma+mfcc
chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=hop)
mfcc = librosa.feature.mfcc(y=y, sr=sr, hop_length=hop, n_mfcc=13)
feat = np.vstack([librosa.util.normalize(chroma), librosa.util.normalize(mfcc)])
bounds = librosa.segment.agglomerative(feat, 14)
btimes = librosa.frames_to_time(bounds, sr=sr, hop_length=hop)
# kick detection: peaks in low band onset
low_on = librosa.onset.onset_strength(S=librosa.amplitude_to_db(S[f<150]), sr=sr, hop_length=hop)
kicks = librosa.onset.onset_detect(onset_envelope=low_on, sr=sr, hop_length=hop, units='time', delta=0.25)
# per second energy summary
sec = []
for s in range(int(dur)+1):
    m = (t>=s)&(t<s+1)
    if m.any(): sec.append([s, round(float(rmsn[m].mean()),2), round(float(low[m].mean()),2), round(float(mid[m].mean()),2), round(float(high[m].mean()),2)])
out = dict(dur=dur, tempo=float(np.atleast_1d(tempo)[0]), beats=[round(float(b),3) for b in beats], onsets=[round(float(o),3) for o in onsets], kicks=[round(float(k),3) for k in kicks], sections=[round(float(b),2) for b in btimes], sec=sec)
json.dump(out, open(sys.argv[2],'w'))
print('dur %.1f tempo %.1f beats %d onsets %d kicks %d' % (dur, out['tempo'], len(beats), len(onsets), len(kicks)))
print('section bounds', out['sections'])
for row in sec[::1]: print(*row, sep='\t', end=' | ' if row[0]%4!=3 else '\n')
