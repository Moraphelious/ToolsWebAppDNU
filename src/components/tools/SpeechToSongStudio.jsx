import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Mic, Square, Upload, Play, Pause, Download, Music, Sparkles,
  Sliders, Volume2, RefreshCw, Wand2, Disc3, CheckCircle2, RotateCcw,
  ChevronUp, ChevronDown, FileAudio, Radio
} from 'lucide-react';

const TARGET_SR = 44100;
const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

const SCALES = {
  major: { name: 'Trưởng (Major — Tươi sáng)', intervals: [0, 2, 4, 5, 7, 9, 11] },
  minor: { name: 'Thứ (Minor — Sâu lắng / Ngầu)', intervals: [0, 2, 3, 5, 7, 8, 10] },
  pentatonic: { name: 'Ngũ cung (Pentatonic — Bắt tai)', intervals: [0, 2, 4, 7, 9] }
};

const GENRES = [
  {
    id: 'pop',
    name: 'V-Pop / Dance Pop',
    desc: 'Trống 4/4 sôi động, hợp âm synth sáng & arpeggio bắt tai',
    bpm: 118,
    defaultKey: 0, // C
    defaultScale: 'major',
    defaultMelody: 'tonal-smart',
    // I - V - vi - IV in semitone offsets & chord qualities
    progression: [
      { root: 0, tones: [0, 4, 7, 12] },
      { root: 7, tones: [7, 11, 14, 19] },
      { root: 9, tones: [9, 12, 16, 21] },
      { root: 5, tones: [5, 9, 12, 17] }
    ]
  },
  {
    id: 'ballad',
    name: 'Ballad Piano',
    desc: ' Đàn Piano rải hợp âm ấm áp kết hợp dàn dây trữ tình',
    bpm: 78,
    defaultKey: 5, // F
    defaultScale: 'major',
    defaultMelody: 'ballad',
    progression: [
      { root: 0, tones: [0, 4, 7, 11] },
      { root: 9, tones: [9, 12, 16, 19] },
      { root: 5, tones: [5, 9, 12, 16] },
      { root: 7, tones: [7, 11, 14, 17] }
    ]
  },
  {
    id: 'lofi',
    name: 'Lo-Fi Chill',
    desc: 'Trống Boom-Bap thư giãn, hợp âm Rhodes Jazz 7th êm dịu',
    bpm: 86,
    defaultKey: 2, // D
    defaultScale: 'pentatonic',
    defaultMelody: 'tonal-smart',
    progression: [
      { root: 2, tones: [2, 5, 9, 12] },  // ii7
      { root: 7, tones: [7, 11, 14, 17] }, // V7
      { root: 0, tones: [0, 4, 7, 11] },  // Imaj7
      { root: 9, tones: [9, 12, 16, 19] }  // vi7
    ]
  },
  {
    id: 'edm',
    name: 'EDM / VinaHouse',
    desc: 'Kick căng, bass đảo phách sidechain & lead lễ hội bùng nổ',
    bpm: 130,
    defaultKey: 9, // A minor
    defaultScale: 'minor',
    defaultMelody: 'anthem',
    progression: [
      { root: 0, tones: [0, 3, 7, 12] },
      { root: 8, tones: [8, 12, 15, 20] },
      { root: 3, tones: [3, 7, 10, 15] },
      { root: 10, tones: [10, 14, 17, 22] }
    ]
  },
  {
    id: 'trap',
    name: 'Melodic Rap / Trap',
    desc: 'Bass 808 trầm uy lực, hi-hat cuộn & giọng Auto-Tune hiện đại',
    bpm: 136,
    defaultKey: 7, // G minor
    defaultScale: 'minor',
    defaultMelody: 'rap-melodic',
    progression: [
      { root: 0, tones: [0, 3, 7, 12] },
      { root: 8, tones: [8, 12, 15, 19] },
      { root: 5, tones: [5, 8, 12, 17] },
      { root: 7, tones: [7, 10, 14, 19] }
    ]
  },
  {
    id: 'acoustic',
    name: 'Acoustic Guitar',
    desc: 'Tiếng đàn Guitar thùng quạt chả mộc mạc & trống Cajón',
    bpm: 102,
    defaultKey: 7, // G major
    defaultScale: 'major',
    defaultMelody: 'pop-hook',
    progression: [
      { root: 0, tones: [0, 4, 7, 12] },
      { root: 7, tones: [7, 11, 14, 19] },
      { root: 9, tones: [9, 12, 16, 21] },
      { root: 5, tones: [5, 9, 12, 17] }
    ]
  }
];

const MELODY_MODES = [
  { id: 'tonal-smart', name: 'Giữ dấu Tiếng Việt (Smart Tonal)', desc: 'Bám theo ngữ điệu lên/xuống của giọng nói để rõ lời nhất' },
  { id: 'pop-hook', name: 'Giai điệu Pop bắt tai', desc: 'Câu hát chủ đề tươi sáng, dễ nhớ' },
  { id: 'ballad', name: 'Trữ tình sâu lắng', desc: 'Ngân nga cảm xúc, nhấn cuối câu' },
  { id: 'rap-melodic', name: 'Melodic Auto-Tune Flow', desc: 'Nhịp flow dồn dập kiểu Rap/Trap hiện đại' },
  { id: 'anthem', name: 'Điệp khúc cao trào', desc: 'Giai điệu vươn cao đầy năng lượng' }
];

const DEMO_PHRASES = [
  {
    id: 'dnu-anthem',
    label: 'Mẫu 1: Đại Nam Sáng Tạo',
    lyrics: 'Đại Nam mãi đỉnh tuổi trẻ sáng tạo vươn xa',
    // Vowel formant presets + spoken pitch (Hz) + relative duration for realistic spoken synthesis
    syllables: [
      { w: 'Đại', v: 'a', f0: 142, f0End: 130, dur: 0.27, cons: 'd' },
      { w: 'Nam', v: 'a', f0: 158, f0End: 156, dur: 0.30, cons: 'n' },
      { w: 'mãi', v: 'a', f0: 164, f0End: 182, dur: 0.28, cons: 'm' },
      { w: 'đỉnh', v: 'i', f0: 148, f0End: 132, dur: 0.34, cons: 'd', pause: 0.14 },
      { w: 'tuổi', v: 'u', f0: 152, f0End: 140, dur: 0.25, cons: 't' },
      { w: 'trẻ', v: 'e', f0: 146, f0End: 136, dur: 0.26, cons: 'ch' },
      { w: 'sáng', v: 'a', f0: 170, f0End: 196, dur: 0.28, cons: 's' },
      { w: 'tạo', v: 'o', f0: 144, f0End: 128, dur: 0.28, cons: 't' },
      { w: 'vươn', v: 'u', f0: 162, f0End: 165, dur: 0.29, cons: 'v' },
      { w: 'xa', v: 'a', f0: 166, f0End: 162, dur: 0.38, cons: 's' }
    ]
  },
  {
    id: 'sunny-day',
    label: 'Mẫu 2: Khúc Ca Yêu Đời',
    lyrics: 'Chào ngày mới rực rỡ hát vang khúc ca yêu đời',
    syllables: [
      { w: 'Chào', v: 'a', f0: 146, f0End: 134, dur: 0.25, cons: 'ch' },
      { w: 'ngày', v: 'a', f0: 142, f0End: 132, dur: 0.25, cons: 'n' },
      { w: 'mới', v: 'o', f0: 172, f0End: 198, dur: 0.31, cons: 'm' },
      { w: 'rực', v: 'u', f0: 138, f0End: 126, dur: 0.22, cons: 'v' },
      { w: 'rỡ', v: 'o', f0: 156, f0End: 174, dur: 0.33, cons: 'v', pause: 0.13 },
      { w: 'hát', v: 'a', f0: 176, f0End: 196, dur: 0.26, cons: 'h' },
      { w: 'vang', v: 'a', f0: 162, f0End: 160, dur: 0.28, cons: 'v' },
      { w: 'khúc', v: 'u', f0: 174, f0End: 194, dur: 0.24, cons: 't' },
      { w: 'ca', v: 'a', f0: 164, f0End: 164, dur: 0.26, cons: 't' },
      { w: 'yêu', v: 'i', f0: 166, f0End: 164, dur: 0.27, cons: 'n' },
      { w: 'đời', v: 'o', f0: 148, f0End: 134, dur: 0.38, cons: 'd' }
    ]
  },
  {
    id: 'dream-future',
    label: 'Mẫu 3: Chinh Phục Ước Mơ',
    lyrics: 'Học tập hết mình chinh phục ước mơ tương lai',
    syllables: [
      { w: 'Học', v: 'o', f0: 140, f0End: 126, dur: 0.24, cons: 'h' },
      { w: 'tập', v: 'a', f0: 138, f0End: 125, dur: 0.24, cons: 't' },
      { w: 'hết', v: 'e', f0: 175, f0End: 196, dur: 0.25, cons: 'h' },
      { w: 'mình', v: 'i', f0: 148, f0End: 134, dur: 0.34, cons: 'm', pause: 0.14 },
      { w: 'chinh', v: 'i', f0: 164, f0End: 164, dur: 0.26, cons: 'ch' },
      { w: 'phục', v: 'u', f0: 140, f0End: 128, dur: 0.26, cons: 's' },
      { w: 'ước', v: 'u', f0: 176, f0End: 198, dur: 0.26, cons: 'h' },
      { w: 'mơ', v: 'o', f0: 162, f0End: 160, dur: 0.28, cons: 'm' },
      { w: 'tương', v: 'u', f0: 165, f0End: 164, dur: 0.28, cons: 't' },
      { w: 'lai', v: 'a', f0: 166, f0End: 160, dur: 0.38, cons: 'n' }
    ]
  }
];

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function hzToMidi(hz) {
  return 69 + 12 * Math.log2(Math.max(40, hz) / 440);
}

function midiToLabel(midi) {
  const rounded = Math.round(midi);
  const name = NOTE_NAMES[((rounded % 12) + 12) % 12];
  const oct = Math.floor(rounded / 12) - 1;
  return `${name}${oct}`;
}

function formatSec(sec) {
  const s = Math.max(0, sec || 0);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${r.toFixed(1).padStart(4, '0')}`;
}

/* Encode stereo or mono Float32Arrays to 16-bit PCM WAV Blob */
function channelsToWavBlob(chL, chR, sampleRate = TARGET_SR) {
  const numChannels = chR ? 2 : 1;
  const length = chL.length;
  const dataSize = length * numChannels * 2;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    const sL = Math.max(-1, Math.min(1, chL[i]));
    view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7fff, true);
    offset += 2;
    if (numChannels === 2) {
      const sR = Math.max(-1, Math.min(1, chR[i]));
      view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/* Synthesize a realistic human-like formant voice sample for immediate testing */
function synthesizeDemoSpeechMono(phrase) {
  const formants = {
    a: [780, 1240, 2550],
    e: [510, 1880, 2520],
    i: [310, 2280, 2950],
    o: [490, 920, 2450],
    u: [350, 870, 2350]
  };
  const totalSec = phrase.syllables.reduce((acc, s) => acc + s.dur + (s.pause || 0.055), 0.25);
  const totalLen = Math.floor(totalSec * TARGET_SR);
  const out = new Float32Array(totalLen);

  let cursor = Math.floor(0.08 * TARGET_SR);
  let phase = 0;
  // Deterministic PRNG so demo voice is consistent
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  for (const syl of phrase.syllables) {
    const len = Math.floor(syl.dur * TARGET_SR);
    const fm = formants[syl.v] || formants.a;
    const consLen = Math.floor(0.032 * TARGET_SR);

    // 3 resonant formant bandpass filters (state variables)
    const bpState = [
      { y1: 0, y2: 0, f: fm[0], bw: 95, g: 1.0 },
      { y1: 0, y2: 0, f: fm[1], bw: 130, g: 0.62 },
      { y1: 0, y2: 0, f: fm[2], bw: 180, g: 0.28 }
    ];
    const coeffs = bpState.map((b) => {
      const r = Math.exp((-Math.PI * b.bw) / TARGET_SR);
      const c1 = 2 * r * Math.cos((2 * Math.PI * b.f) / TARGET_SR);
      const c2 = -r * r;
      const norm = 1 - r;
      return { c1, c2, norm, g: b.g };
    });

    for (let i = 0; i < len && cursor + i < totalLen; i++) {
      const u = i / len;
      // Consonant burst/fricative at start
      let consSig = 0;
      if (i < consLen) {
        const cu = i / consLen;
        const noise = rand();
        if (syl.cons === 's' || syl.cons === 'ch') {
          consSig = noise * 0.26 * Math.sin(Math.PI * cu);
        } else if (syl.cons === 't' || syl.cons === 'd') {
          consSig = noise * 0.22 * Math.exp(-8 * cu);
        } else if (syl.cons === 'h') {
          consSig = noise * 0.14 * (1 - cu);
        } else {
          // Nasal murmur (m, n, v)
          consSig = Math.sin(2 * Math.PI * 220 * (i / TARGET_SR)) * 0.15 * Math.sin(Math.PI * cu);
        }
      }

      // Natural spoken pitch contour + slight micro-jitter
      const f0 = syl.f0 + (syl.f0End - syl.f0) * Math.pow(u, 1.15) + Math.sin(u * 19) * 1.4;
      phase += f0 / TARGET_SR;
      if (phase >= 1) phase -= 1;

      // Rosenberg-like asymmetric glottal pulse (rich vocal harmonics)
      let glottal = 0;
      if (phase < 0.42) {
        const p = phase / 0.42;
        glottal = 0.5 * (1 - Math.cos(Math.PI * p));
      } else if (phase < 0.6) {
        const p = (phase - 0.42) / 0.18;
        glottal = Math.cos(0.5 * Math.PI * p);
      }
      glottal = (glottal - 0.26) + rand() * 0.018; // subtle breathiness

      // Pass glottal source through vocal tract formants
      let voiced = 0;
      for (let k = 0; k < 3; k++) {
        const st = bpState[k];
        const cf = coeffs[k];
        const y = cf.norm * glottal + cf.c1 * st.y1 + cf.c2 * st.y2;
        st.y2 = st.y1;
        st.y1 = y;
        voiced += y * cf.g;
      }

      // Smooth syllable amplitude envelope
      const attack = Math.min(1, Math.max(0, (i - consLen * 0.45) / (0.028 * TARGET_SR)));
      const release = u > 0.76 ? Math.cos(((u - 0.76) / 0.24) * 0.5 * Math.PI) : 1;
      out[cursor + i] += consSig + voiced * attack * release * 0.52;
    }

    cursor += len + Math.floor((syl.pause || 0.055) * TARGET_SR);
  }

  return out;
}

/* Convert any AudioBuffer to clean normalized 44.1kHz mono Float32Array */
function audioBufferToCleanMono(audioBuffer) {
  const srcSr = audioBuffer.sampleRate;
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
  // Cap to max 28 seconds so processing stays snappy
  const maxSrcSamples = Math.min(audioBuffer.length, Math.floor(srcSr * 28));
  const outLen = Math.max(1, Math.floor((maxSrcSamples * TARGET_SR) / srcSr));
  const mono = new Float32Array(outLen);

  const ratio = srcSr / TARGET_SR;
  let mean = 0;
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.min(maxSrcSamples - 1, Math.floor(pos));
    const frac = pos - idx;
    const idx2 = Math.min(maxSrcSamples - 1, idx + 1);
    const s0 = ch1 ? 0.5 * (ch0[idx] + ch1[idx]) : ch0[idx];
    const s1 = ch1 ? 0.5 * (ch0[idx2] + ch1[idx2]) : ch0[idx2];
    const val = s0 + (s1 - s0) * frac;
    mono[i] = val;
    mean += val;
  }
  mean /= outLen;

  // DC offset removal + 85Hz 1st-order high-pass filter to remove mic rumble
  const hpAlpha = TARGET_SR / (TARGET_SR + 2 * Math.PI * 85);
  let prevX = 0;
  let prevY = 0;
  let sumSq = 0;
  let activeCount = 0;
  for (let i = 0; i < outLen; i++) {
    const x = mono[i] - mean;
    const y = hpAlpha * (prevY + x - prevX);
    prevX = x;
    prevY = y;
    mono[i] = y;
    if (Math.abs(y) > 0.008) {
      sumSq += y * y;
      activeCount++;
    }
  }

  // Normalize active speech RMS to ~0.18 with soft limiter
  const activeRms = activeCount > 100 ? Math.sqrt(sumSq / activeCount) : 0.1;
  const gain = Math.min(6.0, Math.max(0.35, 0.185 / Math.max(0.012, activeRms)));
  for (let i = 0; i < outLen; i++) {
    const v = mono[i] * gain;
    mono[i] = Math.abs(v) > 0.75 ? Math.tanh(v) * 0.96 : v;
  }
  return mono;
}

/* YIN-inspired difference function pitch detector on a window around centerIdx */
function detectFramePitchYin(samples, centerIdx, sr = TARGET_SR) {
  const win = 1100; // ~25ms
  const start = Math.max(0, centerIdx - (win >> 1));
  if (start + win >= samples.length) return { f0: 0, clarity: 0 };

  let energy = 0;
  for (let i = 0; i < win; i += 2) {
    const s = samples[start + i];
    energy += s * s;
  }
  const rms = Math.sqrt(energy / (win >> 1));
  if (rms < 0.012) return { f0: 0, clarity: 0 };

  const tauMin = Math.floor(sr / 430); // ~102
  const tauMax = Math.min(win >> 1, Math.floor(sr / 75)); // ~550
  const half = win >> 1;
  const cmnd = new Float32Array(tauMax + 1);
  cmnd[0] = 1;
  let runningSum = 0;

  for (let tau = 1; tau <= tauMax; tau++) {
    let diff = 0;
    // Step by 2 for 2x speed with negligible pitch error
    for (let i = 0; i < half; i += 2) {
      const d = samples[start + i] - samples[start + i + tau];
      diff += d * d;
    }
    runningSum += diff;
    cmnd[tau] = runningSum > 1e-9 ? (diff * tau) / runningSum : 1;
  }

  let bestTau = -1;
  const thresh = 0.22;
  for (let tau = tauMin; tau < tauMax - 1; tau++) {
    if (cmnd[tau] < thresh && cmnd[tau] <= cmnd[tau + 1]) {
      bestTau = tau;
      break;
    }
  }

  if (bestTau < 0) {
    let minVal = 0.45;
    for (let tau = tauMin; tau < tauMax; tau++) {
      if (cmnd[tau] < minVal) {
        minVal = cmnd[tau];
        bestTau = tau;
      }
    }
  }
  if (bestTau < 0) return { f0: 0, clarity: 0 };

  // Parabolic interpolation for sub-sample accuracy
  let refinedTau = bestTau;
  if (bestTau > tauMin && bestTau < tauMax - 1) {
    const s0 = cmnd[bestTau - 1];
    const s1 = cmnd[bestTau];
    const s2 = cmnd[bestTau + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-7) {
      refinedTau = bestTau + (s2 - s0) / denom;
    }
  }

  return {
    f0: sr / refinedTau,
    clarity: Math.max(0, 1 - cmnd[bestTau])
  };
}

/* Segment clean mono speech into syllables and analyze pitch contour of each syllable */
function analyzeSpeechSyllables(mono) {
  const hop = 441; // 10ms
  const win = 1024;
  const numFrames = Math.max(1, Math.floor((mono.length - win) / hop));
  const env = new Float32Array(numFrames);
  let maxEnv = 0;

  for (let f = 0; f < numFrames; f++) {
    const base = f * hop;
    let sum = 0;
    for (let i = 0; i < win; i += 2) {
      const s = mono[base + i];
      sum += s * s;
    }
    const r = Math.sqrt(sum / (win >> 1));
    env[f] = r;
    if (r > maxEnv) maxEnv = r;
  }

  // Smooth envelope (3-frame moving average)
  const smooth = new Float32Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    const a = env[Math.max(0, f - 1)];
    const b = env[f];
    const c = env[Math.min(numFrames - 1, f + 1)];
    smooth[f] = (a + 2 * b + c) * 0.25;
  }

  const sorted = Array.from(smooth).sort((a, b) => a - b);
  const noiseFloor = sorted[Math.floor(sorted.length * 0.18)] || 0.005;
  const gateThresh = Math.max(0.015, noiseFloor * 2.1, maxEnv * 0.085);

  // Step 1: Collect active voiced/consonant regions (bridging tiny <40ms micro-gaps)
  const rawRegions = [];
  let inSeg = false;
  let segStart = 0;
  let quietRun = 0;

  for (let f = 0; f < numFrames; f++) {
    if (smooth[f] >= gateThresh) {
      if (!inSeg) {
        inSeg = true;
        segStart = Math.max(0, f - 2); // include consonant attack 20ms earlier
      }
      quietRun = 0;
    } else if (inSeg) {
      quietRun++;
      if (quietRun >= 4) {
        const segEnd = Math.min(numFrames - 1, f - quietRun + 2);
        if (segEnd - segStart >= 7) {
          rawRegions.push([segStart, segEnd]);
        }
        inSeg = false;
      }
    }
  }
  if (inSeg && numFrames - 1 - segStart >= 7) {
    rawRegions.push([segStart, numFrames - 1]);
  }

  // Fallback if recording is super quiet or continuous
  if (rawRegions.length === 0) {
    rawRegions.push([0, numFrames - 1]);
  }

  // Step 2: Split multi-syllable regions at local energy dips (syllable boundaries)
  const sylFrames = [];
  for (const [rStart, rEnd] of rawRegions) {
    let curStart = rStart;
    while (rEnd - curStart > 40) {
      // Search for best energy valley between 140ms (14 frames) and 420ms (42 frames)
      const searchFrom = curStart + 14;
      const searchTo = Math.min(rEnd - 10, curStart + 44);
      let valleyIdx = -1;
      let bestDipRatio = 1.0;

      for (let f = searchFrom; f <= searchTo; f++) {
        if (smooth[f] <= smooth[f - 1] && smooth[f] <= smooth[f + 1]) {
          let leftPeak = 0;
          let rightPeak = 0;
          for (let l = Math.max(curStart, f - 14); l < f; l++) leftPeak = Math.max(leftPeak, smooth[l]);
          for (let r = f + 1; r <= Math.min(rEnd, f + 14); r++) rightPeak = Math.max(rightPeak, smooth[r]);
          const refPeak = Math.min(leftPeak, rightPeak);
          if (refPeak > gateThresh * 1.2) {
            const ratio = smooth[f] / refPeak;
            if (ratio < 0.68 && ratio < bestDipRatio) {
              bestDipRatio = ratio;
              valleyIdx = f;
            }
          }
        }
      }

      if (valleyIdx > 0) {
        sylFrames.push([curStart, valleyIdx]);
        curStart = valleyIdx;
      } else if (rEnd - curStart > 54) {
        // Long sustained vowel/phrase without dip -> rhythmic 280ms slice
        const cut = curStart + 28;
        sylFrames.push([curStart, cut]);
        curStart = cut;
      } else {
        break;
      }
    }
    if (rEnd - curStart >= 6) {
      sylFrames.push([curStart, rEnd]);
    }
  }

  // Cap at 32 syllables so song stays tight and punchy
  const capped = sylFrames.slice(0, 32);
  const allPitches = [];

  const syllables = capped.map(([fStart, fEnd], idx) => {
    const startSample = Math.max(0, fStart * hop);
    const endSample = Math.min(mono.length, fEnd * hop + win);
    const durSec = (endSample - startSample) / TARGET_SR;

    const frameF0s = [];
    let firstVoicedOffset = Math.min(Math.floor(0.032 * TARGET_SR), Math.floor((endSample - startSample) * 0.25));
    let foundVoiced = false;

    const stepSamples = Math.floor(0.015 * TARGET_SR);
    for (let s = startSample + 350; s < endSample - 450; s += stepSamples) {
      const { f0, clarity } = detectFramePitchYin(mono, s);
      if (f0 >= 75 && f0 <= 430 && clarity >= 0.55) {
        frameF0s.push({ offset: s - startSample, f0 });
        allPitches.push(f0);
        if (!foundVoiced) {
          foundVoiced = true;
          firstVoicedOffset = Math.min(
            Math.floor(0.048 * TARGET_SR),
            Math.max(Math.floor(0.014 * TARGET_SR), s - startSample - 220)
          );
        }
      }
    }

    let medianF0 = 0;
    let slopeSemitones = 0;
    if (frameF0s.length > 0) {
      const sortedF0 = frameF0s.map((x) => x.f0).sort((a, b) => a - b);
      medianF0 = sortedF0[Math.floor(sortedF0.length * 0.5)];
      if (frameF0s.length >= 3) {
        const early = frameF0s[0].f0;
        const late = frameF0s[frameF0s.length - 1].f0;
        slopeSemitones = 12 * Math.log2(late / early);
      }
    }

    return {
      index: idx,
      startSample,
      endSample,
      durSec,
      f0: medianF0, // filled with speakerBaseHz below if 0
      slopeSemitones,
      voicedOnsetOffset: firstVoicedOffset,
      frameF0s
    };
  });

  const sortedAll = allPitches.sort((a, b) => a - b);
  const speakerBaseHz = sortedAll.length > 0 ? sortedAll[Math.floor(sortedAll.length * 0.45)] : 160;

  for (const s of syllables) {
    if (!s.f0 || s.f0 < 70) s.f0 = speakerBaseHz;
  }

  return { syllables, speakerBaseHz };
}

/* Snap any chromatic MIDI pitch to the nearest degree in the active key + scale */
function snapMidiToScale(targetMidi, rootKey, scaleIntervals) {
  let bestMidi = Math.round(targetMidi);
  let bestDist = 999;
  const center = Math.round(targetMidi);
  for (let m = center - 6; m <= center + 6; m++) {
    const rel = (((m - rootKey) % 12) + 12) % 12;
    if (scaleIntervals.includes(rel)) {
      const dist = Math.abs(m - targetMidi);
      if (dist < bestDist) {
        bestDist = dist;
        bestMidi = m;
      }
    }
  }
  return bestMidi;
}

/* Convert scale degree step (0, 1, 2, -1...) into actual MIDI note in key & scale */
function scaleDegreeToMidi(tonicMidi, scaleIntervals, degreeStep) {
  const n = scaleIntervals.length;
  const octShift = Math.floor(degreeStep / n);
  const idx = ((degreeStep % n) + n) % n;
  return tonicMidi + octShift * 12 + scaleIntervals[idx];
}

/* Build complete rhythmic & melodic note schedule for all syllables */
function buildSongArrangement({
  syllables,
  speakerBaseHz,
  lyricsText,
  genre,
  rootKey,
  scaleId,
  melodyMode,
  bpm,
  octaveShift,
  customOffsets,
  variantSeed
}) {
  const scaleIntervals = SCALES[scaleId]?.intervals || SCALES.major.intervals;
  const baseMidi = hzToMidi(speakerBaseHz);

  // Pick tonic MIDI closest to speaker's natural singing range (baseMidi + 2 semitones) + user octave/tone shift
  let tonicMidi = 60 + rootKey; // C4 + rootKey
  while (tonicMidi - (baseMidi + 2) > 6) tonicMidi -= 12;
  while ((baseMidi + 2) - tonicMidi > 6) tonicMidi += 12;
  tonicMidi += octaveShift;

  const words = lyricsText
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const hookPatterns = {
    'pop-hook': [0, 2, 4, 4, 2, 0, -1, 0, 2, 4, 5, 4, 2, 4, 2, 0],
    ballad: [0, 4, 3, 2, 0, 2, 1, -1, 0, 2, 5, 4, 3, 2, 1, 0],
    'rap-melodic': [0, 0, 2, 3, 2, 0, -1, 0, 2, 2, 4, 3, 2, 0, -1, 0],
    anthem: [4, 4, 5, 6, 5, 4, 2, 4, 4, 5, 6, 7, 6, 5, 4, 7]
  };

  // Beat scheduling: 2-beat musical pickup intro so band groove drops right in
  const introBeats = 2.0;
  let currentBeat = introBeats;

  const notes = syllables.map((syl, i) => {
    const isPhraseEnd = (i + 1) % 4 === 0 || i === syllables.length - 1;
    // Choose rhythmic note value in beats based on genre & phrase position
    let durBeats = 0.75;
    if (genre.id === 'trap') {
      durBeats = isPhraseEnd ? 1.0 : 0.5;
    } else if (genre.id === 'ballad') {
      durBeats = isPhraseEnd ? 1.5 : i % 2 === 0 ? 1.0 : 0.75;
    } else if (genre.id === 'edm' || genre.id === 'pop') {
      durBeats = isPhraseEnd ? 1.5 : i % 4 === 2 ? 1.0 : 0.75;
    } else {
      durBeats = isPhraseEnd ? 1.25 : 0.75;
    }

    // Align next phrase cleanly to half-bar or bar boundary after phrase ends
    const startBeat = currentBeat;
    currentBeat += durBeats;
    if (isPhraseEnd && i < syllables.length - 1) {
      const rem = currentBeat % 2;
      if (rem > 0.01) currentBeat += Math.min(1.0, 2 - rem);
    }

    const barIdx = Math.floor(startBeat / 4);
    const chord = genre.progression[barIdx % genre.progression.length];

    let targetMidi;
    if (melodyMode === 'tonal-smart') {
      // Follow speaker's Vietnamese tonal pitch relative to base, expanded slightly into a musical phrase arch
      const speechDelta = 12 * Math.log2(Math.max(65, syl.f0) / speakerBaseHz);
      const phraseArch = Math.sin((Math.PI * (i % 4)) / 3.5) * 2.5;
      const chordBias = (chord.root % 12) > 6 ? -1 : 1;
      const rawMidi = tonicMidi + 2 + speechDelta * 1.25 + phraseArch + chordBias * 0.5;
      targetMidi = snapMidiToScale(rawMidi, rootKey, scaleIntervals);
      // Resolve final note of song to tonic or 3rd/5th
      if (i === syllables.length - 1 && Math.abs(syl.slopeSemitones) < 2.5) {
        targetMidi = tonicMidi;
      }
    } else {
      const pat = hookPatterns[melodyMode] || hookPatterns['pop-hook'];
      const deg = pat[(i + variantSeed * 3) % pat.length];
      targetMidi = scaleDegreeToMidi(tonicMidi, scaleIntervals, deg);
    }

    // Apply user per-syllable step adjustment from Piano Roll
    const stepOffset = customOffsets[i] || 0;
    if (stepOffset !== 0) {
      targetMidi = snapMidiToScale(targetMidi + stepOffset * 2, rootKey, scaleIntervals);
    }

    // Keep pitch shift within natural vocal formant comfort zone [baseMidi - 8, baseMidi + 11]
    while (targetMidi - baseMidi > 11) targetMidi -= 12;
    while (baseMidi - targetMidi > 8) targetMidi += 12;

    const beatSec = 60 / bpm;
    return {
      index: i,
      word: words[i] || (words.length > 0 ? words[i % words.length] : `Từ ${i + 1}`),
      syllable: syl,
      midi: targetMidi,
      noteLabel: midiToLabel(targetMidi),
      freqHz: midiToHz(targetMidi),
      startBeat,
      durBeats,
      startSec: startBeat * beatSec,
      durSec: durBeats * beatSec
    };
  });

  const totalBeats = Math.ceil((currentBeat + 3.0) / 4) * 4; // finish full bar + outro tail
  const totalSec = totalBeats * (60 / bpm);

  return { notes, totalBeats, totalSec, tonicMidi };
}

/* Pitch-shift & time-fit a spoken syllable into a clear sung note (preserving consonants!) */
function renderSungSyllableNote(mono, note, autoTuneAmt, vibratoAmt, sr = TARGET_SR) {
  const { syllable, freqHz, durSec } = note;
  const inStart = syllable.startSample;
  const inLen = Math.max(256, syllable.endSample - syllable.startSample);
  const outLen = Math.max(512, Math.floor(durSec * 0.94 * sr));
  const out = new Float32Array(outLen);

  // 1. Keep initial consonant onset at natural 1.0x speed so spoken lyrics stay crisp & intelligible
  const consLen = Math.min(
    Math.floor(outLen * 0.28),
    Math.min(Math.floor(0.044 * sr), syllable.voicedOnsetOffset || Math.floor(0.025 * sr))
  );
  const xfade = Math.min(220, consLen >> 1);

  for (let i = 0; i < consLen; i++) {
    const fadeIn = i < 90 ? i / 90 : 1;
    out[i] = mono[Math.min(mono.length - 1, inStart + i)] * fadeIn;
  }

  // 2. Granular overlap-add pitch-time engine on the voiced vowel body
  const vowelInStart = inStart + Math.max(0, consLen - xfade);
  const vowelInLen = Math.max(256, inStart + inLen - vowelInStart);
  const vowelOutStart = Math.max(0, consLen - xfade);
  const vowelOutLen = Math.max(256, outLen - vowelOutStart);

  const grainSize = 1536; // ~34.8ms @ 44.1kHz
  const hopOut = grainSize >> 2; // 4x Hann overlap (unity gain sum = 2.0 -> scale by 0.5)
  const hann = new Float32Array(grainSize);
  for (let i = 0; i < grainSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (grainSize - 1)));
  }

  const baseF0 = Math.max(75, syllable.f0 || 160);

  for (let posOut = 0; posOut < vowelOutLen; posOut += hopOut) {
    const u = posOut / Math.max(1, vowelOutLen);
    const tNote = posOut / sr;

    // Smoothly map output progress u to input vowel core (sustaining steady vowel middle for long ballad/chorus notes)
    let uIn = u;
    if (vowelOutLen > vowelInLen * 1.35) {
      if (u < 0.22) {
        uIn = (u / 0.22) * 0.28;
      } else if (u < 0.82) {
        // Gentle ping-pong inside steady vowel nucleus [0.28 .. 0.70] so final consonant isn't looped
        const midProgress = ((u - 0.22) / 0.6) * Math.min(2.5, vowelOutLen / vowelInLen);
        const tri = 1 - Math.abs((midProgress % 2) - 1);
        uIn = 0.28 + tri * 0.40;
      } else {
        uIn = 0.70 + ((u - 0.82) / 0.18) * 0.30;
      }
    }

    const inCenter = vowelInStart + uIn * Math.max(1, vowelInLen - 1);

    // Local detected F0 at this point in the syllable
    let localF0 = baseF0;
    if (syllable.frameF0s && syllable.frameF0s.length > 1) {
      const targetOff = inCenter - inStart;
      let nearest = syllable.frameF0s[0];
      let minD = Math.abs(nearest.offset - targetOff);
      for (let k = 1; k < syllable.frameF0s.length; k++) {
        const d = Math.abs(syllable.frameF0s[k].offset - targetOff);
        if (d < minD) {
          minD = d;
          nearest = syllable.frameF0s[k];
        }
      }
      localF0 = 0.65 * nearest.f0 + 0.35 * baseF0;
    }

    // Subtle human portamento glide at start of note + natural vibrato after 130ms
    const glideAmt = (1 - autoTuneAmt * 0.78) * Math.exp(-tNote / 0.032);
    const glidedTargetHz = freqHz * (1 - glideAmt) + localF0 * glideAmt;
    const vibOnset = Math.min(1, Math.max(0, (tNote - 0.11) / 0.12));
    const vibFactor = 1 + vibratoAmt * 0.017 * vibOnset * Math.sin(2 * Math.PI * 5.4 * tNote);

    const desiredHz = localF0 + (glidedTargetHz * vibFactor - localF0) * (0.35 + 0.65 * autoTuneAmt);
    const ratio = Math.max(0.52, Math.min(1.92, desiredHz / localF0));

    // Resample grain around inCenter with cubic Hermite interpolation
    const grainStartIn = inCenter - (grainSize * 0.5) * ratio;
    const clampMin = inStart;
    const clampMax = Math.min(mono.length - 2, inStart + inLen - 2);

    for (let g = 0; g < grainSize; g++) {
      const destIdx = vowelOutStart + posOut + g;
      if (destIdx >= outLen) break;

      const readPos = grainStartIn + g * ratio;
      if (readPos < clampMin || readPos >= clampMax) continue;

      const idx = Math.floor(readPos);
      const frac = readPos - idx;
      const ym1 = mono[Math.max(clampMin, idx - 1)];
      const y0 = mono[idx];
      const y1 = mono[idx + 1];
      const y2 = mono[Math.min(clampMax, idx + 2)];
      // Cubic Hermite
      const c0 = y0;
      const c1 = 0.5 * (y1 - ym1);
      const c2 = ym1 - 2.5 * y0 + 2 * y1 - 0.5 * y2;
      const c3 = 0.5 * (y2 - ym1) + 1.5 * (y0 - y1);
      const sample = ((c3 * frac + c2) * frac + c1) * frac + c0;

      let w = hann[g] * 0.5;
      if (destIdx < consLen && xfade > 0) {
        const xf = Math.max(0, (destIdx - (consLen - xfade)) / xfade);
        out[destIdx] = out[destIdx] * (1 - xf) + sample * w * xf;
      } else {
        out[destIdx] += sample * w;
      }
    }
  }

  // Smooth note release envelope so there are zero clicks between words
  const relSamples = Math.min(Math.floor(0.026 * sr), outLen >> 2);
  for (let i = 0; i < relSamples; i++) {
    const idx = outLen - 1 - i;
    out[idx] *= i / relSamples;
  }

  return out;
}

/* Render complete stereo vocal stem (Lead + Harmony Doubler + Studio Presence EQ + Stereo Reverb/Delay) */
function synthesizeVocalStem(mono, arrangement, opts) {
  const { autoTune, vibrato, harmony, reverb, bpm } = opts;
  const totalLen = Math.floor(arrangement.totalSec * TARGET_SR);
  const lead = new Float32Array(totalLen);
  const harmL = new Float32Array(totalLen);
  const harmR = new Float32Array(totalLen);

  for (const note of arrangement.notes) {
    const startIdx = Math.floor(note.startSec * TARGET_SR);
    const rendered = renderSungSyllableNote(mono, note, autoTune, vibrato);
    for (let i = 0; i < rendered.length && startIdx + i < totalLen; i++) {
      lead[startIdx + i] += rendered[i];
    }

    if (harmony > 0.02) {
      // Diatonic 3rd above (approx +3 or +4 semitones snapped to scale) + soft lower double
      const upperNote = { ...note, freqHz: note.freqHz * Math.pow(2, 4 / 12) };
      const doubleNote = { ...note, freqHz: note.freqHz * 1.006 };
      const upperSig = renderSungSyllableNote(mono, upperNote, Math.min(1, autoTune + 0.15), vibrato * 0.8);
      const doubleSig = renderSungSyllableNote(mono, doubleNote, autoTune, vibrato * 1.1);
      const haasOffset = Math.floor(0.014 * TARGET_SR);

      for (let i = 0; i < upperSig.length && startIdx + i < totalLen; i++) {
        harmL[startIdx + i] += upperSig[i] * 0.55;
      }
      for (let i = 0; i < doubleSig.length && startIdx + haasOffset + i < totalLen; i++) {
        harmR[startIdx + haasOffset + i] += doubleSig[i] * 0.65;
      }
    }
  }

  // Presence vocal EQ (~3kHz boost for lyric clarity) + gentle vocal leveling compressor
  // Simple peaking biquad at 2900 Hz, +3.5 dB, Q = 1.1
  const w0 = (2 * Math.PI * 2900) / TARGET_SR;
  const A = Math.pow(10, 3.5 / 40);
  const alpha = Math.sin(w0) / (2 * 1.1);
  const cosw = Math.cos(w0);
  const a0 = 1 + alpha / A;
  const b0 = (1 + alpha * A) / a0;
  const b1 = (-2 * cosw) / a0;
  const b2 = (1 - alpha * A) / a0;
  const a1 = (-2 * cosw) / a0;
  const a2 = (1 - alpha / A) / a0;

  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let envFollow = 0.15;
  for (let i = 0; i < totalLen; i++) {
    const x = lead[i];
    const eq = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = eq;

    const absV = Math.abs(eq);
    envFollow = absV > envFollow ? envFollow * 0.992 + absV * 0.008 : envFollow * 0.9994 + absV * 0.0006;
    const compGain = envFollow > 0.16 ? Math.pow(0.16 / envFollow, 0.42) : 1.0;
    lead[i] = Math.tanh(eq * compGain * 1.55) * 0.88;
  }

  const outL = new Float32Array(totalLen);
  const outR = new Float32Array(totalLen);
  for (let i = 0; i < totalLen; i++) {
    outL[i] = lead[i] + harmL[i] * harmony * 0.48;
    outR[i] = lead[i] + harmR[i] * harmony * 0.48;
  }

  // Tempo-synced stereo slap/echo + multi-tap Schroeder studio plate reverb
  if (reverb > 0.01) {
    const delaySamples = Math.floor((60 / bpm) * 0.5 * TARGET_SR); // 8th-note stereo echo
    const combL = [1557, 1617, 1491, 1422];
    const combR = [1580, 1640, 1514, 1445];
    const bufsL = combL.map((n) => new Float32Array(n));
    const bufsR = combR.map((n) => new Float32Array(n));
    const idxL = [0, 0, 0, 0];
    const idxR = [0, 0, 0, 0];
    const fb = 0.77;

    for (let i = 0; i < totalLen; i++) {
      const dry = 0.5 * (outL[i] + outR[i]);
      const echo = i >= delaySamples ? 0.5 * (outL[i - delaySamples] + outR[i - delaySamples]) * 0.22 : 0;
      const revIn = dry + echo;

      let wetL = 0;
      let wetR = 0;
      for (let c = 0; c < 4; c++) {
        const bL = bufsL[c];
        const pL = idxL[c];
        const vL = bL[pL];
        bL[pL] = revIn + vL * fb;
        idxL[c] = pL + 1 >= bL.length ? 0 : pL + 1;
        wetL += vL;

        const bR = bufsR[c];
        const pR = idxR[c];
        const vR = bR[pR];
        bR[pR] = revIn + vR * fb;
        idxR[c] = pR + 1 >= bR.length ? 0 : pR + 1;
        wetR += vR;
      }

      outL[i] += (wetL * 0.14 + echo * 0.55) * reverb;
      outR[i] += (wetR * 0.14 + echo * 0.45) * reverb;
    }
  }

  return { vocalL: outL, vocalR: outR };
}

/* Karplus-Strong plucked acoustic guitar string helper */
function addKarplusPluck(outL, outR, startIdx, durSamples, freqHz, amp, pan = 0) {
  const period = Math.max(12, Math.floor(TARGET_SR / freqHz));
  const ring = new Float32Array(period);
  let s = Math.floor(freqHz * 97) % 2147483647 || 12345;
  for (let i = 0; i < period; i++) {
    s = (s * 16807) % 2147483647;
    const n = (s / 2147483647) * 2 - 1;
    // Warm fingerpick initial pluck shape
    ring[i] = n * 0.65 + Math.sin((2 * Math.PI * i) / period) * 0.35;
  }
  let p = 0;
  let prev = 0;
  const damp = 0.9935;
  const gL = amp * Math.sqrt(0.5 * (1 - pan));
  const gR = amp * Math.sqrt(0.5 * (1 + pan));
  const maxN = Math.min(durSamples, outL.length - startIdx);

  for (let i = 0; i < maxN; i++) {
    const cur = ring[p];
    const next = ((cur + prev) * 0.5) * damp;
    prev = cur;
    ring[p] = next;
    p++;
    if (p >= period) p = 0;
    const rel = i > maxN - 1200 ? (maxN - i) / 1200 : 1;
    outL[startIdx + i] += cur * gL * rel;
    outR[startIdx + i] += cur * gR * rel;
  }
}

/* Synthesize full multi-instrument stereo backing band tailored to the selected Genre, Key & BPM */
function synthesizeBackingStem(arrangement, vocalL, opts) {
  const { genre, rootKey, bpm } = opts;
  const totalLen = Math.floor(arrangement.totalSec * TARGET_SR);
  const outL = new Float32Array(totalLen);
  const outR = new Float32Array(totalLen);

  const beatSec = 60 / bpm;
  const stepSec = beatSec * 0.25; // 16th note
  const totalSteps = Math.floor(arrangement.totalBeats * 4);
  const bassRootMidi = 36 + rootKey; // C2 + key
  const chordBaseMidi = 60 + rootKey; // C4 + key

  let noiseSeed = 424242;
  const nextNoise = () => {
    noiseSeed = (noiseSeed * 16807) % 2147483647;
    return (noiseSeed / 2147483647) * 2 - 1;
  };

  const addKick = (startSec, punch = 0.55, decay = 15) => {
    const s0 = Math.floor(startSec * TARGET_SR);
    const len = Math.min(Math.floor(0.36 * TARGET_SR), totalLen - s0);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / TARGET_SR;
      const f = 46 + 125 * Math.exp(-38 * t);
      phase += f / TARGET_SR;
      const click = Math.exp(-190 * t) * 0.24;
      const body = Math.sin(2 * Math.PI * phase) * Math.exp(-decay * t);
      const sig = Math.tanh((body + click) * 1.35) * punch;
      outL[s0 + i] += sig;
      outR[s0 + i] += sig;
    }
  };

  const addSnare = (startSec, amp = 0.34, tight = false) => {
    const s0 = Math.floor(startSec * TARGET_SR);
    const len = Math.min(Math.floor((tight ? 0.16 : 0.24) * TARGET_SR), totalLen - s0);
    let bp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / TARGET_SR;
      const n = nextNoise();
      bp = 0.72 * bp + 0.28 * n;
      const hp = n - bp;
      const tone = Math.sin(2 * Math.PI * 188 * t) * Math.exp(-26 * t) * 0.38;
      const snap = hp * Math.exp(-(tight ? 24 : 15) * t);
      const sig = (tone + snap) * amp;
      outL[s0 + i] += sig * 0.96;
      outR[s0 + i] += sig * 1.04;
    }
  };

  const addHat = (startSec, amp = 0.12, open = false) => {
    const s0 = Math.floor(startSec * TARGET_SR);
    const len = Math.min(Math.floor((open ? 0.18 : 0.055) * TARGET_SR), totalLen - s0);
    let prev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / TARGET_SR;
      const n = nextNoise();
      const hp = n - prev * 0.88;
      prev = n;
      const sig = hp * Math.exp(-(open ? 14 : 62) * t) * amp;
      outL[s0 + i] += sig * 0.85;
      outR[s0 + i] += sig * 1.15;
    }
  };

  // 1. Drum & Percussion Sequencer (16th-note grid)
  for (let step = 0; step < totalSteps; step++) {
    const barStep = step % 16;
    const swing = genre.id === 'lofi' && step % 2 === 1 ? stepSec * 0.22 : 0;
    const tSec = step * stepSec + swing;

    if (genre.id === 'pop') {
      if (barStep % 4 === 0) addKick(tSec, 0.50, 15);
      if (barStep === 4 || barStep === 12) addSnare(tSec, 0.34, false);
      if (barStep % 2 === 0) addHat(tSec, barStep % 4 === 2 ? 0.13 : 0.08, barStep === 14);
    } else if (genre.id === 'edm') {
      if (barStep % 4 === 0) addKick(tSec, 0.58, 13);
      if (barStep === 4 || barStep === 12) addSnare(tSec, 0.36, false);
      if (barStep % 4 === 2) addHat(tSec, 0.16, true);
      else addHat(tSec, 0.06, false);
    } else if (genre.id === 'lofi') {
      if (barStep === 0 || barStep === 7 || barStep === 10) addKick(tSec, 0.44, 17);
      if (barStep === 4 || barStep === 12) addSnare(tSec, 0.25, true);
      if (barStep % 2 === 0) addHat(tSec, 0.08, false);
    } else if (genre.id === 'trap') {
      if (barStep === 0 || barStep === 6 || barStep === 10) addKick(tSec, 0.56, 10);
      if (barStep === 8) addSnare(tSec, 0.38, true);
      addHat(tSec, barStep % 2 === 0 ? 0.11 : 0.06, barStep === 15);
      // Trap triplet roll at end of bar
      if (barStep === 14) addHat(tSec + stepSec * 0.5, 0.08, false);
    } else if (genre.id === 'ballad') {
      if (step >= 8) {
        if (barStep === 0 || barStep === 10) addKick(tSec, 0.32, 18);
        if (barStep === 8) addSnare(tSec, 0.18, true);
        if (barStep % 4 === 0) addHat(tSec, 0.05, false);
      }
    } else if (genre.id === 'acoustic') {
      if (barStep === 0 || barStep === 10) addKick(tSec, 0.36, 19); // Cajón bass
      if (barStep === 4 || barStep === 12) addSnare(tSec, 0.20, true); // Cajón slap
      if (barStep % 2 === 0) addHat(tSec, 0.07, false); // Shaker
    }
  }

  // 2. Chords, Piano / Rhodes / Supersaw / Karplus Acoustic Guitar & Bassline per Bar
  const totalBars = Math.ceil(arrangement.totalBeats / 4);
  for (let bar = 0; bar < totalBars; bar++) {
    const chord = genre.progression[bar % genre.progression.length];
    const barStartSec = bar * 4 * beatSec;
    const barStartIdx = Math.floor(barStartSec * TARGET_SR);
    const barLenSamples = Math.min(Math.floor(4 * beatSec * TARGET_SR), totalLen - barStartIdx);
    if (barLenSamples <= 0) break;

    const bassHz = midiToHz(bassRootMidi + (chord.root % 12));
    const chordFreqs = chord.tones.map((semi) => midiToHz(chordBaseMidi + semi - (semi > 16 ? 12 : 0)));

    if (genre.id === 'acoustic') {
      // Strummed Karplus-Strong 6-string guitar pattern (D - D U - U D U)
      const strumBeats = [
        { b: 0.0, dir: 1, amp: 0.16 },
        { b: 1.0, dir: 1, amp: 0.14 },
        { b: 1.5, dir: -1, amp: 0.11 },
        { b: 2.5, dir: -1, amp: 0.12 },
        { b: 3.0, dir: 1, amp: 0.14 },
        { b: 3.5, dir: -1, amp: 0.10 }
      ];
      for (const st of strumBeats) {
        const stStart = barStartIdx + Math.floor(st.b * beatSec * TARGET_SR);
        const ordered = st.dir > 0 ? [bassHz, ...chordFreqs] : [...chordFreqs].reverse();
        ordered.forEach((f, idx) => {
          const stagger = idx * Math.floor(0.014 * TARGET_SR);
          if (stStart + stagger < totalLen) {
            addKarplusPluck(
              outL,
              outR,
              stStart + stagger,
              Math.floor(1.4 * beatSec * TARGET_SR),
              f,
              st.amp,
              idx % 2 === 0 ? -0.25 : 0.25
            );
          }
        });
      }
    }

    // Continuous per-sample synthesis within this bar (Bass + Pad / Piano / Rhodes / EDM Pluck)
    for (let i = 0; i < barLenSamples; i++) {
      const tBar = i / TARGET_SR;
      const beatPos = tBar / beatSec; // 0..4
      const fracBeat = beatPos % 1;
      const halfBeat = (beatPos * 2) % 1;

      let sigL = 0;
      let sigR = 0;

      if (genre.id === 'pop') {
        // Bouncy 8th-note synth bass
        const bEnv = Math.exp(-4.5 * halfBeat) * (1 - Math.exp(-90 * halfBeat));
        const bass = Math.tanh(Math.sin(2 * Math.PI * bassHz * tBar) * 1.4) * 0.26 * bEnv;
        // Warm stereo detuned synth pad + 8th pluck arpeggio
        let padL = 0, padR = 0;
        for (let k = 0; k < chordFreqs.length; k++) {
          const f = chordFreqs[k];
          padL += Math.sin(2 * Math.PI * f * 0.998 * tBar) * 0.065;
          padR += Math.sin(2 * Math.PI * f * 1.002 * tBar) * 0.065;
        }
        const arpIdx = Math.floor(beatPos * 2) % chordFreqs.length;
        const arpF = chordFreqs[arpIdx] * 2;
        const arpEnv = Math.exp(-7.5 * halfBeat);
        const arp = (Math.sin(2 * Math.PI * arpF * tBar) + 0.35 * Math.sin(4 * Math.PI * arpF * tBar)) * 0.075 * arpEnv;
        const pump = 0.65 + 0.35 * Math.min(1, fracBeat * 2.5); // subtle groove pump
        sigL = bass + (padL + arp * 0.8) * pump;
        sigR = bass + (padR + arp * 1.2) * pump;
      } else if (genre.id === 'ballad') {
        // Warm sustained bass + FM Grand Piano arpeggio (8th notes) + stereo string pad
        const bassEnv = Math.min(1, tBar * 35) * Math.exp(-0.7 * tBar);
        const bass = Math.sin(2 * Math.PI * bassHz * tBar) * 0.24 * bassEnv;

        const arpStep = Math.floor(beatPos * 2);
        const arpT = (tBar - arpStep * beatSec * 0.5);
        const noteF = chordFreqs[arpStep % chordFreqs.length];
        const pEnv = Math.exp(-3.4 * arpT) * (1 - Math.exp(-160 * arpT));
        const mod = Math.sin(2 * Math.PI * noteF * 2 * arpT) * 0.85 * Math.exp(-9 * arpT);
        const piano = Math.sin(2 * Math.PI * noteF * arpT + mod) * 0.16 * pEnv;

        let strL = 0, strR = 0;
        const strEnv = Math.min(1, tBar * 1.8) * (tBar > 3.5 * beatSec ? Math.max(0, 1 - (tBar - 3.5 * beatSec) / (0.5 * beatSec)) : 1);
        for (let k = 0; k < chordFreqs.length; k++) {
          const f = chordFreqs[k];
          strL += Math.sin(2 * Math.PI * f * 0.997 * tBar + k) * 0.052 * strEnv;
          strR += Math.sin(2 * Math.PI * f * 1.003 * tBar + k * 1.3) * 0.052 * strEnv;
        }
        sigL = bass + piano * 0.9 + strL;
        sigR = bass + piano * 1.1 + strR;
      } else if (genre.id === 'lofi') {
        // Warm Rhodes electric piano 7th chords with tape flutter + deep sine bass
        const flutter = 1 + 0.0014 * Math.sin(2 * Math.PI * 4.2 * tBar);
        const bNoteT = tBar % (2 * beatSec);
        const bass = Math.sin(2 * Math.PI * bassHz * tBar) * 0.27 * Math.exp(-1.4 * bNoteT) * Math.min(1, bNoteT * 60);

        const hitT = tBar % (2 * beatSec);
        const rhodesEnv = Math.exp(-1.6 * hitT) * Math.min(1, hitT * 90);
        const tremL = 0.82 + 0.18 * Math.sin(2 * Math.PI * 3.2 * tBar);
        const tremR = 0.82 - 0.18 * Math.sin(2 * Math.PI * 3.2 * tBar);
        let rhodes = 0;
        for (let k = 0; k < chordFreqs.length; k++) {
          const f = chordFreqs[k] * flutter;
          const tine = Math.sin(2 * Math.PI * f * 3 * hitT) * 0.18 * Math.exp(-14 * hitT);
          rhodes += (Math.sin(2 * Math.PI * f * hitT) + tine) * 0.075;
        }
        sigL = bass + rhodes * rhodesEnv * tremL;
        sigR = bass + rhodes * rhodesEnv * tremR;
      } else if (genre.id === 'edm') {
        // Off-beat VinaHouse / Festival pumping bass + sidechained supersaw chords
        const sidechain = Math.min(1, Math.pow(fracBeat, 0.85) * 1.35);
        const offBeatEnv = fracBeat >= 0.45 ? Math.exp(-6.5 * (fracBeat - 0.45)) * Math.min(1, (fracBeat - 0.45) * 40) : 0;
        const sawBass = (2 * ((bassHz * tBar) % 1) - 1) * 0.35 + Math.sin(2 * Math.PI * bassHz * tBar) * 0.65;
        const bass = Math.tanh(sawBass * 1.6) * 0.32 * offBeatEnv;

        let sawL = 0, sawR = 0;
        for (let k = 0; k < chordFreqs.length; k++) {
          const f = chordFreqs[k];
          const s1 = 2 * ((f * 0.995 * tBar) % 1) - 1;
          const s2 = 2 * ((f * 1.005 * tBar) % 1) - 1;
          sawL += (s1 * 0.4 + Math.sin(2 * Math.PI * f * tBar) * 0.6) * 0.062;
          sawR += (s2 * 0.4 + Math.sin(2 * Math.PI * f * 1.002 * tBar) * 0.6) * 0.062;
        }
        sigL = bass + sawL * sidechain;
        sigR = bass + sawR * sidechain;
      } else if (genre.id === 'trap') {
        // Booming 808 Sub Bass with pitch punch + atmospheric minor bell arpeggio
        const trigBeats = beatPos < 1.5 ? beatPos : beatPos < 2.5 ? beatPos - 1.5 : beatPos - 2.5;
        const t808 = trigBeats * beatSec;
        const glide = 1 + 0.35 * Math.exp(-32 * t808);
        const env808 = Math.exp(-1.5 * t808) * Math.min(1, t808 * 120);
        const sub = Math.tanh(Math.sin(2 * Math.PI * bassHz * glide * t808) * 1.65) * 0.33 * env808;

        const arpIdx = Math.floor(beatPos * 2) % chordFreqs.length;
        const bellF = chordFreqs[arpIdx] * 2;
        const bellEnv = Math.exp(-6.5 * halfBeat);
        const bell = Math.sin(2 * Math.PI * bellF * tBar + Math.sin(2 * Math.PI * bellF * 1.5 * tBar) * 0.7 * bellEnv) * 0.08 * bellEnv;
        sigL = sub + bell * 0.85;
        sigR = sub + bell * 1.15;
      } else if (genre.id === 'acoustic') {
        // Warm acoustic upright bass root & fifth on beats 1 and 3
        const bT = (beatPos % 2) * beatSec;
        const bF = beatPos >= 2 ? bassHz * 1.498 : bassHz;
        const bass = Math.sin(2 * Math.PI * bF * tBar) * 0.22 * Math.exp(-2.4 * bT) * Math.min(1, bT * 80);
        sigL = bass;
        sigR = bass;
      }

      outL[barStartIdx + i] += sigL;
      outR[barStartIdx + i] += sigR;
    }
  }

  // Gentle vocal-priority ducking (~20% duck when vocals sing) + smooth outro fade
  const fadeOutSamples = Math.floor(1.4 * TARGET_SR);
  let vEnv = 0;
  for (let i = 0; i < totalLen; i++) {
    const vAbs = Math.abs(vocalL[i] || 0);
    vEnv = vAbs > vEnv ? vEnv * 0.99 + vAbs * 0.01 : vEnv * 0.9995 + vAbs * 0.0005;
    const duck = 1 - Math.min(0.24, vEnv * 0.36);
    const tail = i > totalLen - fadeOutSamples ? (totalLen - i) / fadeOutSamples : 1;
    outL[i] *= duck * tail;
    outR[i] *= duck * tail;
  }

  return { backL: outL, backR: outR };
}

/* Combine Vocal & Backing stems according to mixer gains & mode */
function mixSongStems(vocalL, vocalR, backL, backR, vocalGain, beatGain, mixMode) {
  const len = Math.max(vocalL.length, backL.length);
  const mixL = new Float32Array(len);
  const mixR = new Float32Array(len);
  const vG = mixMode === 'instrumental' ? 0 : vocalGain;
  const bG = mixMode === 'acapella' ? 0 : beatGain;

  for (let i = 0; i < len; i++) {
    const l = (vocalL[i] || 0) * vG + (backL[i] || 0) * bG;
    const r = (vocalR[i] || 0) * vG + (backR[i] || 0) * bG;
    // Mastering soft limiter (-0.3 dBFS ceiling)
    mixL[i] = Math.abs(l) > 0.82 ? Math.tanh(l * 0.95) * 0.97 : l;
    mixR[i] = Math.abs(r) > 0.82 ? Math.tanh(r * 0.95) * 0.97 : r;
  }
  return { mixL, mixR };
}

export function SpeechToSongStudio({ onNotify, initialFile }) {
  // Voice input state
  const [sourceLabel, setSourceLabel] = useState(DEMO_PHRASES[0].label);
  const [voiceMono, setVoiceMono] = useState(() => synthesizeDemoSpeechMono(DEMO_PHRASES[0]));
  const [lyricsText, setLyricsText] = useState(DEMO_PHRASES[0].lyrics);
  const [activeDemoId, setActiveDemoId] = useState(DEMO_PHRASES[0].id);

  // Microphone recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState('');

  // Song composition & DSP parameters
  const [genreId, setGenreId] = useState('pop');
  const [rootKey, setRootKey] = useState(0); // 0 = C
  const [scaleId, setScaleId] = useState('major');
  const [melodyMode, setMelodyMode] = useState('tonal-smart');
  const [bpm, setBpm] = useState(118);
  const [octaveShift, setOctaveShift] = useState(0);
  const [autoTune, setAutoTune] = useState(0.92);
  const [vibrato, setVibrato] = useState(0.45);
  const [harmony, setHarmony] = useState(0.38);
  const [reverb, setReverb] = useState(0.42);
  const [customOffsets, setCustomOffsets] = useState({});
  const [variantSeed, setVariantSeed] = useState(0);

  // Mixer & Playback state
  const [vocalGain, setVocalGain] = useState(1.08);
  const [beatGain, setBeatGain] = useState(0.84);
  const [mixMode, setMixMode] = useState('full'); // 'full' | 'acapella' | 'instrumental'
  const [isPlayingSong, setIsPlayingSong] = useState(false);
  const [isPlayingRaw, setIsPlayingRaw] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [isRendering, setIsRendering] = useState(false);

  // Refs for Web Audio playback & visualizer
  const audioCtxRef = useRef(null);
  const activeSourceRef = useRef(null);
  const playStartCtxTimeRef = useRef(0);
  const playOffsetSecRef = useRef(0);
  const rafRef = useRef(null);
  const canvasRef = useRef(null);
  const stemsRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const speechRecRef = useRef(null);
  const micRafRef = useRef(null);

  const genre = useMemo(() => GENRES.find((g) => g.id === genreId) || GENRES[0], [genreId]);

  const getAudioCtx = useCallback(() => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtxRef.current = new Ctx({ sampleRate: TARGET_SR });
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const stopPlayback = useCallback(() => {
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.onended = null;
        activeSourceRef.current.stop();
      } catch { /* already stopped */ }
      activeSourceRef.current = null;
    }
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setIsPlayingSong(false);
    setIsPlayingRaw(false);
  }, []);

  // Analyze voice syllables whenever voiceMono changes
  const analysis = useMemo(() => analyzeSpeechSyllables(voiceMono), [voiceMono]);

  // Compute musical arrangement (notes, timing, frequencies)
  const arrangement = useMemo(
    () =>
      buildSongArrangement({
        syllables: analysis.syllables,
        speakerBaseHz: analysis.speakerBaseHz,
        lyricsText,
        genre,
        rootKey,
        scaleId,
        melodyMode,
        bpm,
        octaveShift,
        customOffsets,
        variantSeed
      }),
    [analysis, lyricsText, genre, rootKey, scaleId, melodyMode, bpm, octaveShift, customOffsets, variantSeed]
  );

  // Synthesize Vocal & Backing stems whenever musical/DSP params change
  useEffect(() => {
    stopPlayback();
    setIsRendering(true);
    const timer = setTimeout(() => {
      const { vocalL, vocalR } = synthesizeVocalStem(voiceMono, arrangement, {
        autoTune,
        vibrato,
        harmony,
        reverb,
        bpm
      });
      const { backL, backR } = synthesizeBackingStem(arrangement, vocalL, {
        genre,
        rootKey,
        bpm
      });
      stemsRef.current = { vocalL, vocalR, backL, backR };
      setPlayheadSec(0);
      setIsRendering(false);
    }, 15);
    return () => clearTimeout(timer);
  }, [voiceMono, arrangement, autoTune, vibrato, harmony, reverb, bpm, genre, rootKey, stopPlayback]);

  // Handle initialFile handoff if user dropped an audio file on Home
  const decodeAndLoadFile = useCallback(
    async (file) => {
      if (!file) return;
      stopPlayback();
      try {
        const arrayBuf = await file.arrayBuffer();
        const ctx = getAudioCtx();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        const cleanMono = audioBufferToCleanMono(decoded);
        setVoiceMono(cleanMono);
        setActiveDemoId('');
        setCustomOffsets({});
        setSourceLabel(`${file.name} (${decoded.duration.toFixed(1)}s)`);
        const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        setLyricsText(baseName);
        onNotify?.(`Đã tách âm tiết & tạo nhạc từ giọng nói "${file.name}"!`);
      } catch {
        onNotify?.('Không thể giải mã file âm thanh này. Hãy thử file WAV, MP3, M4A hoặc WebM.');
      }
    },
    [getAudioCtx, onNotify, stopPlayback]
  );

  useEffect(() => {
    if (initialFile) decodeAndLoadFile(initialFile);
  }, [initialFile, decodeAndLoadFile]);

  // Recording timer
  useEffect(() => {
    if (!isRecording) return undefined;
    const t = setInterval(() => setRecSeconds((s) => s + 0.1), 100);
    return () => clearInterval(t);
  }, [isRecording]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopPlayback();
      if (micRafRef.current) cancelAnimationFrame(micRafRef.current);
      if (mediaStreamRef.current) mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      try { speechRecRef.current?.stop(); } catch { /* ignore */ }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopPlayback]);

  // Draw Piano-Roll & Waveform Canvas
  const drawVisualizer = useCallback(
    (curSec) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(180, Math.floor(rect.height));
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.scale(dpr, dpr);

      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      ctx.fillStyle = isDark ? '#0b1220' : '#0f172a';
      ctx.fillRect(0, 0, w, h);

      const totalSec = Math.max(1, arrangement.totalSec);
      const beatSec = 60 / bpm;

      // Draw vertical beat & bar grid lines
      const numBeats = Math.ceil(arrangement.totalBeats);
      for (let b = 0; b <= numBeats; b++) {
        const x = ((b * beatSec) / totalSec) * w;
        ctx.strokeStyle = b % 4 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.05)';
        ctx.lineWidth = b % 4 === 0 ? 1.2 : 1;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
        if (b % 4 === 0 && b < numBeats) {
          ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
          ctx.font = '600 10px Inter, sans-serif';
          ctx.fillText(`Ô nhịp ${b / 4 + 1}`, x + 5, 14);
        }
      }

      // Draw backing + vocal mixed waveform silhouette in lower background
      const stems = stemsRef.current;
      if (stems) {
        const step = Math.max(1, Math.floor(stems.vocalL.length / w));
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = 0; x < w; x++) {
          const idx = Math.min(stems.backL.length - 1, x * step);
          const amp = ((stems.backL[idx] || 0) * beatGain + (stems.vocalL[idx] || 0) * vocalGain) * 0.5;
          const y = h - 26 - Math.min(22, Math.abs(amp) * 40);
          ctx.moveTo(x, h - 4);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Draw sung melody syllable blocks (Piano Roll with lyrics)
      const midis = arrangement.notes.map((n) => n.midi);
      const minMidi = Math.min(...midis, 55) - 2;
      const maxMidi = Math.max(...midis, 72) + 2;
      const spanMidi = Math.max(10, maxMidi - minMidi);
      const topPad = 26;
      const rollHeight = h - 56;

      for (const note of arrangement.notes) {
        const x = (note.startSec / totalSec) * w;
        const bw = Math.max(18, (note.durSec / totalSec) * w - 3);
        const normY = 1 - (note.midi - minMidi) / spanMidi;
        const y = topPad + normY * (rollHeight - 28);
        const bh = 26;
        const active = isPlayingSong && curSec >= note.startSec && curSec <= note.startSec + note.durSec;

        ctx.fillStyle = active ? '#f37423' : 'rgba(14, 165, 233, 0.86)';
        ctx.beginPath();
        ctx.roundRect(x, y, bw, bh, 6);
        ctx.fill();

        ctx.strokeStyle = active ? '#fde047' : 'rgba(255,255,255,0.28)';
        ctx.lineWidth = active ? 2 : 1;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = '700 11px "Be Vietnam Pro", Inter, sans-serif';
        const label = bw > 54 ? `${note.word} · ${note.noteLabel}` : note.word;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x + 3, y, Math.max(0, bw - 6), bh);
        ctx.clip();
        ctx.fillText(label, x + 6, y + 17);
        ctx.restore();
      }

      // Playhead cursor
      const px = Math.min(w, Math.max(0, (curSec / totalSec) * w));
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, h);
      ctx.stroke();

      ctx.restore();
    },
    [arrangement, bpm, beatGain, vocalGain, isPlayingSong]
  );

  useEffect(() => {
    drawVisualizer(playheadSec);
  }, [drawVisualizer, playheadSec, isRendering]);

  // Play mixed song from offsetSec
  const playGeneratedSong = useCallback(
    (startFromSec = 0) => {
      const stems = stemsRef.current;
      if (!stems) return;
      stopPlayback();

      const ctx = getAudioCtx();
      const { mixL, mixR } = mixSongStems(
        stems.vocalL,
        stems.vocalR,
        stems.backL,
        stems.backR,
        vocalGain,
        beatGain,
        mixMode
      );

      const buf = ctx.createBuffer(2, mixL.length, TARGET_SR);
      buf.getChannelData(0).set(mixL);
      buf.getChannelData(1).set(mixR);

      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);

      const clampedOffset = Math.max(0, Math.min(buf.duration - 0.05, startFromSec));
      playStartCtxTimeRef.current = ctx.currentTime;
      playOffsetSecRef.current = clampedOffset;
      activeSourceRef.current = src;
      setIsPlayingSong(true);

      const tick = () => {
        if (!activeSourceRef.current) return;
        const elapsed = ctx.currentTime - playStartCtxTimeRef.current + playOffsetSecRef.current;
        if (elapsed >= buf.duration) {
          setPlayheadSec(0);
          setIsPlayingSong(false);
          activeSourceRef.current = null;
          return;
        }
        setPlayheadSec(elapsed);
        rafRef.current = requestAnimationFrame(tick);
      };

      src.onended = () => {
        if (activeSourceRef.current === src) {
          activeSourceRef.current = null;
          setIsPlayingSong(false);
          setPlayheadSec(0);
        }
      };

      src.start(0, clampedOffset);
      rafRef.current = requestAnimationFrame(tick);
    },
    [getAudioCtx, stopPlayback, vocalGain, beatGain, mixMode]
  );

  // Play original raw spoken voice for A/B comparison
  const playRawSpeech = useCallback(() => {
    if (isPlayingRaw) {
      stopPlayback();
      return;
    }
    stopPlayback();
    const ctx = getAudioCtx();
    const buf = ctx.createBuffer(1, voiceMono.length, TARGET_SR);
    buf.getChannelData(0).set(voiceMono);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    activeSourceRef.current = src;
    setIsPlayingRaw(true);
    src.onended = () => {
      if (activeSourceRef.current === src) {
        activeSourceRef.current = null;
        setIsPlayingRaw(false);
      }
    };
    src.start();
  }, [isPlayingRaw, stopPlayback, getAudioCtx, voiceMono]);

  // Select genre preset (updates recommended BPM, key, scale & melody contour)
  const handleSelectGenre = (g) => {
    setGenreId(g.id);
    setBpm(g.bpm);
    setRootKey(g.defaultKey);
    setScaleId(g.defaultScale);
    setMelodyMode(g.defaultMelody);
  };

  // Load one of the 3 built-in formant spoken demo voices
  const handleLoadDemo = (demo) => {
    stopPlayback();
    setActiveDemoId(demo.id);
    setSourceLabel(demo.label);
    setLyricsText(demo.lyrics);
    setCustomOffsets({});
    setVoiceMono(synthesizeDemoSpeechMono(demo));
    onNotify?.(`Đã nạp "${demo.label}" và chuyển thành bài hát!`);
  };

  // Start live microphone recording (+ optional Web Speech API Vietnamese lyric transcription)
  const startMicRecording = async () => {
    stopPlayback();
    setMicError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      mediaStreamRef.current = stream;

      // Live level meter
      const ctx = getAudioCtx();
      const micSrc = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      micSrc.connect(analyser);
      const timeData = new Float32Array(analyser.fftSize);
      const updateMeter = () => {
        analyser.getFloatTimeDomainData(timeData);
        let sum = 0;
        for (let i = 0; i < timeData.length; i++) sum += timeData[i] * timeData[i];
        setMicLevel(Math.min(1, Math.sqrt(sum / timeData.length) * 4.2));
        micRafRef.current = requestAnimationFrame(updateMeter);
      };
      micRafRef.current = requestAnimationFrame(updateMeter);

      // Optional live speech-to-text for lyrics display
      let capturedTranscript = '';
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.lang = 'vi-VN';
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (ev) => {
            let txt = '';
            for (let i = 0; i < ev.results.length; i++) {
              txt += ev.results[i][0].transcript + ' ';
            }
            capturedTranscript = txt.trim();
            if (capturedTranscript) setLyricsText(capturedTranscript);
          };
          rec.start();
          speechRecRef.current = rec;
        } catch { /* SpeechRecognition optional */ }
      }

      const chunks = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        if (micRafRef.current) cancelAnimationFrame(micRafRef.current);
        setMicLevel(0);
        stream.getTracks().forEach((t) => t.stop());
        try { speechRecRef.current?.stop(); } catch { /* ignore */ }

        try {
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          const ab = await blob.arrayBuffer();
          const decoded = await getAudioCtx().decodeAudioData(ab);
          const clean = audioBufferToCleanMono(decoded);
          setVoiceMono(clean);
          setActiveDemoId('');
          setCustomOffsets({});
          setSourceLabel(`Giọng thu âm Micro (${decoded.duration.toFixed(1)}s)`);
          if (!capturedTranscript) {
            setLyricsText((prev) => (DEMO_PHRASES.some((d) => d.lyrics === prev) ? '' : prev));
          }
          onNotify?.('Đã thu âm xong và biến giọng nói của bạn thành bài hát!');
        } catch {
          setMicError('Đoạn thu âm quá ngắn hoặc không giải mã được. Vui lòng nói rõ hơn trong 2–15 giây.');
        }
      };

      mediaRecorderRef.current = recorder;
      setRecSeconds(0);
      setIsRecording(true);
      recorder.start();
    } catch {
      setMicError('Chưa cấp quyền Microphone trên trình duyệt. Bạn có thể tải file ghi âm lên hoặc bấm chọn Giọng Mẫu bên cạnh.');
    }
  };

  const stopMicRecording = () => {
    setIsRecording(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  // Download WAV (Full song, Acapella sung voice, or Instrumental beat)
  const handleDownloadWav = (targetType = 'full') => {
    const stems = stemsRef.current;
    if (!stems) return;
    const { mixL, mixR } = mixSongStems(
      stems.vocalL,
      stems.vocalR,
      stems.backL,
      stems.backR,
      vocalGain,
      beatGain,
      targetType
    );
    const blob = channelsToWavBlob(mixL, mixR, TARGET_SR);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const suffix = targetType === 'acapella' ? 'vocal-autotune' : targetType === 'instrumental' ? 'beat-karaoke' : `${genre.id}-${bpm}bpm`;
    a.href = url;
    a.download = `dnutools-songify-${suffix}.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    onNotify?.('Đã xuất file nhạc WAV Stereo 44.1kHz thành công!');
  };

  const nudgeSyllableNote = (idx, delta) => {
    setCustomOffsets((prev) => ({
      ...prev,
      [idx]: Math.max(-6, Math.min(6, (prev[idx] || 0) + delta))
    }));
  };

  const handleCanvasSeek = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const targetSec = ratio * arrangement.totalSec;
    setPlayheadSec(targetSec);
    if (isPlayingSong) {
      playGeneratedSong(targetSec);
    }
  };

  return (
    <div className="sts-studio">
      {/* BƯỚC 1: NHẬP GIỌNG NÓI & LỜI */}
      <div className="sts-grid-top">
        <div className="sts-card">
          <div className="sts-card-head">
            <span className="sts-step-badge">Bước 1</span>
            <h3>Nhập đoạn giọng nói của bạn</h3>
            <span className="sts-meta-pill">
              <FileAudio size={13} /> {sourceLabel} · {analysis.syllables.length} âm tiết · Tone gốc {Math.round(analysis.speakerBaseHz)} Hz
            </span>
          </div>

          <div className="sts-input-actions">
            {!isRecording ? (
              <button type="button" id="btn-sts-record" className="sts-rec-btn" onClick={startMicRecording}>
                <Mic size={17} />
                <span>Thu âm giọng nói</span>
              </button>
            ) : (
              <button type="button" id="btn-sts-stop-record" className="sts-rec-btn recording" onClick={stopMicRecording}>
                <Square size={16} />
                <span>Dừng thu ({recSeconds.toFixed(1)}s)</span>
              </button>
            )}

            <label className="btn-secondary btn-sm sts-upload-label">
              <Upload size={15} />
              <span>Tải file giọng nói (.mp3, .wav, .m4a…)</span>
              <input
                type="file"
                id="input-sts-upload"
                accept="audio/*,video/*"
                hidden
                onChange={(e) => {
                  if (e.target.files?.[0]) decodeAndLoadFile(e.target.files[0]);
                  e.target.value = '';
                }}
              />
            </label>

            <button
              type="button"
              id="btn-sts-play-raw"
              className="btn-secondary btn-sm"
              onClick={playRawSpeech}
              title="Nghe lại đoạn giọng nói gốc chưa ghép nhạc"
            >
              {isPlayingRaw ? <Square size={14} /> : <Volume2 size={15} />}
              <span>{isPlayingRaw ? 'Dừng giọng gốc' : 'Nghe giọng gốc'}</span>
            </button>
          </div>

          {isRecording && (
            <div className="sts-meter-wrap">
              <Radio size={14} className="sts-pulse-icon" />
              <span>Đang lắng nghe giọng nói… Hãy đọc rõ từng câu (3 – 15 giây)</span>
              <div className="sts-meter-track">
                <div className="sts-meter-fill" style={{ width: `${Math.round(micLevel * 100)}%` }} />
              </div>
            </div>
          )}

          {micError && <div className="sts-alert">{micError}</div>}

          <div className="sts-demo-row">
            <span className="sts-demo-title">Thử nhanh giọng đọc mẫu:</span>
            {DEMO_PHRASES.map((d) => (
              <button
                key={d.id}
                type="button"
                className={`jk-chip ${activeDemoId === d.id ? 'active' : ''}`}
                onClick={() => handleLoadDemo(d)}
              >
                {d.label}
              </button>
            ))}
          </div>

          <div className="sts-lyrics-box">
            <label htmlFor="sts-lyrics-input">
              Lời giọng nói hiển thị trên từng nốt nhạc (tùy chọn — giúp bám từng âm tiết trực quan):
            </label>
            <input
              id="sts-lyrics-input"
              className="jk-input"
              value={lyricsText}
              onChange={(e) => setLyricsText(e.target.value)}
              placeholder="Nhập câu bạn vừa nói để gán chữ lên từng nốt nhạc…"
            />
          </div>
        </div>

        {/* BƯỚC 2: CHỌN THỂ LOẠI NHẠC */}
        <div className="sts-card">
          <div className="sts-card-head">
            <span className="sts-step-badge">Bước 2</span>
            <h3>Chọn dòng nhạc & hòa âm</h3>
          </div>
          <div className="sts-genre-grid">
            {GENRES.map((g) => (
              <button
                key={g.id}
                type="button"
                id={`btn-genre-${g.id}`}
                className={`sts-genre-card ${genreId === g.id ? 'active' : ''}`}
                onClick={() => handleSelectGenre(g)}
              >
                <div className="sts-genre-top">
                  <Disc3 size={16} />
                  <strong>{g.name}</strong>
                  <em>{g.bpm} BPM</em>
                </div>
                <small>{g.desc}</small>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* BƯỚC 3: PIANO ROLL TRỰC QUAN & TRÌNH PHÁT BÀI HÁT */}
      <div className="sts-card sts-player-card">
        <div className="sts-player-header">
          <div className="sts-player-main-controls">
            <button
              type="button"
              id="btn-sts-play-song"
              className="sts-play-hero"
              disabled={isRendering}
              onClick={() => (isPlayingSong ? stopPlayback() : playGeneratedSong(playheadSec >= arrangement.totalSec - 0.2 ? 0 : playheadSec))}
            >
              {isPlayingSong ? <Pause size={20} /> : <Play size={20} />}
              <span>{isRendering ? 'Đang dựng bài hát…' : isPlayingSong ? 'Tạm dừng' : 'Phát Bài Hát Có Lời'}</span>
            </button>

            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                stopPlayback();
                setPlayheadSec(0);
              }}
              title="Về đầu bài"
            >
              <RotateCcw size={14} />
            </button>

            <span className="sts-time-readout">
              {formatSec(playheadSec)} / {formatSec(arrangement.totalSec)}
            </span>
          </div>

          <div className="sts-mode-pills" role="group" aria-label="Chế độ nghe">
            <button
              type="button"
              className={`jk-chip ${mixMode === 'full' ? 'active' : ''}`}
              onClick={() => {
                setMixMode('full');
                if (isPlayingSong) setTimeout(() => playGeneratedSong(playheadSec), 10);
              }}
            >
              Bài hát đầy đủ
            </button>
            <button
              type="button"
              className={`jk-chip ${mixMode === 'acapella' ? 'active' : ''}`}
              onClick={() => {
                setMixMode('acapella');
                if (isPlayingSong) setTimeout(() => playGeneratedSong(playheadSec), 10);
              }}
            >
              Chỉ giọng hát (Acapella)
            </button>
            <button
              type="button"
              className={`jk-chip ${mixMode === 'instrumental' ? 'active' : ''}`}
              onClick={() => {
                setMixMode('instrumental');
                if (isPlayingSong) setTimeout(() => playGeneratedSong(playheadSec), 10);
              }}
            >
              Chỉ nhạc nền (Beat)
            </button>
          </div>

          <div className="sts-export-actions">
            <button
              type="button"
              id="btn-sts-download-song"
              className="btn-primary btn-sm"
              disabled={isRendering}
              onClick={() => handleDownloadWav('full')}
            >
              <Download size={15} />
              <span>Tải Bài Hát (.WAV)</span>
            </button>
            <button
              type="button"
              id="btn-sts-download-vocal"
              className="btn-secondary btn-sm"
              disabled={isRendering}
              onClick={() => handleDownloadWav('acapella')}
            >
              <Music size={14} />
              <span>Tải riêng Giọng hát</span>
            </button>
          </div>
        </div>

        <div className="sts-canvas-wrap" onClick={handleCanvasSeek} title="Nhấn vào dòng thời gian để tua">
          <canvas ref={canvasRef} className="sts-canvas" />
        </div>

        {/* Chỉnh cao độ từng từ / âm tiết trên giai điệu */}
        <div className="sts-note-strip-head">
          <span>
            <Sparkles size={14} /> Chuỗi nốt giai điệu từ giọng nói ({NOTE_NAMES[rootKey]} {scaleId === 'minor' ? 'Thứ' : scaleId === 'pentatonic' ? 'Ngũ cung' : 'Trưởng'} · {bpm} BPM) — bấm ▲/▼ trên từng từ để đổi nốt theo ý muốn:
          </span>
          <div className="sts-note-strip-btns">
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setVariantSeed((v) => v + 1)}
            >
              <Wand2 size={13} /> Đảo biến tấu giai điệu
            </button>
            {Object.keys(customOffsets).length > 0 && (
              <button type="button" className="btn-secondary btn-sm" onClick={() => setCustomOffsets({})}>
                <RefreshCw size={13} /> Đặt lại nốt
              </button>
            )}
          </div>
        </div>

        <div className="sts-syllable-list">
          {arrangement.notes.map((n) => (
            <div key={n.index} className="sts-syl-pill">
              <button
                type="button"
                aria-label={`Tăng nốt từ ${n.word}`}
                onClick={() => nudgeSyllableNote(n.index, 1)}
              >
                <ChevronUp size={13} />
              </button>
              <strong>{n.word}</strong>
              <em>{n.noteLabel}</em>
              <button
                type="button"
                aria-label={`Giảm nốt từ ${n.word}`}
                onClick={() => nudgeSyllableNote(n.index, -1)}
              >
                <ChevronDown size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* BƯỚC 4: BÀN ĐIỀU KHIỂN AUTO-TUNE, GIAI ĐIỆU & MIXER PHÒNG THU */}
      <div className="sts-card">
        <div className="sts-card-head">
          <Sliders size={16} />
          <h3>Tinh chỉnh Auto-Tune, Tone nhạc & Bàn trộn phòng thu</h3>
        </div>

        <div className="sts-controls-grid">
          <div className="sts-field">
            <label htmlFor="sts-melody-select">Kiểu biến giọng thành giai điệu</label>
            <select
              id="sts-melody-select"
              className="jk-input"
              value={melodyMode}
              onChange={(e) => setMelodyMode(e.target.value)}
            >
              {MELODY_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <small>{MELODY_MODES.find((m) => m.id === melodyMode)?.desc}</small>
          </div>

          <div className="sts-field">
            <label htmlFor="sts-key-select">Tone chủ đạo (Key) & Thang âm</label>
            <div className="sts-inline-selects">
              <select
                id="sts-key-select"
                className="jk-input"
                value={rootKey}
                onChange={(e) => setRootKey(Number(e.target.value))}
              >
                {NOTE_NAMES.map((nm, idx) => (
                  <option key={nm} value={idx}>
                    Tone {nm}
                  </option>
                ))}
              </select>
              <select
                id="sts-scale-select"
                className="jk-input"
                value={scaleId}
                onChange={(e) => setScaleId(e.target.value)}
              >
                {Object.entries(SCALES).map(([id, sc]) => (
                  <option key={id} value={id}>
                    {sc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="sts-field">
            <label>
              Nhịp độ (Tempo): <strong>{bpm} BPM</strong>
            </label>
            <input
              type="range"
              min={68}
              max={152}
              step={2}
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
            />
          </div>

          <div className="sts-field">
            <label>
              Độ cao quãng giọng: <strong>{octaveShift > 0 ? `+${octaveShift}` : octaveShift} bán âm</strong>
            </label>
            <input
              type="range"
              min={-7}
              max={7}
              step={1}
              value={octaveShift}
              onChange={(e) => setOctaveShift(Number(e.target.value))}
            />
          </div>

          <div className="sts-field">
            <label>
              Độ bắt nốt Auto-Tune: <strong>{Math.round(autoTune * 100)}%</strong>
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={autoTune}
              onChange={(e) => setAutoTune(Number(e.target.value))}
            />
          </div>

          <div className="sts-field">
            <label>
              Độ ngân rung giọng (Vibrato): <strong>{Math.round(vibrato * 100)}%</strong>
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={vibrato}
              onChange={(e) => setVibrato(Number(e.target.value))}
            />
          </div>

          <div className="sts-field">
            <label>
              Bè hòa âm (Vocal Harmony): <strong>{Math.round(harmony * 100)}%</strong>
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={harmony}
              onChange={(e) => setHarmony(Number(e.target.value))}
            />
          </div>

          <div className="sts-field">
            <label>
              Độ vang phòng thu (Reverb & Delay): <strong>{Math.round(reverb * 100)}%</strong>
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={reverb}
              onChange={(e) => setReverb(Number(e.target.value))}
            />
          </div>

          <div className="sts-field">
            <label>
              Âm lượng Giọng hát (Vocal): <strong>{Math.round(vocalGain * 100)}%</strong>
            </label>
            <input
              type="range"
              min={0}
              max={1.6}
              step={0.05}
              value={vocalGain}
              onChange={(e) => setVocalGain(Number(e.target.value))}
            />
          </div>

          <div className="sts-field">
            <label>
              Âm lượng Nhạc nền (Beat): <strong>{Math.round(beatGain * 100)}%</strong>
            </label>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={beatGain}
              onChange={(e) => setBeatGain(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="sts-tech-foot">
          <CheckCircle2 size={15} />
          <span>
            Pipeline DSP 100% cục bộ: Tách âm tiết giữ nguyên phụ âm đầu → Dò cao độ YIN F0 → Kéo giãn & khóa nốt giai điệu (Granular Overlap-Add Auto-Tune) → Hòa âm 6 ban nhạc Stereo.
          </span>
        </div>
      </div>
    </div>
  );
}
