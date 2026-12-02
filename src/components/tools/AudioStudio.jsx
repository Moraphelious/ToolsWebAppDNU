import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Upload, Play, Square, Scissors, Volume2, FastForward,
  Rewind, Sliders, Download, ZoomIn, ZoomOut, RotateCcw,
  Activity, AlertTriangle, Maximize2, Layers
} from 'lucide-react';

function linearToDb(val) {
  if (val <= 0.00001) return -96;
  return 20 * Math.log10(val);
}

function formatTimePrecise(sec) {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

// Convert AudioBuffer to standard 16-bit PCM WAV Blob
function audioBufferToWav(buffer) {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1;
  const bitDepth = 16;

  const numSamples = buffer.length * numChannels;
  const byteRate = (sampleRate * numChannels * bitDepth) / 8;
  const blockAlign = (numChannels * bitDepth) / 8;
  const dataSize = numSamples * (bitDepth / 8);
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeString = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, format, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < numChannels; c++) {
      let sample = Math.max(-1, Math.min(1, channels[c][i]));
      sample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, sample, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

// Create a rich stereo studio demo track (kick transient + warm chord + L/R stereo melody)
function createStereoDemoBuffer(ctx) {
  const duration = 8.0;
  const sr = ctx.sampleRate;
  const length = Math.floor(duration * sr);
  const buf = ctx.createBuffer(2, length, sr);
  const chL = buf.getChannelData(0);
  const chR = buf.getChannelData(1);

  const chords = [
    [261.63, 329.63, 392.0], // C major
    [220.0, 261.63, 329.63], // A minor
    [174.61, 220.0, 261.63], // F major
    [196.0, 246.94, 293.66]  // G major
  ];
  const melody = [523.25, 659.25, 587.33, 523.25, 440.0, 523.25, 392.0, 440.0, 349.23, 440.0, 523.25, 587.33, 493.88, 587.33, 659.25, 783.99];

  for (let i = 0; i < length; i++) {
    const t = i / sr;
    const bar = Math.floor(t / 2) % chords.length;
    const beatT = t % 0.5;
    const stepIdx = Math.floor(t / 0.5) % melody.length;

    // Punchy kick drum transient on every 0.5s beat
    const kickEnv = Math.exp(-16 * beatT);
    const kickFreq = 52 + 120 * Math.exp(-32 * beatT);
    const kick = kickEnv * Math.sin(2 * Math.PI * kickFreq * beatT) * 0.42;

    // Warm pad chord
    let pad = 0;
    for (const f of chords[bar]) {
      pad += Math.sin(2 * Math.PI * f * t) * 0.11;
    }
    const barEnv = Math.min(1, (t % 2) * 5) * Math.exp(-0.55 * (t % 2));
    pad *= barEnv;

    // Stereo panned pluck melody (slightly different L/R harmonics & pan)
    const mFreq = melody[stepIdx];
    const mEnv = Math.exp(-5.5 * beatT) * (1 - Math.exp(-80 * beatT));
    const pluck = mEnv * (Math.sin(2 * Math.PI * mFreq * t) * 0.28 + Math.sin(4 * Math.PI * mFreq * t) * 0.1);
    const pan = 0.5 + 0.35 * Math.sin(t * 1.4);

    // Subtle hi-hat transient on off-beats
    const hatT = (t + 0.25) % 0.5;
    const hat = Math.exp(-55 * hatT) * (Math.random() * 2 - 1) * 0.08;

    // Overall dynamics swell so waveform peaks clearly vary across time
    const macroDyn = 0.65 + 0.35 * Math.sin((t / duration) * Math.PI);

    chL[i] = Math.max(-0.98, Math.min(0.98, (kick + pad + pluck * (1 - pan * 0.6) + hat * 0.8) * macroDyn));
    chR[i] = Math.max(-0.98, Math.min(0.98, (kick + pad * 0.95 + pluck * (0.4 + pan * 0.6) + hat * 1.1) * macroDyn));
  }
  return buf;
}

const EQ_PRESETS = {
  flat: { b60: 0, b250: 0, b1k: 0, b4k: 0, b12k: 0 },
  bass: { b60: 8, b250: 4, b1k: 0, b4k: 1, b12k: 2 },
  vocal: { b60: -3, b250: -1, b1k: 5, b4k: 6, b12k: 3 },
  club: { b60: 7, b250: 2, b1k: -2, b4k: 4, b12k: 6 },
  radio: { b60: -12, b250: 2, b1k: 6, b4k: 2, b12k: -10 }
};

export function AudioStudio({ tool, onNotify }) {
  const waveCanvasRef = useRef(null);
  const meterCanvasRef = useRef(null);
  const audioCtxRef = useRef(null);
  const sourceNodeRef = useRef(null);
  const analyserLRef = useRef(null);
  const analyserRRef = useRef(null);
  const playStartCtxTimeRef = useRef(0);
  const playStartOffsetRef = useRef(0);
  const rafRef = useRef(null);

  const [audioBuffer, setAudioBuffer] = useState(null);
  const [fileName, setFileName] = useState('dnu-stereo-master-demo.wav');
  const [isPlaying, setIsPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);

  // Waveform Viewport & Inspection
  const [zoom, setZoom] = useState(1);
  const [scrollOffset, setScrollOffset] = useState(0); // 0..1 normalized start
  const [viewMode, setViewMode] = useState('stereo'); // 'stereo' | 'mono'
  const [hoverInfo, setHoverInfo] = useState(null);
  const [draggingHandle, setDraggingHandle] = useState(null); // 'start' | 'end' | null

  // DSP Controls
  const [trimStart, setTrimStart] = useState(0.5);
  const [trimEnd, setTrimEnd] = useState(7.5);
  const [fadeIn, setFadeIn] = useState(0.2);
  const [fadeOut, setFadeOut] = useState(0.3);
  const [volumePct, setVolumePct] = useState(tool?.mode === 'volume' ? 140 : 100);
  const [speedRate, setSpeedRate] = useState(tool?.mode === 'speed' ? 1.25 : 1.0);
  const [pitchSemi, setPitchSemi] = useState(tool?.mode === 'pitch' ? 2 : 0);
  const [isReversed, setIsReversed] = useState(tool?.mode === 'reverse');

  const [eqBands, setEqBands] = useState(EQ_PRESETS.flat);
  const [activePreset, setActivePreset] = useState('flat');

  // Static Telemetry computed from AudioBuffer + Gain
  const [telemetry, setTelemetry] = useState({
    peakDb: -1.2,
    rmsDb: -11.4,
    clippedCount: 0,
    sampleRate: 48000,
    channels: 2
  });

  // Live VU meter readout
  const [liveMeter, setLiveMeter] = useState({ dbL: -96, dbR: -96 });

  useEffect(() => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    audioCtxRef.current = ctx;
    const demoBuf = createStereoDemoBuffer(ctx);
    setAudioBuffer(demoBuf);
    setTrimStart(0.4);
    setTrimEnd(Number((demoBuf.duration - 0.4).toFixed(2)));
    setPlayhead(0.4);
    return () => {
      cancelAnimationFrame(rafRef.current);
      try {
        ctx.close();
      } catch {}
    };
  }, []);

  // Recompute exact amplitude telemetry (True Peak dBFS, RMS dBFS, Clipped samples)
  useEffect(() => {
    if (!audioBuffer) return;
    const sr = audioBuffer.sampleRate;
    const startIdx = Math.max(0, Math.floor(trimStart * sr));
    const endIdx = Math.min(audioBuffer.length, Math.floor(trimEnd * sr));
    const gain = volumePct / 100;

    let maxPeak = 0;
    let sumSq = 0;
    let count = 0;
    let clipped = 0;

    for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
      const data = audioBuffer.getChannelData(c);
      for (let i = startIdx; i < endIdx; i += 2) {
        const v = Math.abs(data[i] * gain);
        if (v > maxPeak) maxPeak = v;
        if (v >= 1.0) clipped++;
        sumSq += v * v;
        count++;
      }
    }

    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    setTelemetry({
      peakDb: Number(linearToDb(maxPeak).toFixed(1)),
      rmsDb: Number(linearToDb(rms).toFixed(1)),
      clippedCount: clipped,
      sampleRate: sr,
      channels: audioBuffer.numberOfChannels
    });
  }, [audioBuffer, trimStart, trimEnd, volumePct]);

  // Compute visible time window given zoom & scrollOffset
  const getVisibleWindow = useCallback(() => {
    const dur = audioBuffer ? audioBuffer.duration : 8;
    const visibleDur = dur / zoom;
    const maxStart = Math.max(0, dur - visibleDur);
    const winStart = scrollOffset * maxStart;
    return { dur, visibleDur, winStart, winEnd: winStart + visibleDur };
  }, [audioBuffer, zoom, scrollOffset]);

  // High-Precision HiDPI Waveform Drawing (Peak + RMS + dB Grid + Time Ruler + Fade Curves + Playhead)
  const drawWaveform = useCallback(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas || !audioBuffer) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(320, Math.floor(rect.width || 900));
    const cssH = Math.floor(rect.height || 260);
    if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
      canvas.width = cssW * dpr;
      canvas.height = cssH * dpr;
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const rulerH = 26;
    const dbAxisW = 48;
    const plotX = dbAxisW;
    const plotY = rulerH;
    const plotW = cssW - dbAxisW;
    const plotH = cssH - rulerH;

    // 1. Studio dark DAW backdrop
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, cssW, cssH);

    // Top Time Ruler background
    ctx.fillStyle = '#131b2c';
    ctx.fillRect(0, 0, cssW, rulerH);
    ctx.strokeStyle = '#24314a';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, rulerH);
    ctx.lineTo(cssW, rulerH);
    ctx.stroke();

    // Left dB Axis background
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, rulerH, dbAxisW, plotH);
    ctx.beginPath();
    ctx.moveTo(dbAxisW, rulerH);
    ctx.lineTo(dbAxisW, cssH);
    ctx.stroke();

    const { dur, visibleDur, winStart, winEnd } = getVisibleWindow();
    const timeToX = (t) => plotX + ((t - winStart) / visibleDur) * plotW;

    // 2. Time Ruler Ticks
    const approxTicks = Math.max(4, Math.floor(plotW / 95));
    const rawStep = visibleDur / approxTicks;
    const niceSteps = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60];
    const step = niceSteps.find((s) => s >= rawStep) || 60;
    const firstTick = Math.ceil(winStart / step) * step;

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';

    for (let t = firstTick; t <= winEnd; t += step) {
      const x = timeToX(t);
      if (x < plotX || x > cssW) continue;
      // Vertical minor gridline
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.beginPath();
      ctx.moveTo(x, plotY);
      ctx.lineTo(x, cssH);
      ctx.stroke();

      // Ruler tick
      ctx.strokeStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(x, rulerH - 6);
      ctx.lineTo(x, rulerH);
      ctx.stroke();

      ctx.fillText(formatTimePrecise(t), x + 4, 16);
    }

    // 3. Draw channels (Stereo Split L/R or Mono Combined)
    const numCh = viewMode === 'stereo' && audioBuffer.numberOfChannels >= 2 ? 2 : 1;
    const laneH = plotH / numCh;
    const gain = volumePct / 100;
    const sr = audioBuffer.sampleRate;

    const dbMarks = [
      { db: 0, lin: 1.0, label: '0 dB' },
      { db: -6, lin: 0.501, label: '-6 dB' },
      { db: -12, lin: 0.251, label: '-12' },
      { db: -24, lin: 0.063, label: '-24' }
    ];

    for (let ch = 0; ch < numCh; ch++) {
      const laneTop = plotY + ch * laneH;
      const midY = laneTop + laneH / 2;
      const halfH = laneH * 0.44;

      // Lane separator
      if (ch > 0) {
        ctx.strokeStyle = '#26344f';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, laneTop);
        ctx.lineTo(cssW, laneTop);
        ctx.stroke();
      }

      // Channel Tag (L / R / MONO)
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(numCh === 2 ? (ch === 0 ? 'CH L' : 'CH R') : 'MONO', 6, laneTop + 14);

      // dB Gridlines & Labels on left axis
      ctx.font = '500 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      dbMarks.forEach((m) => {
        const dy = m.lin * halfH;
        const yPos = midY - dy;
        const yNeg = midY + dy;

        ctx.strokeStyle = m.db === 0 ? 'rgba(244, 63, 94, 0.28)' : 'rgba(148, 163, 184, 0.11)';
        ctx.setLineDash(m.db === 0 ? [] : [3, 3]);
        ctx.beginPath();
        ctx.moveTo(plotX, yPos);
        ctx.lineTo(cssW, yPos);
        ctx.moveTo(plotX, yNeg);
        ctx.lineTo(cssW, yNeg);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = m.db === 0 ? '#fb7185' : '#64748b';
        ctx.fillText(m.label, dbAxisW - 5, yPos + 3);
      });

      // Center -∞ dB Zero Crossing Axis
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.beginPath();
      ctx.moveTo(plotX, midY);
      ctx.lineTo(cssW, midY);
      ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.fillText('-∞', dbAxisW - 5, midY + 3);

      // Exact Peak + RMS Sample Extraction per pixel column
      const raw = audioBuffer.getChannelData(ch);
      const totalSamples = raw.length;
      const samplesPerPx = (visibleDur * sr) / plotW;

      for (let px = 0; px < plotW; px++) {
        const pxTime = winStart + (px / plotW) * visibleDur;
        const inSelection = pxTime >= trimStart && pxTime <= trimEnd;

        // Calculate Fade multiplier inside selection
        let fadeMult = 1;
        if (inSelection) {
          if (fadeIn > 0 && pxTime - trimStart < fadeIn) {
            fadeMult *= Math.max(0, (pxTime - trimStart) / fadeIn);
          }
          if (fadeOut > 0 && trimEnd - pxTime < fadeOut) {
            fadeMult *= Math.max(0, (trimEnd - pxTime) / fadeOut);
          }
        }

        const logicalSampleStart = Math.floor(pxTime * sr);
        const stepCount = Math.max(1, Math.floor(samplesPerPx));
        // Sub-sample stride for very long files while preserving peaks
        const stride = stepCount > 400 ? Math.floor(stepCount / 200) : 1;

        let minVal = 0;
        let maxVal = 0;
        let sumSq = 0;
        let n = 0;

        for (let j = 0; j < stepCount; j += stride) {
          let sIdx = logicalSampleStart + j;
          if (isReversed) {
            sIdx = totalSamples - 1 - sIdx;
          }
          if (sIdx < 0 || sIdx >= totalSamples) continue;
          const v = raw[sIdx] * gain * (inSelection ? fadeMult : 1);
          if (v < minVal) minVal = v;
          if (v > maxVal) maxVal = v;
          sumSq += v * v;
          n++;
        }

        const rms = n > 0 ? Math.sqrt(sumSq / n) : 0;
        const isClipping = maxVal >= 1.0 || minVal <= -1.0;

        const clampedMax = Math.min(1.0, maxVal);
        const clampedMin = Math.max(-1.0, minVal);
        const clampedRms = Math.min(1.0, rms);

        const x = plotX + px;
        const yTop = midY - clampedMax * halfH;
        const yBot = midY - clampedMin * halfH;
        const peakBarH = Math.max(1, yBot - yTop);

        // Peak Envelope Bar
        if (isClipping && inSelection) {
          ctx.fillStyle = '#f43f5e';
        } else if (inSelection) {
          ctx.fillStyle = ch === 0 ? 'rgba(56, 189, 248, 0.72)' : 'rgba(45, 212, 191, 0.72)';
        } else {
          ctx.fillStyle = 'rgba(71, 85, 105, 0.45)';
        }
        ctx.fillRect(x, yTop, 1, peakBarH);

        // Inner RMS Energy Core Bar (higher visual contrast, shows perceived loudness)
        const rmsH = Math.max(1, clampedRms * halfH * 2);
        ctx.fillStyle = inSelection
          ? (ch === 0 ? '#0284c7' : '#0d9488')
          : 'rgba(51, 65, 85, 0.5)';
        ctx.fillRect(x, midY - rmsH / 2, 1, rmsH);
      }
    }

    // 4. Trim Selection Shading & Fade Curves Overlay
    const selStartX = Math.max(plotX, Math.min(cssW, timeToX(trimStart)));
    const selEndX = Math.max(plotX, Math.min(cssW, timeToX(trimEnd)));

    // Dim outside regions
    ctx.fillStyle = 'rgba(2, 6, 23, 0.48)';
    if (selStartX > plotX) {
      ctx.fillRect(plotX, plotY, selStartX - plotX, plotH);
    }
    if (selEndX < cssW) {
      ctx.fillRect(selEndX, plotY, cssW - selEndX, plotH);
    }

    // Fade-In & Fade-Out visual ramps on top of selection
    if (fadeIn > 0) {
      const fiEndX = Math.min(selEndX, timeToX(trimStart + fadeIn));
      if (fiEndX > selStartX) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(selStartX, cssH - 4);
        ctx.lineTo(fiEndX, plotY + 6);
        ctx.stroke();
      }
    }
    if (fadeOut > 0) {
      const foStartX = Math.max(selStartX, timeToX(trimEnd - fadeOut));
      if (selEndX > foStartX) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(foStartX, plotY + 6);
        ctx.lineTo(selEndX, cssH - 4);
        ctx.stroke();
      }
    }

    // Trim Start & End Draggable Markers
    [
      { x: selStartX, tag: 'IN' },
      { x: selEndX, tag: 'OUT' }
    ].forEach(({ x, tag }) => {
      if (x < plotX - 2 || x > cssW + 2) return;
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, plotY);
      ctx.lineTo(x, cssH);
      ctx.stroke();

      // Handle flag in ruler
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(tag === 'IN' ? x : x - 26, 4, 26, 18);
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(tag, tag === 'IN' ? x + 13 : x - 13, 16);
    });

    // 5. Live Playhead Needle
    const phX = timeToX(playhead);
    if (phX >= plotX && phX <= cssW) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(phX, 0);
      ctx.lineTo(phX, cssH);
      ctx.stroke();

      // Playhead triangle
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(phX - 6, 0);
      ctx.lineTo(phX + 6, 0);
      ctx.lineTo(phX, 10);
      ctx.closePath();
      ctx.fill();
    }
  }, [audioBuffer, getVisibleWindow, viewMode, volumePct, trimStart, trimEnd, fadeIn, fadeOut, isReversed, playhead]);

  useEffect(() => {
    drawWaveform();
  }, [drawWaveform]);

  useEffect(() => {
    const onResize = () => drawWaveform();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [drawWaveform]);

  // Draw Live Stereo VU + Spectrum Meter Canvas
  const drawLiveMeters = useCallback((dbL, dbR, freqData) => {
    const canvas = meterCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, w, h);

    // Left side: Stereo L/R dBFS Peak Bars
    const norm = (db) => Math.max(0, Math.min(1, (db + 60) / 60));
    const drawBar = (x, label, db) => {
      const pct = norm(db);
      const barH = h - 28;
      const fillH = pct * barH;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x, 10, 14, barH);

      const grad = ctx.createLinearGradient(0, 10 + barH, 0, 10);
      grad.addColorStop(0, '#10b981');
      grad.addColorStop(0.7, '#34d399');
      grad.addColorStop(0.85, '#f59e0b');
      grad.addColorStop(1, '#f43f5e');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 10 + (barH - fillH), 14, fillH);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(label, x + 7, h - 5);
    };

    drawBar(10, 'L', dbL);
    drawBar(30, 'R', dbR);

    // Right side: Live 24-Band FFT Spectrum
    const specX = 56;
    const specW = w - specX - 10;
    const bars = 24;
    const bw = specW / bars;
    for (let i = 0; i < bars; i++) {
      const val = freqData ? freqData[i * 2] / 255 : 0.04;
      const bh = Math.max(2, val * (h - 24));
      ctx.fillStyle = val > 0.8 ? '#f43f5e' : val > 0.55 ? '#38bdf8' : '#0ea5e9';
      ctx.fillRect(specX + i * bw + 1, h - 14 - bh, Math.max(2, bw - 3), bh);
    }
  }, []);

  useEffect(() => {
    drawLiveMeters(-96, -96, null);
  }, [drawLiveMeters]);

  // Interactive Canvas Mouse Handlers (Scrubbing, Handle Dragging, Exact dBFS Hover Inspector)
  const getCanvasTimeFromEvent = (e) => {
    const canvas = waveCanvasRef.current;
    if (!canvas || !audioBuffer) return 0;
    const rect = canvas.getBoundingClientRect();
    const dbAxisW = 48;
    const plotW = Math.max(1, rect.width - dbAxisW);
    const relX = Math.max(0, Math.min(plotW, e.clientX - rect.left - dbAxisW));
    const { visibleDur, winStart, dur } = getVisibleWindow();
    return Math.max(0, Math.min(dur, winStart + (relX / plotW) * visibleDur));
  };

  const handleCanvasMouseDown = (e) => {
    if (!audioBuffer) return;
    const t = getCanvasTimeFromEvent(e);
    const { visibleDur } = getVisibleWindow();
    const threshold = visibleDur * 0.025;

    if (Math.abs(t - trimStart) < threshold) {
      setDraggingHandle('start');
    } else if (Math.abs(t - trimEnd) < threshold) {
      setDraggingHandle('end');
    } else {
      setPlayhead(Number(t.toFixed(2)));
    }
  };

  const handleCanvasMouseMove = (e) => {
    if (!audioBuffer) return;
    const t = getCanvasTimeFromEvent(e);

    // Inspect exact amplitude at cursor time
    const sIdx = Math.min(audioBuffer.length - 1, Math.max(0, Math.floor(t * audioBuffer.sampleRate)));
    const rawSample = Math.abs(audioBuffer.getChannelData(0)[sIdx] * (volumePct / 100));
    setHoverInfo({
      time: formatTimePrecise(t),
      db: linearToDb(rawSample).toFixed(1)
    });

    if (draggingHandle === 'start') {
      const clamped = Math.max(0, Math.min(trimEnd - 0.1, t));
      setTrimStart(Number(clamped.toFixed(2)));
    } else if (draggingHandle === 'end') {
      const clamped = Math.min(audioBuffer.duration, Math.max(trimStart + 0.1, t));
      setTrimEnd(Number(clamped.toFixed(2)));
    }
  };

  const handleCanvasMouseUp = () => {
    setDraggingHandle(null);
  };

  const handleUploadAudio = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const ctx = audioCtxRef.current || new (window.AudioContext || window.webkitAudioContext)();
    audioCtxRef.current = ctx;

    try {
      const decodedBuffers = [];
      for (const f of files) {
        const arr = await f.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        decodedBuffers.push(decoded);
      }

      let finalBuf = decodedBuffers[0];
      if (decodedBuffers.length > 1) {
        const totalLength = decodedBuffers.reduce((acc, b) => acc + b.length, 0);
        const sr = decodedBuffers[0].sampleRate;
        const chCount = Math.max(...decodedBuffers.map((b) => b.numberOfChannels));
        finalBuf = ctx.createBuffer(Math.min(2, chCount), totalLength, sr);
        for (let c = 0; c < finalBuf.numberOfChannels; c++) {
          const out = finalBuf.getChannelData(c);
          let offset = 0;
          for (const b of decodedBuffers) {
            const srcCh = b.getChannelData(Math.min(c, b.numberOfChannels - 1));
            out.set(srcCh, offset);
            offset += b.length;
          }
        }
        onNotify?.(`Đã ghép ${decodedBuffers.length} file âm thanh Stereo thành công!`);
      } else {
        onNotify?.(`Đã phân tích biên độ file "${files[0].name}"!`);
      }

      setAudioBuffer(finalBuf);
      setFileName(files.map((f) => f.name).join(' + '));
      setTrimStart(0);
      setTrimEnd(Number(finalBuf.duration.toFixed(2)));
      setPlayhead(0);
      setZoom(1);
      setScrollOffset(0);
    } catch {
      onNotify?.('Không thể giải mã định dạng file này. Hãy thử MP3, WAV, FLAC hoặc OGG.');
    }
  };

  // Auto-Normalize Gain to -0.5 dBFS
  const handleNormalize = () => {
    if (!audioBuffer) return;
    const sr = audioBuffer.sampleRate;
    const startIdx = Math.max(0, Math.floor(trimStart * sr));
    const endIdx = Math.min(audioBuffer.length, Math.floor(trimEnd * sr));
    let maxAbs = 0;
    for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
      const d = audioBuffer.getChannelData(c);
      for (let i = startIdx; i < endIdx; i++) {
        const a = Math.abs(d[i]);
        if (a > maxAbs) maxAbs = a;
      }
    }
    if (maxAbs > 0.001) {
      const targetLinear = Math.pow(10, -0.5 / 20); // -0.5 dBFS
      const pct = Math.min(300, Math.max(10, Math.round((targetLinear / maxAbs) * 100)));
      setVolumePct(pct);
      onNotify?.(`Đã tự động chuẩn hóa đỉnh biên độ về -0.5 dBFS (${pct}%)!`);
    }
  };

  const buildProcessedBuffer = () => {
    const ctx = audioCtxRef.current;
    if (!ctx || !audioBuffer) return null;

    const sr = audioBuffer.sampleRate;
    const startSample = Math.max(0, Math.floor(trimStart * sr));
    const endSample = Math.min(audioBuffer.length, Math.floor(trimEnd * sr));
    const frameCount = Math.max(1, endSample - startSample);
    const fadeInSamples = Math.floor(fadeIn * sr);
    const fadeOutSamples = Math.floor(fadeOut * sr);

    const outBuf = ctx.createBuffer(audioBuffer.numberOfChannels, frameCount, sr);
    const gain = volumePct / 100;

    for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
      const src = audioBuffer.getChannelData(c);
      const dst = outBuf.getChannelData(c);
      for (let i = 0; i < frameCount; i++) {
        const srcIndex = isReversed ? endSample - 1 - i : startSample + i;
        let fade = 1;
        if (fadeInSamples > 0 && i < fadeInSamples) fade *= i / fadeInSamples;
        if (fadeOutSamples > 0 && frameCount - 1 - i < fadeOutSamples) {
          fade *= (frameCount - 1 - i) / fadeOutSamples;
        }
        dst[i] = Math.max(-1, Math.min(1, src[srcIndex] * gain * fade));
      }
    }
    return outBuf;
  };

  const handlePlayStop = () => {
    const ctx = audioCtxRef.current;
    if (!ctx || !audioBuffer) return;

    if (isPlaying) {
      try {
        sourceNodeRef.current?.stop();
      } catch {}
      cancelAnimationFrame(rafRef.current);
      setIsPlaying(false);
      setLiveMeter({ dbL: -96, dbR: -96 });
      drawLiveMeters(-96, -96, null);
      return;
    }

    if (ctx.state === 'suspended') ctx.resume();

    const procBuf = buildProcessedBuffer();
    if (!procBuf) return;

    const src = ctx.createBufferSource();
    src.buffer = procBuf;
    const effectiveRate = speedRate * Math.pow(2, pitchSemi / 12);
    src.playbackRate.value = effectiveRate;

    // 5-band Equalizer chain
    const freqs = [
      { freq: 60, gain: eqBands.b60 },
      { freq: 250, gain: eqBands.b250 },
      { freq: 1000, gain: eqBands.b1k },
      { freq: 4000, gain: eqBands.b4k },
      { freq: 12000, gain: eqBands.b12k }
    ];

    let lastNode = src;
    freqs.forEach(({ freq, gain }) => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'peaking';
      filter.frequency.value = freq;
      filter.Q.value = 1.0;
      filter.gain.value = gain;
      lastNode.connect(filter);
      lastNode = filter;
    });

    // Stereo Splitter -> Analyser L & Analyser R for exact live dBFS Metering
    const splitter = ctx.createChannelSplitter(2);
    const analyserL = ctx.createAnalyser();
    const analyserR = ctx.createAnalyser();
    analyserL.fftSize = 256;
    analyserR.fftSize = 256;
    analyserLRef.current = analyserL;
    analyserRRef.current = analyserR;

    lastNode.connect(splitter);
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, procBuf.numberOfChannels > 1 ? 1 : 0);
    lastNode.connect(ctx.destination);

    playStartCtxTimeRef.current = ctx.currentTime;
    playStartOffsetRef.current = trimStart;

    const timeDataL = new Float32Array(analyserL.fftSize);
    const timeDataR = new Float32Array(analyserR.fftSize);
    const freqData = new Uint8Array(analyserL.frequencyBinCount);

    const tick = () => {
      const elapsed = (ctx.currentTime - playStartCtxTimeRef.current) * effectiveRate;
      const curT = Math.min(trimEnd, playStartOffsetRef.current + elapsed);
      setPlayhead(curT);

      analyserL.getFloatTimeDomainData(timeDataL);
      analyserR.getFloatTimeDomainData(timeDataR);
      analyserL.getByteFrequencyData(freqData);

      let pkL = 0;
      let pkR = 0;
      for (let i = 0; i < timeDataL.length; i++) {
        const aL = Math.abs(timeDataL[i]);
        const aR = Math.abs(timeDataR[i]);
        if (aL > pkL) pkL = aL;
        if (aR > pkR) pkR = aR;
      }

      const dbL = linearToDb(pkL);
      const dbR = linearToDb(pkR);
      setLiveMeter({ dbL: Number(dbL.toFixed(1)), dbR: Number(dbR.toFixed(1)) });
      drawLiveMeters(dbL, dbR, freqData);

      rafRef.current = requestAnimationFrame(tick);
    };

    src.onended = () => {
      cancelAnimationFrame(rafRef.current);
      setIsPlaying(false);
      setLiveMeter({ dbL: -96, dbR: -96 });
      drawLiveMeters(-96, -96, null);
    };

    sourceNodeRef.current = src;
    src.start(0);
    setIsPlaying(true);
    rafRef.current = requestAnimationFrame(tick);
  };

  const handleExportWav = () => {
    const procBuf = buildProcessedBuffer();
    if (!procBuf) return;
    const wavBlob = audioBufferToWav(procBuf);
    const url = URL.createObjectURL(wavBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dnu-mastered-${Date.now()}.wav`;
    a.click();
    onNotify?.('Đã xuất file âm thanh WAV PCM 16-bit (bao gồm Trim, Gain & Fade)!');
  };

  const maxDur = audioBuffer ? Number(audioBuffer.duration.toFixed(2)) : 8;
  const gainDb = linearToDb(volumePct / 100);

  return (
    <div className="daw-shell">
      {/* Top Telemetry & File Bar */}
      <div className="daw-topbar">
        <div className="daw-file-badge">
          <Activity size={16} className="text-sky" />
          <strong>{fileName}</strong>
          <span className="daw-meta-chip">{(telemetry.sampleRate / 1000).toFixed(1)} kHz</span>
          <span className="daw-meta-chip">{telemetry.channels === 2 ? 'Stereo L/R' : 'Mono'}</span>
          <span className="daw-meta-chip">
            Đoạn chọn: {formatTimePrecise(trimEnd - trimStart)}
          </span>
        </div>

        <div className="daw-topbar-actions">
          <div className="daw-toggle-group">
            <button
              type="button"
              className={`daw-mini-btn ${viewMode === 'stereo' ? 'active' : ''}`}
              onClick={() => setViewMode('stereo')}
            >
              Stereo L/R
            </button>
            <button
              type="button"
              className={`daw-mini-btn ${viewMode === 'mono' ? 'active' : ''}`}
              onClick={() => setViewMode('mono')}
            >
              Mono
            </button>
          </div>

          <div className="daw-toggle-group">
            <button
              type="button"
              className="daw-mini-btn"
              title="Thu nhỏ sóng âm"
              onClick={() => setZoom((z) => Math.max(1, z / 2))}
            >
              <ZoomOut size={14} />
            </button>
            <span className="daw-zoom-readout">{zoom}x</span>
            <button
              type="button"
              className="daw-mini-btn"
              title="Phóng to chi tiết sóng âm (tối đa 16x)"
              onClick={() => setZoom((z) => Math.min(16, z * 2))}
            >
              <ZoomIn size={14} />
            </button>
          </div>

          <label className="btn-primary btn-sm cursor-pointer">
            <Upload size={14} />
            <span>Nạp File Nhạc / Ghép File</span>
            <input type="file" accept="audio/*" multiple hidden onChange={handleUploadAudio} />
          </label>
        </div>
      </div>

      {/* Waveform Stage + Live VU / Spectrum Side Dock */}
      <div className="daw-stage-grid">
        <div className="daw-waveform-pane">
          <div className="daw-telemetry-strip">
            <div className="daw-stat">
              <span>PEAK dBFS</span>
              <strong className={telemetry.peakDb >= -0.1 ? 'text-clip' : 'text-ok'}>
                {telemetry.peakDb > -90 ? `${telemetry.peakDb} dB` : '-∞ dB'}
              </strong>
            </div>
            <div className="daw-stat">
              <span>RMS (ĐỘ LỚN)</span>
              <strong>{telemetry.rmsDb > -90 ? `${telemetry.rmsDb} dB` : '-∞ dB'}</strong>
            </div>
            <div className="daw-stat">
              <span>CON TRỎ (HOVER)</span>
              <strong>
                {hoverInfo ? `${hoverInfo.time} • ${hoverInfo.db} dBFS` : 'Di chuột lên sóng âm'}
              </strong>
            </div>
            {telemetry.clippedCount > 0 && (
              <div className="daw-clip-warn">
                <AlertTriangle size={13} />
                <span>Vỡ tiếng (Clip): {telemetry.clippedCount} mẫu &gt; 0 dBFS</span>
              </div>
            )}
          </div>

          {/* Interactive HiDPI Precision Waveform Canvas */}
          <div className="daw-canvas-frame">
            <canvas
              ref={waveCanvasRef}
              className="daw-wave-canvas"
              onMouseDown={handleCanvasMouseDown}
              onMouseMove={handleCanvasMouseMove}
              onMouseUp={handleCanvasMouseUp}
              onMouseLeave={() => {
                setDraggingHandle(null);
                setHoverInfo(null);
              }}
            />
          </div>

          {/* Horizontal Pan Bar when Zoomed */}
          {zoom > 1 && (
            <div className="daw-pan-bar">
              <span>Cuộn vùng phóng đại ({zoom}x):</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={scrollOffset}
                onChange={(e) => setScrollOffset(Number(e.target.value))}
              />
            </div>
          )}

          {/* Transport Bar */}
          <div className="daw-transport-bar">
            <div className="btn-group-row">
              <button type="button" className="btn-primary btn-sm" onClick={handlePlayStop}>
                {isPlaying ? <Square size={15} /> : <Play size={15} />}
                <span>{isPlaying ? 'Dừng Phát' : 'Phát Đoạn Chọn'}</span>
              </button>
              <button
                type="button"
                className={`daw-mini-btn ${isReversed ? 'active' : ''}`}
                onClick={() => setIsReversed(!isReversed)}
              >
                <Rewind size={14} />
                <span>Đảo Ngược</span>
              </button>
              <button type="button" className="daw-mini-btn" onClick={handleNormalize}>
                <Maximize2 size={14} />
                <span>Normalize -0.5 dB</span>
              </button>
            </div>

            <div className="daw-timecode-display">
              {formatTimePrecise(playhead)} <span>/ {formatTimePrecise(maxDur)}</span>
            </div>

            <button type="button" className="btn-primary btn-sm" onClick={handleExportWav}>
              <Download size={15} />
              <span>Xuất WAV 16-bit</span>
            </button>
          </div>
        </div>

        {/* Right Live Stereo VU Peak Meter & FFT Analyzer */}
        <div className="daw-meter-dock">
          <div className="daw-meter-head">
            <span>LIVE VU / FFT</span>
            <span className="mono-text">
              {isPlaying ? `${liveMeter.dbL} / ${liveMeter.dbR} dB` : 'STANDBY'}
            </span>
          </div>
          <canvas ref={meterCanvasRef} width={220} height={220} className="daw-meter-canvas" />
          <div className="daw-meter-legend">
            <span><i className="dot-peak" /> Đỉnh sóng (Peak)</span>
            <span><i className="dot-rms" /> Năng lượng (RMS)</span>
            <span><i className="dot-clip" /> Clip (&gt;0 dB)</span>
          </div>
        </div>
      </div>

      {/* Bottom Pro DSP & Vertical 5-Band Equalizer Rack */}
      <div className="daw-rack-grid">
        {/* Precision Trim, Fade & Pitch/Gain Panel */}
        <div className="daw-rack-panel">
          <div className="daw-rack-title">
            <Scissors size={15} />
            <span>Cắt Đoạn (Trim), Fade In/Out & Khuếch Đại</span>
          </div>

          <div className="form-row-2">
            <div className="daw-ctrl-group">
              <div className="slider-header">
                <label>Điểm IN (Bắt đầu)</label>
                <span className="mono-badge">{trimStart}s</span>
              </div>
              <input
                type="range"
                min="0"
                max={Math.max(0.1, trimEnd - 0.1)}
                step="0.05"
                value={trimStart}
                onChange={(e) => setTrimStart(Number(e.target.value))}
              />
            </div>

            <div className="daw-ctrl-group">
              <div className="slider-header">
                <label>Điểm OUT (Kết thúc)</label>
                <span className="mono-badge">{trimEnd}s</span>
              </div>
              <input
                type="range"
                min={Math.min(maxDur, trimStart + 0.1)}
                max={maxDur}
                step="0.05"
                value={trimEnd}
                onChange={(e) => setTrimEnd(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="form-row-2">
            <div className="daw-ctrl-group">
              <div className="slider-header">
                <label>Fade In (Nhỏ → Lớn)</label>
                <span className="mono-badge">{fadeIn}s</span>
              </div>
              <input
                type="range"
                min="0"
                max="3"
                step="0.1"
                value={fadeIn}
                onChange={(e) => setFadeIn(Number(e.target.value))}
              />
            </div>

            <div className="daw-ctrl-group">
              <div className="slider-header">
                <label>Fade Out (Lớn → Nhỏ)</label>
                <span className="mono-badge">{fadeOut}s</span>
              </div>
              <input
                type="range"
                min="0"
                max="3"
                step="0.1"
                value={fadeOut}
                onChange={(e) => setFadeOut(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="daw-ctrl-group">
            <div className="slider-header">
              <label><Volume2 size={13} /> Gain (Âm lượng)</label>
              <span className="mono-badge">
                {volumePct}% ({gainDb >= 0 ? `+${gainDb.toFixed(1)}` : gainDb.toFixed(1)} dB)
              </span>
            </div>
            <input
              type="range"
              min="10"
              max="300"
              step="5"
              value={volumePct}
              onChange={(e) => setVolumePct(Number(e.target.value))}
            />
          </div>

          <div className="form-row-2">
            <div className="daw-ctrl-group">
              <div className="slider-header">
                <label><FastForward size={13} /> Tốc độ (Speed)</label>
                <span className="mono-badge">{speedRate}x</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="2.5"
                step="0.05"
                value={speedRate}
                onChange={(e) => setSpeedRate(Number(e.target.value))}
              />
            </div>

            <div className="daw-ctrl-group">
              <div className="slider-header">
                <label><Sliders size={13} /> Cao độ (Pitch)</label>
                <span className="mono-badge">
                  {pitchSemi > 0 ? `+${pitchSemi}` : pitchSemi} ST
                </span>
              </div>
              <input
                type="range"
                min="-12"
                max="12"
                step="1"
                value={pitchSemi}
                onChange={(e) => setPitchSemi(Number(e.target.value))}
              />
            </div>
          </div>
        </div>

        {/* Pro 5-Band Parametric Equalizer Console */}
        <div className="daw-rack-panel">
          <div className="daw-rack-title-flex">
            <div className="daw-rack-title">
              <Layers size={15} />
              <span>Bàn Chỉnh Âm 5-Band Parametric Equalizer</span>
            </div>
            <div className="daw-preset-strip">
              {Object.keys(EQ_PRESETS).map((presetKey) => (
                <button
                  key={presetKey}
                  type="button"
                  className={`daw-mini-btn ${activePreset === presetKey ? 'active' : ''}`}
                  onClick={() => {
                    setActivePreset(presetKey);
                    setEqBands(EQ_PRESETS[presetKey]);
                  }}
                >
                  {presetKey.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="eq-console-grid">
            {[
              { key: 'b60', freq: '60 Hz', name: 'Sub Bass' },
              { key: 'b250', freq: '250 Hz', name: 'Warmth' },
              { key: 'b1k', freq: '1 kHz', name: 'Vocal' },
              { key: 'b4k', freq: '4 kHz', name: 'Clarity' },
              { key: 'b12k', freq: '12 kHz', name: 'Air / Hi' }
            ].map((band) => {
              const val = eqBands[band.key];
              const pct = ((val + 15) / 30) * 100;
              return (
                <div key={band.key} className="eq-channel-strip">
                  <span className="eq-db-val">{val > 0 ? `+${val}` : val}dB</span>
                  <div className="eq-fader-track">
                    <div className="eq-fader-fill" style={{ height: `${pct}%` }} />
                    <input
                      type="range"
                      min="-15"
                      max="15"
                      step="1"
                      value={val}
                      aria-label={band.freq}
                      className="eq-vertical-input"
                      onChange={(e) => {
                        setActivePreset('custom');
                        setEqBands({ ...eqBands, [band.key]: Number(e.target.value) });
                      }}
                    />
                  </div>
                  <strong className="eq-freq-lbl">{band.freq}</strong>
                  <span className="eq-name-lbl">{band.name}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
