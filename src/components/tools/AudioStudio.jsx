import { useState, useRef, useEffect } from 'react';
import {
  Music, Upload, Play, Square, Scissors, Volume2, FastForward,
  Rewind, Sliders, Download, Sparkles, Activity
} from 'lucide-react';

// Convert AudioBuffer to standard 16-bit PCM WAV Blob
function audioBufferToWav(buffer) {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const format = 1; // PCM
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

// Create a pleasant melodic synth AudioBuffer for instant demo without uploading
function createDemoAudioBuffer(ctx) {
  const duration = 6;
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, duration * sr, sr);
  const data = buf.getChannelData(0);
  const notes = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63]; // C4 E4 G4 C5 G4 E4

  for (let i = 0; i < data.length; i++) {
    const t = i / sr;
    const noteIdx = Math.min(notes.length - 1, Math.floor(t));
    const freq = notes[noteIdx];
    const localT = t - Math.floor(t);
    const env = Math.exp(-3.2 * localT) * (1 - Math.exp(-40 * localT));
    data[i] =
      env *
      (0.55 * Math.sin(2 * Math.PI * freq * t) +
        0.25 * Math.sin(2 * Math.PI * freq * 2 * t) +
        0.1 * Math.sin(2 * Math.PI * freq * 0.5 * t));
  }
  return buf;
}

export function AudioStudio({ tool, onNotify }) {
  const waveCanvasRef = useRef(null);
  const audioCtxRef = useRef(null);
  const sourceNodeRef = useRef(null);

  const [audioBuffer, setAudioBuffer] = useState(null);
  const [fileName, setFileName] = useState('dnu-synth-melody-demo.wav');
  const [isPlaying, setIsPlaying] = useState(false);

  // Audio DSP controls
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(6);
  const [volumePct, setVolumePct] = useState(tool?.mode === 'volume' ? 150 : 100);
  const [speedRate, setSpeedRate] = useState(tool?.mode === 'speed' ? 1.25 : 1.0);
  const [pitchSemi, setPitchSemi] = useState(tool?.mode === 'pitch' ? 3 : 0);
  const [isReversed, setIsReversed] = useState(tool?.mode === 'reverse');

  // 5-band Equalizer (dB)
  const [eqBands, setEqBands] = useState({
    b60: 0,
    b250: 0,
    b1k: 0,
    b4k: 0,
    b12k: 0
  });

  // Initialize demo audio buffer on mount
  useEffect(() => {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    audioCtxRef.current = ctx;
    const demoBuf = createDemoAudioBuffer(ctx);
    setAudioBuffer(demoBuf);
    setTrimEnd(Number(demoBuf.duration.toFixed(2)));
    return () => {
      try {
        ctx.close();
      } catch {}
    };
  }, []);

  // Draw waveform whenever buffer, trim, or reverse changes
  useEffect(() => {
    const canvas = waveCanvasRef.current;
    if (!canvas || !audioBuffer) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    // Draw trimmed highlight region
    const startX = (trimStart / audioBuffer.duration) * w;
    const endX = (trimEnd / audioBuffer.duration) * w;
    ctx.fillStyle = 'rgba(14, 165, 233, 0.16)';
    ctx.fillRect(startX, 0, Math.max(2, endX - startX), h);

    // Draw waveform bars
    const raw = audioBuffer.getChannelData(0);
    const step = Math.ceil(raw.length / w);
    const amp = h / 2;

    for (let i = 0; i < w; i++) {
      let min = 1.0;
      let max = -1.0;
      const sampleIdx = isReversed ? raw.length - 1 - i * step : i * step;
      for (let j = 0; j < step; j++) {
        const idx = Math.max(0, Math.min(raw.length - 1, sampleIdx + j));
        const datum = raw[idx] * (volumePct / 100);
        if (datum < min) min = datum;
        if (datum > max) max = datum;
      }

      const inTrim = i >= startX && i <= endX;
      ctx.fillStyle = inTrim ? '#38bdf8' : '#334155';
      const y = (1 + min) * amp;
      const barH = Math.max(2, (max - min) * amp);
      ctx.fillRect(i, y, 1, barH);
    }

    // Draw Trim Handles
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(startX, 0, 3, h);
    ctx.fillRect(Math.max(0, endX - 3), 0, 3, h);
  }, [audioBuffer, trimStart, trimEnd, volumePct, isReversed]);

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

      // If multiple files (Audio Joiner), concatenate them
      let finalBuf = decodedBuffers[0];
      if (decodedBuffers.length > 1) {
        const totalLength = decodedBuffers.reduce((acc, b) => acc + b.length, 0);
        const sr = decodedBuffers[0].sampleRate;
        finalBuf = ctx.createBuffer(1, totalLength, sr);
        const out = finalBuf.getChannelData(0);
        let offset = 0;
        for (const b of decodedBuffers) {
          out.set(b.getChannelData(0), offset);
          offset += b.length;
        }
        onNotify?.(`Đã ghép ${decodedBuffers.length} file âm thanh thành công!`);
      } else {
        onNotify?.(`Đã tải file âm thanh "${files[0].name}"!`);
      }

      setAudioBuffer(finalBuf);
      setFileName(files.map((f) => f.name).join(' + '));
      setTrimStart(0);
      setTrimEnd(Number(finalBuf.duration.toFixed(2)));
    } catch {
      onNotify?.('Không thể giải mã định dạng file này. Hãy thử MP3, WAV hoặc OGG.');
    }
  };

  // Build processed buffer applying trim, volume, reverse
  const buildProcessedBuffer = () => {
    const ctx = audioCtxRef.current;
    if (!ctx || !audioBuffer) return null;

    const sr = audioBuffer.sampleRate;
    const startSample = Math.max(0, Math.floor(trimStart * sr));
    const endSample = Math.min(audioBuffer.length, Math.floor(trimEnd * sr));
    const frameCount = Math.max(1, endSample - startSample);

    const outBuf = ctx.createBuffer(audioBuffer.numberOfChannels, frameCount, sr);
    const gain = volumePct / 100;

    for (let c = 0; c < audioBuffer.numberOfChannels; c++) {
      const src = audioBuffer.getChannelData(c);
      const dst = outBuf.getChannelData(c);
      for (let i = 0; i < frameCount; i++) {
        const srcIndex = isReversed ? endSample - 1 - i : startSample + i;
        dst[i] = Math.max(-1, Math.min(1, src[srcIndex] * gain));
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
      setIsPlaying(false);
      return;
    }

    if (ctx.state === 'suspended') ctx.resume();

    const procBuf = buildProcessedBuffer();
    if (!procBuf) return;

    const src = ctx.createBufferSource();
    src.buffer = procBuf;
    // Combine speed & pitch semitones into playbackRate
    const pitchFactor = Math.pow(2, pitchSemi / 12);
    src.playbackRate.value = speedRate * pitchFactor;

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

    lastNode.connect(ctx.destination);
    src.onended = () => setIsPlaying(false);
    sourceNodeRef.current = src;
    src.start(0);
    setIsPlaying(true);
  };

  const handleExportWav = () => {
    const procBuf = buildProcessedBuffer();
    if (!procBuf) return;
    const wavBlob = audioBufferToWav(procBuf);
    const url = URL.createObjectURL(wavBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dnu-audio-${Date.now()}.wav`;
    a.click();
    onNotify?.('Đã xuất file âm thanh WAV PCM 16-bit thành công!');
  };

  const maxDur = audioBuffer ? Number(audioBuffer.duration.toFixed(2)) : 6;

  return (
    <div className="tool-workspace">
      <div className="studio-panel">
        <div className="panel-header-flex">
          <div>
            <h3>Trình Xử Lý Sóng Âm Web Audio DSP</h3>
            <p>
              Đang nạp: <strong>{fileName}</strong> ({maxDur}s) — Hỗ trợ chọn nhiều file cùng lúc để Ghép Nhạc (Audio Joiner)
            </p>
          </div>
          <label className="btn-secondary btn-sm cursor-pointer">
            <Upload size={15} />
            <span>Tải File Nhạc Lên (MP3/WAV/OGG)</span>
            <input type="file" accept="audio/*" multiple hidden onChange={handleUploadAudio} />
          </label>
        </div>

        {/* Waveform Canvas */}
        <div className="waveform-container">
          <canvas ref={waveCanvasRef} width={860} height={180} className="waveform-canvas" />
        </div>

        {/* Transport & Quick Actions */}
        <div className="video-transport-bar">
          <button type="button" className="btn-primary" onClick={handlePlayStop}>
            {isPlaying ? <Square size={16} /> : <Play size={16} />}
            <span>{isPlaying ? 'Dừng Phát' : 'Nghe Thử Bản Đã Chỉnh'}</span>
          </button>

          <button
            type="button"
            className={`btn-secondary ${isReversed ? 'active-toggle' : ''}`}
            onClick={() => setIsReversed(!isReversed)}
          >
            <Rewind size={16} />
            <span>{isReversed ? 'Đang Đảo Ngược Sóng Âm' : 'Đảo Ngược (Reverse Audio)'}</span>
          </button>

          <div className="transport-right">
            <button type="button" className="btn-primary" onClick={handleExportWav}>
              <Download size={16} />
              <span>Xuất File WAV Chuẩn</span>
            </button>
          </div>
        </div>
      </div>

      {/* DSP Controls Grid */}
      <div className="shortlink-grid mt-panel">
        <div className="studio-panel">
          <div className="panel-header">
            <h3>Cắt Nhạc, Âm Lượng, Tốc Độ & Cao Độ</h3>
            <p>Điều chỉnh chính xác từng thông số âm thanh</p>
          </div>

          <div className="form-row-2">
            <div className="form-group">
              <label>Điểm bắt đầu cắt ({trimStart}s)</label>
              <input
                type="range"
                min="0"
                max={Math.max(0.1, trimEnd - 0.2)}
                step="0.1"
                value={trimStart}
                onChange={(e) => setTrimStart(Number(e.target.value))}
              />
            </div>
            <div className="form-group">
              <label>Điểm kết thúc cắt ({trimEnd}s)</label>
              <input
                type="range"
                min={Math.min(maxDur, trimStart + 0.2)}
                max={maxDur}
                step="0.1"
                value={trimEnd}
                onChange={(e) => setTrimEnd(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="inspector-section">
            <div className="slider-header">
              <label className="inspector-label">
                <Volume2 size={14} /> Khuếch đại âm lượng (Volume)
              </label>
              <span className="mono-badge">{volumePct}%</span>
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

          <div className="inspector-section">
            <div className="slider-header">
              <label className="inspector-label">
                <FastForward size={14} /> Tốc độ phát (Playback Speed)
              </label>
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

          <div className="inspector-section">
            <div className="slider-header">
              <label className="inspector-label">
                <Sliders size={14} /> Dịch chuyển cao độ (Pitch Shift)
              </label>
              <span className="mono-badge">
                {pitchSemi > 0 ? `+${pitchSemi}` : pitchSemi} Semitones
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

        {/* 5-Band Equalizer Panel */}
        <div className="studio-panel">
          <div className="panel-header-flex">
            <div>
              <h3>Bộ Chỉnh Âm 5 Dải Tần (5-Band Equalizer)</h3>
              <p>Tăng Bass, làm sáng giọng hát hoặc lọc âm Treble</p>
            </div>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setEqBands({ b60: 0, b250: 0, b1k: 0, b4k: 0, b12k: 0 })}
            >
              Reset 0dB
            </button>
          </div>

          <div className="eq-sliders-list">
            {[
              { key: 'b60', label: '60 Hz (Sub-Bass)' },
              { key: 'b250', label: '250 Hz (Warmth / Low-Mid)' },
              { key: 'b1k', label: '1 kHz (Vocal Presence)' },
              { key: 'b4k', label: '4 kHz (Clarity / High-Mid)' },
              { key: 'b12k', label: '12 kHz (Air / Treble)' }
            ].map((band) => (
              <div key={band.key} className="inspector-section">
                <div className="slider-header">
                  <label className="inspector-label">{band.label}</label>
                  <span className="mono-badge">
                    {eqBands[band.key] > 0 ? `+${eqBands[band.key]}` : eqBands[band.key]} dB
                  </span>
                </div>
                <input
                  type="range"
                  min="-15"
                  max="15"
                  step="1"
                  value={eqBands[band.key]}
                  onChange={(e) =>
                    setEqBands({ ...eqBands, [band.key]: Number(e.target.value) })
                  }
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
