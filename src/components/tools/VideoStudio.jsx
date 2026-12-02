import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Film, Upload, Play, Pause, SkipBack, SkipForward, RotateCw,
  FlipHorizontal, FlipVertical, Type, Camera, Download, Volume2,
  Scissors, MousePointer2, Trash2, Eye, EyeOff, VolumeX, Sliders,
  Sparkles, Grid, Plus, RefreshCw, Layers, FolderOpen
} from 'lucide-react';

function formatSMPTE(sec, fps = 30) {
  const s = Math.max(0, sec);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const frames = Math.floor((s - Math.floor(s)) * fps);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

const COLOR_PRESETS = {
  standard: { label: 'Standard', brightness: 100, contrast: 100, saturate: 100, hue: 0, vignette: 0 },
  cinematic: { label: 'Teal & Orange', brightness: 98, contrast: 122, saturate: 118, hue: -8, vignette: 35 },
  noir: { label: 'Noir B&W', brightness: 104, contrast: 140, saturate: 0, hue: 0, vignette: 45 },
  vintage: { label: 'Warm Film', brightness: 105, contrast: 95, saturate: 85, hue: 14, vignette: 28 },
  vivid: { label: 'Vivid HDR', brightness: 104, contrast: 118, saturate: 145, hue: 0, vignette: 10 }
};

export function VideoStudio({ tool, onNotify }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const timelineRef = useRef(null);
  const animRef = useRef(null);
  const lastFrameTsRef = useRef(performance.now());

  // Media Source
  const [videoSrc, setVideoSrc] = useState('');
  const [videoName, setVideoName] = useState('Sequence_01_Main.mp4');
  const [isDemoMode, setIsDemoMode] = useState(true);

  // Premiere Workspace Tabs & Tools
  const [leftTab, setLeftTab] = useState(
    tool?.mode === 'text' ? 'graphics' : 'effects'
  ); // 'effects' | 'color' | 'graphics' | 'bin'
  const [activeTool, setActiveTool] = useState(tool?.mode === 'trim' ? 'razor' : 'select'); // 'select' (V) | 'razor' (C)
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [showSafeMargins, setShowSafeMargins] = useState(false);

  // Sequence Playback & Timeline State
  const [seqDuration, setSeqDuration] = useState(16);
  const [playhead, setPlayhead] = useState(2.4);
  const [isPlaying, setIsPlaying] = useState(false);
  const [workIn, setWorkIn] = useState(0);
  const [workOut, setWorkOut] = useState(16);
  const [timelineZoom, setTimelineZoom] = useState(1);
  const [isScrubbing, setIsScrubbing] = useState(false);

  // Multi-track visibility / mute
  const [trackV2Visible, setTrackV2Visible] = useState(true);
  const [trackV1Visible, setTrackV1Visible] = useState(true);
  const [trackA1Muted, setTrackA1Muted] = useState(false);

  // Multi-track Clips on Timeline
  const [v1Clips, setV1Clips] = useState([
    { id: 'v1-c1', name: 'Sequence_01_Main.mp4', start: 0, end: 10, color: '#2563eb' },
    { id: 'v1-c2', name: 'B-Roll_Studio_Outro.mp4', start: 10, end: 16, color: '#3b82f6' }
  ]);
  const [v2Clips, setV2Clips] = useState([
    { id: 'v2-t1', name: 'Title: DNU Premiere Studio', start: 1.0, end: 12.0, text: 'DNU 123Tools • Premiere NLE' }
  ]);
  const [selectedClipId, setSelectedClipId] = useState('v1-c1');

  // Effect Controls (Motion, Speed, Volume, Delogo Mask)
  const [motion, setMotion] = useState({
    posX: 0,
    posY: 0,
    scale: 100,
    rotation: tool?.mode === 'rotate' ? 90 : 0,
    flipH: tool?.mode === 'flip',
    flipV: false,
    opacity: 100
  });
  const [speed, setSpeed] = useState(tool?.mode === 'speed' ? 1.5 : 1);
  const [volume, setVolume] = useState(tool?.mode === 'volume' ? 150 : 100);
  const [delogo, setDelogo] = useState({
    enabled: tool?.mode === 'delogo',
    x: 42,
    y: 36,
    w: 150,
    h: 52
  });

  // Lumetri Color Grading
  const [colorGrade, setColorGrade] = useState(COLOR_PRESETS.standard);

  // Essential Graphics (V2 Title styling)
  const [gfxStyle, setGfxStyle] = useState({
    text: 'DNU 123Tools • Premiere NLE',
    color: '#ffffff',
    size: 30,
    posY: 82, // % from top
    bgPill: true
  });

  const [snapshotUrl, setSnapshotUrl] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [vuLevel, setVuLevel] = useState({ l: 12, r: 10 });

  // Sync mode switches from top catalog dropdown
  useEffect(() => {
    if (tool?.mode === 'rotate') setMotion((m) => ({ ...m, rotation: 90 }));
    if (tool?.mode === 'flip') setMotion((m) => ({ ...m, flipH: true }));
    if (tool?.mode === 'speed') setSpeed(1.5);
    if (tool?.mode === 'delogo') setDelogo((d) => ({ ...d, enabled: true }));
    if (tool?.mode === 'text') setLeftTab('graphics');
    if (tool?.mode === 'trim') setActiveTool('razor');
  }, [tool?.mode]);

  // Keyboard shortcuts like Premiere Pro (Space = Play/Pause, V = Select, C = Razor, I/O = Mark In/Out)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key.toLowerCase() === 'v') {
        setActiveTool('select');
      } else if (e.key.toLowerCase() === 'c') {
        setActiveTool('razor');
      } else if (e.key.toLowerCase() === 'i') {
        setWorkIn(Number(playhead.toFixed(2)));
        onNotify?.(`Đã đánh dấu Mark In tại ${formatSMPTE(playhead)}`);
      } else if (e.key.toLowerCase() === 'o') {
        setWorkOut(Number(playhead.toFixed(2)));
        onNotify?.(`Đã đánh dấu Mark Out tại ${formatSMPTE(playhead)}`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [playhead, onNotify]);

  // Sync HTML5 video element play/pause & seek
  useEffect(() => {
    const v = videoRef.current;
    if (!v || isDemoMode) return;
    v.playbackRate = speed;
    v.muted = trackA1Muted;
    v.volume = Math.min(1, volume / 100);
    if (isPlaying) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [isPlaying, isDemoMode, speed, volume, trackA1Muted]);

  // Main Program Monitor Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const renderFrame = (now) => {
      const dt = Math.min(0.1, (now - lastFrameTsRef.current) / 1000);
      lastFrameTsRef.current = now;

      if (isPlaying) {
        setPlayhead((prev) => {
          const next = prev + dt * speed;
          if (next >= workOut) {
            if (videoRef.current && !isDemoMode) {
              videoRef.current.currentTime = workIn;
            }
            return workIn;
          }
          return next;
        });

        // Smooth live audio meter animation when playing & unmuted
        if (!trackA1Muted && volume > 0) {
          const vFactor = Math.min(1.4, volume / 100);
          setVuLevel({
            l: Math.min(98, Math.round((45 + Math.sin(now * 0.015) * 28 + Math.random() * 14) * vFactor)),
            r: Math.min(98, Math.round((42 + Math.cos(now * 0.017) * 26 + Math.random() * 14) * vFactor))
          });
        } else {
          setVuLevel({ l: 2, r: 2 });
        }
      }

      const dims = {
        '16:9': { w: 720, h: 405 },
        '9:16': { w: 320, h: 568 },
        '1:1': { w: 460, h: 460 },
        '4:3': { w: 600, h: 450 }
      }[aspectRatio];

      if (canvas.width !== dims.w || canvas.height !== dims.h) {
        canvas.width = dims.w;
        canvas.height = dims.h;
      }

      const w = canvas.width;
      const h = canvas.height;

      ctx.save();
      ctx.fillStyle = '#07090e';
      ctx.fillRect(0, 0, w, h);

      // Check if playhead is over an active V1 clip
      const activeV1 = v1Clips.find((c) => playhead >= c.start && playhead <= c.end);

      if (trackV1Visible && activeV1) {
        ctx.save();
        ctx.globalAlpha = motion.opacity / 100;
        ctx.filter = `brightness(${colorGrade.brightness}%) contrast(${colorGrade.contrast}%) saturate(${colorGrade.saturate}%) hue-rotate(${colorGrade.hue}deg)`;

        ctx.translate(w / 2 + motion.posX, h / 2 + motion.posY);
        ctx.rotate((motion.rotation * Math.PI) / 180);
        const sc = motion.scale / 100;
        ctx.scale((motion.flipH ? -1 : 1) * sc, (motion.flipV ? -1 : 1) * sc);

        if (!isDemoMode && videoRef.current && videoRef.current.readyState >= 2) {
          ctx.drawImage(videoRef.current, -w / 2, -h / 2, w, h);
        } else {
          // Procedural Cinema Studio Demo Scene — changes visual palette between Clip 1 and Clip 2!
          const isSecondClip = activeV1.id.includes('c2');
          const grad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
          if (isSecondClip) {
            grad.addColorStop(0, '#0c192c');
            grad.addColorStop(0.5, '#134e4a');
            grad.addColorStop(1, '#0284c7');
          } else {
            grad.addColorStop(0, '#0f172a');
            grad.addColorStop(0.55, '#1e293b');
            grad.addColorStop(1, '#1d4ed8');
          }
          ctx.fillStyle = grad;
          ctx.fillRect(-w / 2, -h / 2, w, h);

          // Kinetic studio geometry tied accurately to playhead time
          const t = playhead * 1.6;
          ctx.strokeStyle = isSecondClip ? 'rgba(45, 212, 191, 0.45)' : 'rgba(56, 189, 248, 0.42)';
          ctx.lineWidth = 2.5;
          for (let i = 0; i < 4; i++) {
            ctx.beginPath();
            for (let x = -w / 2; x <= w / 2; x += 14) {
              const y = Math.sin(x * 0.014 + t + i * 0.8) * (32 + i * 11);
              if (x === -w / 2) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
          }

          // Floating geometric orb
          const orbX = Math.cos(t * 0.6) * (w * 0.22);
          const orbY = Math.sin(t * 0.9) * (h * 0.16);
          const rad = ctx.createRadialGradient(orbX, orbY, 6, orbX, orbY, 75);
          rad.addColorStop(0, 'rgba(56, 189, 248, 0.65)');
          rad.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = rad;
          ctx.beginPath();
          ctx.arc(orbX, orbY, 75, 0, Math.PI * 2);
          ctx.fill();

          // Clip ID watermark inside demo footage (top-left)
          ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
          ctx.fillRect(-w / 2 + 20, -h / 2 + 18, 210, 32);
          ctx.fillStyle = '#38bdf8';
          ctx.font = '600 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText(`CLIP: ${activeV1.name}`, -w / 2 + 30, -h / 2 + 38);
        }

        // Delogo Mask Box
        if (delogo.enabled) {
          const bx = -w / 2 + delogo.x;
          const by = -h / 2 + delogo.y;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.fillRect(bx, by, delogo.w, delogo.h);
          ctx.strokeStyle = '#38bdf8';
          ctx.setLineDash([4, 4]);
          ctx.strokeRect(bx, by, delogo.w, delogo.h);
          ctx.setLineDash([]);
        }

        ctx.restore();

        // Lumetri Vignette overlay
        if (colorGrade.vignette > 0) {
          const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.22, w / 2, h / 2, w * 0.72);
          vig.addColorStop(0, 'rgba(0,0,0,0)');
          vig.addColorStop(1, `rgba(0,0,0,${colorGrade.vignette / 100})`);
          ctx.fillStyle = vig;
          ctx.fillRect(0, 0, w, h);
        }
      } else {
        // Offline / Empty gap on Timeline
        ctx.fillStyle = '#475569';
        ctx.font = '600 13px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('MEDIA OFFLINE / EMPTY TIMELINE GAP', w / 2, h / 2);
      }

      // Track V2 Essential Graphics Overlay
      const activeV2 = v2Clips.find((c) => playhead >= c.start && playhead <= c.end);
      if (trackV2Visible && activeV2 && gfxStyle.text.trim()) {
        ctx.save();
        ctx.font = `700 ${gfxStyle.size}px "Be Vietnam Pro", sans-serif`;
        ctx.textAlign = 'center';
        const ty = (gfxStyle.posY / 100) * h;
        const textW = ctx.measureText(gfxStyle.text).width;

        if (gfxStyle.bgPill) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
          ctx.fillRect(w / 2 - textW / 2 - 18, ty - gfxStyle.size + 2, textW + 36, gfxStyle.size + 14);
        }
        ctx.fillStyle = gfxStyle.color;
        ctx.fillText(gfxStyle.text, w / 2, ty);
        ctx.restore();
      }

      // Broadcast Title / Action Safe Margins Overlay (Premiere Pro style)
      if (showSafeMargins) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.lineWidth = 1;
        // 90% Action Safe
        ctx.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9);
        // 80% Title Safe
        ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);
        // Center Crosshair
        ctx.beginPath();
        ctx.moveTo(w / 2 - 12, h / 2);
        ctx.lineTo(w / 2 + 12, h / 2);
        ctx.moveTo(w / 2, h / 2 - 12);
        ctx.lineTo(w / 2, h / 2 + 12);
        ctx.stroke();
      }

      ctx.restore();
      animRef.current = requestAnimationFrame(renderFrame);
    };

    animRef.current = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(animRef.current);
  }, [
    isPlaying, isDemoMode, playhead, speed, workIn, workOut, aspectRatio,
    trackV1Visible, trackV2Visible, trackA1Muted, volume, v1Clips, v2Clips,
    motion, delogo, colorGrade, gfxStyle, showSafeMargins
  ]);

  const handleUploadVideo = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setVideoSrc(url);
    setVideoName(file.name);
    setIsDemoMode(false);
    setPlayhead(0);
    onNotify?.(`Đã nhập media "${file.name}" vào Project Bin & Timeline V1!`);
  };

  // Timeline Scrubbing & Razor Tool Slicing
  const getTimeFromTimelineClick = (e) => {
    const el = timelineRef.current;
    if (!el) return playhead;
    const rect = el.getBoundingClientRect();
    const relX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    return Number(((relX / rect.width) * seqDuration).toFixed(2));
  };

  const handleRulerMouseDown = (e) => {
    setIsScrubbing(true);
    const t = getTimeFromTimelineClick(e);
    setPlayhead(t);
    if (videoRef.current && !isDemoMode) {
      videoRef.current.currentTime = t;
    }
  };

  const handleRulerMouseMove = (e) => {
    if (!isScrubbing) return;
    const t = getTimeFromTimelineClick(e);
    setPlayhead(t);
    if (videoRef.current && !isDemoMode) {
      videoRef.current.currentTime = t;
    }
  };

  // Razor Cut (C) or Select (V) on a Timeline Clip
  const handleClipClick = (e, track, clip) => {
    e.stopPropagation();
    const clickTime = getTimeFromTimelineClick(e);
    setSelectedClipId(clip.id);

    if (activeTool === 'razor') {
      // Split clip at clickTime if away from edges
      if (clickTime <= clip.start + 0.3 || clickTime >= clip.end - 0.3) {
        onNotify?.('Hãy bấm vào giữa thân clip để cắt bằng Dao (Razor Tool C)!');
        return;
      }
      const leftPart = { ...clip, end: clickTime };
      const rightPart = {
        ...clip,
        id: `${clip.id}-cut-${Date.now()}`,
        start: clickTime
      };
      if (track === 'v1') {
        setV1Clips((prev) =>
          prev.flatMap((c) => (c.id === clip.id ? [leftPart, rightPart] : [c]))
        );
      } else {
        setV2Clips((prev) =>
          prev.flatMap((c) => (c.id === clip.id ? [leftPart, rightPart] : [c]))
        );
      }
      onNotify?.(`Đã cắt đôi clip "${clip.name}" tại ${formatSMPTE(clickTime)}!`);
    }
  };

  const handleDeleteSelectedClip = () => {
    if (!selectedClipId) return;
    setV1Clips((prev) => prev.filter((c) => c.id !== selectedClipId));
    setV2Clips((prev) => prev.filter((c) => c.id !== selectedClipId));
    setSelectedClipId(null);
    onNotify?.('Đã xóa đoạn clip đang chọn khỏi Timeline!');
  };

  const handleResetTimeline = () => {
    setV1Clips([
      { id: 'v1-c1', name: videoName, start: 0, end: 10, color: '#2563eb' },
      { id: 'v1-c2', name: 'B-Roll_Studio_Outro.mp4', start: 10, end: seqDuration, color: '#3b82f6' }
    ]);
    setV2Clips([
      { id: 'v2-t1', name: 'Title: ' + gfxStyle.text.slice(0, 18), start: 1.0, end: 12.0, text: gfxStyle.text }
    ]);
    setWorkIn(0);
    setWorkOut(seqDuration);
    onNotify?.('Đã khôi phục Sequence Timeline mặc định!');
  };

  const handleTakeSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    setSnapshotUrl(dataUrl);
    onNotify?.('Đã xuất khung hình Program Monitor ra ảnh PNG!');
  };

  const handleExportSequence = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setIsExporting(true);
    setIsPlaying(true);
    onNotify?.('Adobe Media Encoder (Client): Đang render Sequence sang WebM (3 giây)...');

    try {
      const stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
      const chunks = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `dnu-premiere-sequence-${Date.now()}.webm`;
        a.click();
        setIsExporting(false);
        onNotify?.('Đã render & tải xuống Sequence Video (.WEBM) thành công!');
      };
      recorder.start();
      setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, 3000);
    } catch {
      setIsExporting(false);
      handleTakeSnapshot();
    }
  };

  return (
    <div
      className="pr-workspace"
      onMouseUp={() => setIsScrubbing(false)}
      onMouseLeave={() => setIsScrubbing(false)}
    >
      {/* Hidden Source Video Element */}
      {videoSrc && (
        <video
          ref={videoRef}
          src={videoSrc}
          className="hidden-source-video"
          onLoadedMetadata={(e) => {
            const d = Math.max(4, Math.round(e.currentTarget.duration || 16));
            setSeqDuration(d);
            setWorkOut(d);
            setV1Clips([{ id: 'v1-u1', name: videoName, start: 0, end: d, color: '#2563eb' }]);
          }}
          playsInline
        />
      )}

      {/* 1. PREMIERE PRO TOP WORKSPACE BAR */}
      <div className="pr-header-bar">
        <div className="pr-brand-strip">
          <span className="pr-app-badge">Pr</span>
          <span className="pr-seq-name">Sequence 01 • {aspectRatio} • 30fps</span>
        </div>

        <div className="pr-workspace-tabs">
          {[
            { id: 'effects', label: 'Effect Controls' },
            { id: 'color', label: 'Lumetri Color' },
            { id: 'graphics', label: 'Essential Graphics' },
            { id: 'bin', label: 'Project Media' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`pr-ws-tab ${leftTab === tab.id ? 'active' : ''}`}
              onClick={() => setLeftTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="pr-header-actions">
          <label className="pr-btn pr-btn-ghost cursor-pointer">
            <Upload size={14} />
            <span>Import Media</span>
            <input type="file" accept="video/*" hidden onChange={handleUploadVideo} />
          </label>
          <button
            type="button"
            className="pr-btn pr-btn-primary"
            onClick={handleExportSequence}
            disabled={isExporting}
          >
            <Download size={14} />
            <span>{isExporting ? 'Rendering...' : 'Export Media'}</span>
          </button>
        </div>
      </div>

      {/* 2. UPPER SPLIT: LEFT INSPECTOR PANEL + RIGHT PROGRAM MONITOR */}
      <div className="pr-upper-dock">
        {/* LEFT DOCK: Effect Controls / Lumetri Color / Graphics / Bin */}
        <div className="pr-panel pr-left-dock">
          <div className="pr-panel-tabbar">
            <span className="pr-panel-title">
              {leftTab === 'effects' && 'Effect Controls: ' + videoName}
              {leftTab === 'color' && 'Lumetri Color Grading'}
              {leftTab === 'graphics' && 'Essential Graphics (Track V2)'}
              {leftTab === 'bin' && 'Project Bin (Media Pool)'}
            </span>
          </div>

          <div className="pr-panel-body">
            {leftTab === 'effects' && (
              <div className="pr-prop-stack">
                <div className="pr-group-head">Video Effects ▸ Motion</div>
                <div className="pr-param-row">
                  <label>Position X / Y</label>
                  <div className="pr-dual-inputs">
                    <input
                      type="range"
                      min="-240"
                      max="240"
                      value={motion.posX}
                      onChange={(e) => setMotion({ ...motion, posX: Number(e.target.value) })}
                    />
                    <span className="pr-val">{motion.posX}</span>
                    <input
                      type="range"
                      min="-180"
                      max="180"
                      value={motion.posY}
                      onChange={(e) => setMotion({ ...motion, posY: Number(e.target.value) })}
                    />
                    <span className="pr-val">{motion.posY}</span>
                  </div>
                </div>

                <div className="pr-param-row">
                  <label>Scale (Tỷ lệ)</label>
                  <div className="pr-slider-val">
                    <input
                      type="range"
                      min="25"
                      max="200"
                      value={motion.scale}
                      onChange={(e) => setMotion({ ...motion, scale: Number(e.target.value) })}
                    />
                    <span className="pr-val">{motion.scale}%</span>
                  </div>
                </div>

                <div className="pr-param-row">
                  <label>Rotation (Xoay)</label>
                  <div className="pr-slider-val">
                    <input
                      type="range"
                      min="0"
                      max="360"
                      step="1"
                      value={motion.rotation}
                      onChange={(e) => setMotion({ ...motion, rotation: Number(e.target.value) })}
                    />
                    <span className="pr-val">{motion.rotation}°</span>
                  </div>
                </div>

                <div className="pr-param-row">
                  <label>Opacity (Độ mờ)</label>
                  <div className="pr-slider-val">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={motion.opacity}
                      onChange={(e) => setMotion({ ...motion, opacity: Number(e.target.value) })}
                    />
                    <span className="pr-val">{motion.opacity}%</span>
                  </div>
                </div>

                <div className="pr-btn-row">
                  <button
                    type="button"
                    className="pr-btn pr-btn-ghost"
                    onClick={() => setMotion({ ...motion, rotation: (motion.rotation + 90) % 360 })}
                  >
                    <RotateCw size={13} /> +90°
                  </button>
                  <button
                    type="button"
                    className={`pr-btn pr-btn-ghost ${motion.flipH ? 'active' : ''}`}
                    onClick={() => setMotion({ ...motion, flipH: !motion.flipH })}
                  >
                    <FlipHorizontal size={13} /> Flip H
                  </button>
                  <button
                    type="button"
                    className={`pr-btn pr-btn-ghost ${motion.flipV ? 'active' : ''}`}
                    onClick={() => setMotion({ ...motion, flipV: !motion.flipV })}
                  >
                    <FlipVertical size={13} /> Flip V
                  </button>
                  <button
                    type="button"
                    className="pr-btn pr-btn-ghost"
                    onClick={() =>
                      setMotion({ posX: 0, posY: 0, scale: 100, rotation: 0, flipH: false, flipV: false, opacity: 100 })
                    }
                  >
                    Reset
                  </button>
                </div>

                <div className="pr-group-head mt-2">Time Remapping & Audio</div>
                <div className="pr-param-row">
                  <label>Speed / Duration</label>
                  <div className="pr-slider-val">
                    <input
                      type="range"
                      min="0.25"
                      max="3"
                      step="0.25"
                      value={speed}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                    />
                    <span className="pr-val">{speed}x</span>
                  </div>
                </div>
                <div className="pr-param-row">
                  <label>Audio Level</label>
                  <div className="pr-slider-val">
                    <input
                      type="range"
                      min="0"
                      max="200"
                      step="5"
                      value={volume}
                      onChange={(e) => setVolume(Number(e.target.value))}
                    />
                    <span className="pr-val">{volume}%</span>
                  </div>
                </div>

                <div className="pr-group-head mt-2">Mask ▸ Remove Logo / Watermark</div>
                <div className="pr-checkbox-line">
                  <input
                    id="pr-chk-delogo"
                    type="checkbox"
                    checked={delogo.enabled}
                    onChange={(e) => setDelogo({ ...delogo, enabled: e.target.checked })}
                  />
                  <label htmlFor="pr-chk-delogo">Bật khung che / xóa Logo trên Video</label>
                </div>
                {delogo.enabled && (
                  <div className="pr-dual-inputs mt-1">
                    <input
                      type="range"
                      min="0"
                      max="550"
                      value={delogo.x}
                      onChange={(e) => setDelogo({ ...delogo, x: Number(e.target.value) })}
                    />
                    <span className="pr-val">X:{delogo.x}</span>
                    <input
                      type="range"
                      min="0"
                      max="340"
                      value={delogo.y}
                      onChange={(e) => setDelogo({ ...delogo, y: Number(e.target.value) })}
                    />
                    <span className="pr-val">Y:{delogo.y}</span>
                  </div>
                )}
              </div>
            )}

            {leftTab === 'color' && (
              <div className="pr-prop-stack">
                <div className="pr-group-head">Creative LUT Presets</div>
                <div className="pr-btn-row">
                  {Object.entries(COLOR_PRESETS).map(([key, preset]) => (
                    <button
                      key={key}
                      type="button"
                      className="pr-btn pr-btn-ghost"
                      onClick={() => setColorGrade(preset)}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="pr-group-head mt-2">Basic Correction</div>
                {[
                  { key: 'brightness', label: 'Exposure / Brightness', min: 50, max: 160, unit: '%' },
                  { key: 'contrast', label: 'Contrast', min: 50, max: 180, unit: '%' },
                  { key: 'saturate', label: 'Saturation', min: 0, max: 200, unit: '%' },
                  { key: 'hue', label: 'Tint / Hue Shift', min: -90, max: 90, unit: '°' },
                  { key: 'vignette', label: 'Vignette Amount', min: 0, max: 80, unit: '%' }
                ].map((ctrl) => (
                  <div key={ctrl.key} className="pr-param-row">
                    <label>{ctrl.label}</label>
                    <div className="pr-slider-val">
                      <input
                        type="range"
                        min={ctrl.min}
                        max={ctrl.max}
                        value={colorGrade[ctrl.key]}
                        onChange={(e) =>
                          setColorGrade({ ...colorGrade, [ctrl.key]: Number(e.target.value) })
                        }
                      />
                      <span className="pr-val">
                        {colorGrade[ctrl.key]}
                        {ctrl.unit}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {leftTab === 'graphics' && (
              <div className="pr-prop-stack">
                <div className="pr-group-head">Text Layer (Hiển thị trên Track V2)</div>
                <div className="pr-field-col">
                  <label>Nội dung tiêu đề / phụ đề</label>
                  <input
                    type="text"
                    className="pr-text-input"
                    value={gfxStyle.text}
                    onChange={(e) => setGfxStyle({ ...gfxStyle, text: e.target.value })}
                  />
                </div>
                <div className="pr-param-row">
                  <label>Font Size</label>
                  <div className="pr-slider-val">
                    <input
                      type="range"
                      min="14"
                      max="58"
                      value={gfxStyle.size}
                      onChange={(e) => setGfxStyle({ ...gfxStyle, size: Number(e.target.value) })}
                    />
                    <span className="pr-val">{gfxStyle.size}px</span>
                  </div>
                </div>
                <div className="pr-param-row">
                  <label>Vertical Pos (Y)</label>
                  <div className="pr-slider-val">
                    <input
                      type="range"
                      min="15"
                      max="95"
                      value={gfxStyle.posY}
                      onChange={(e) => setGfxStyle({ ...gfxStyle, posY: Number(e.target.value) })}
                    />
                    <span className="pr-val">{gfxStyle.posY}%</span>
                  </div>
                </div>
                <div className="pr-btn-row">
                  <label className="pr-color-inline">
                    <span>Màu chữ:</span>
                    <input
                      type="color"
                      value={gfxStyle.color}
                      onChange={(e) => setGfxStyle({ ...gfxStyle, color: e.target.value })}
                    />
                  </label>
                  <label className="pr-checkbox-line">
                    <input
                      type="checkbox"
                      checked={gfxStyle.bgPill}
                      onChange={(e) => setGfxStyle({ ...gfxStyle, bgPill: e.target.checked })}
                    />
                    <span>Nền mờ Lower-Third</span>
                  </label>
                </div>
              </div>
            )}

            {leftTab === 'bin' && (
              <div className="pr-prop-stack">
                <div className="pr-group-head">Project Media Bin</div>
                <label className="pr-dropzone cursor-pointer">
                  <FolderOpen size={20} />
                  <span>Nhấn để nhập file Video MP4 / WebM từ máy tính</span>
                  <input type="file" accept="video/*" hidden onChange={handleUploadVideo} />
                </label>
                <div className="pr-bin-list">
                  <div className="pr-bin-item active">
                    <Film size={15} />
                    <div>
                      <strong>{videoName}</strong>
                      <span>{seqDuration}s • 30fps • V1/A1 Linked</span>
                    </div>
                  </div>
                  <div className="pr-bin-item">
                    <Type size={15} />
                    <div>
                      <strong>Title_LowerThird.mogrt</strong>
                      <span>Essential Graphics • Track V2</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT DOCK: PROGRAM MONITOR + AUDIO LEVEL METER */}
        <div className="pr-panel pr-monitor-dock">
          <div className="pr-panel-tabbar">
            <span className="pr-panel-title">Program: Sequence 01</span>
            <div className="pr-monitor-tools">
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                className="pr-select-mini"
                aria-label="Tỷ lệ khung hình"
              >
                <option value="16:9">16:9 HD</option>
                <option value="9:16">9:16 Reels/TikTok</option>
                <option value="1:1">1:1 Square</option>
                <option value="4:3">4:3 Classic</option>
              </select>
              <button
                type="button"
                className={`pr-btn pr-btn-ghost ${showSafeMargins ? 'active' : ''}`}
                title="Bật/Tắt lưới Safe Margins"
                onClick={() => setShowSafeMargins(!showSafeMargins)}
              >
                <Grid size={13} /> Safe Grid
              </button>
            </div>
          </div>

          <div className="pr-monitor-stage-wrap">
            <div className="pr-canvas-stage">
              <canvas ref={canvasRef} className="pr-program-canvas" />
            </div>

            {/* Right-edge Premiere Master Audio Level Meter */}
            <div className="pr-audio-meter-strip" title="Master Audio Output Level (L/R)">
              <div className="pr-vu-col">
                <div className="pr-vu-fill" style={{ height: `${isPlaying ? vuLevel.l : 4}%` }} />
              </div>
              <div className="pr-vu-col">
                <div className="pr-vu-fill" style={{ height: `${isPlaying ? vuLevel.r : 4}%` }} />
              </div>
            </div>
          </div>

          {/* Program Monitor Transport Controls (SMPTE Timecode + Premiere buttons) */}
          <div className="pr-transport-bar">
            <span className="pr-timecode-blue">{formatSMPTE(playhead)}</span>

            <div className="pr-transport-btns">
              <button
                type="button"
                className="pr-icon-btn"
                title="Đánh dấu Mark In (Phím I)"
                onClick={() => {
                  setWorkIn(Number(playhead.toFixed(2)));
                  onNotify?.(`Mark In: ${formatSMPTE(playhead)}`);
                }}
              >
                {'{'}
              </button>
              <button
                type="button"
                className="pr-icon-btn"
                title="Lùi 1 Frame"
                onClick={() => setPlayhead((p) => Math.max(0, Number((p - 1 / 30).toFixed(2))))}
              >
                <SkipBack size={14} />
              </button>
              <button
                type="button"
                className="pr-icon-btn play-main"
                title="Phát / Tạm dừng (Phím Space)"
                onClick={() => setIsPlaying(!isPlaying)}
              >
                {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button
                type="button"
                className="pr-icon-btn"
                title="Tiến 1 Frame"
                onClick={() => setPlayhead((p) => Math.min(seqDuration, Number((p + 1 / 30).toFixed(2))))}
              >
                <SkipForward size={14} />
              </button>
              <button
                type="button"
                className="pr-icon-btn"
                title="Đánh dấu Mark Out (Phím O)"
                onClick={() => {
                  setWorkOut(Number(playhead.toFixed(2)));
                  onNotify?.(`Mark Out: ${formatSMPTE(playhead)}`);
                }}
              >
                {'}'}
              </button>
              <button
                type="button"
                className="pr-icon-btn"
                title="Export Frame (Chụp ảnh PNG)"
                onClick={handleTakeSnapshot}
              >
                <Camera size={14} />
              </button>
            </div>

            <span className="pr-timecode-muted">{formatSMPTE(seqDuration)}</span>
          </div>

          {snapshotUrl && (
            <div className="pr-snapshot-bar">
              <img src={snapshotUrl} alt="Exported Frame" className="pr-snap-thumb" />
              <span>Đã trích xuất Frame PNG tại {formatSMPTE(playhead)}</span>
              <a href={snapshotUrl} download="premiere-frame.png" className="pr-btn pr-btn-primary">
                <Download size={12} /> Tải PNG
              </a>
            </div>
          )}
        </div>
      </div>

      {/* 3. LOWER DOCK: MULTI-TRACK NLE TIMELINE (PREMIERE PRO STYLE) */}
      <div className="pr-panel pr-timeline-dock">
        <div className="pr-panel-tabbar">
          <div className="pr-tl-header-left">
            <span className="pr-panel-title">Timeline: Sequence 01</span>
            <span className="pr-tl-hint">
              {activeTool === 'razor'
                ? '🔪 Đang chọn Razor Tool (C): Bấm trực tiếp lên thanh clip V1/V2 để cắt đôi clip!'
                : '↖ Selection Tool (V): Kéo trên thanh thước để tua Playhead, hoặc chọn Dao (C) để cắt clip'}
            </span>
          </div>
          <div className="pr-monitor-tools">
            <button
              type="button"
              className="pr-btn pr-btn-ghost"
              title="Xóa clip đang chọn"
              onClick={handleDeleteSelectedClip}
              disabled={!selectedClipId}
            >
              <Trash2 size={13} /> Xóa Clip
            </button>
            <button type="button" className="pr-btn pr-btn-ghost" onClick={handleResetTimeline}>
              <RefreshCw size={13} /> Reset Sequence
            </button>
          </div>
        </div>

        <div className="pr-timeline-grid">
          {/* Left Premiere Vertical Tool Strip */}
          <div className="pr-tool-palette">
            <button
              type="button"
              className={`pr-tool-btn ${activeTool === 'select' ? 'active' : ''}`}
              title="Selection Tool (V)"
              onClick={() => setActiveTool('select')}
            >
              <MousePointer2 size={15} />
              <span>V</span>
            </button>
            <button
              type="button"
              className={`pr-tool-btn ${activeTool === 'razor' ? 'active' : ''}`}
              title="Razor Tool - Cắt Clip trực tiếp trên Timeline (C)"
              onClick={() => setActiveTool('razor')}
            >
              <Scissors size={15} />
              <span>C</span>
            </button>
          </div>

          {/* Track Headers Column (V2, V1, A1) */}
          <div className="pr-track-headers">
            <div className="pr-ruler-corner">30fps</div>
            <div className="pr-track-head-row">
              <span className="pr-track-badge v-track">V2</span>
              <button
                type="button"
                className="pr-track-mini-btn"
                title="Ẩn/Hiện Track Chữ V2"
                onClick={() => setTrackV2Visible(!trackV2Visible)}
              >
                {trackV2Visible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
            </div>
            <div className="pr-track-head-row">
              <span className="pr-track-badge v-track">V1</span>
              <button
                type="button"
                className="pr-track-mini-btn"
                title="Ẩn/Hiện Track Video V1"
                onClick={() => setTrackV1Visible(!trackV1Visible)}
              >
                {trackV1Visible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
            </div>
            <div className="pr-track-head-row">
              <span className="pr-track-badge a-track">A1</span>
              <button
                type="button"
                className={`pr-track-mini-btn ${trackA1Muted ? 'muted' : ''}`}
                title="Tắt tiếng Track Audio A1"
                onClick={() => setTrackA1Muted(!trackA1Muted)}
              >
                {trackA1Muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
              </button>
            </div>
          </div>

          {/* Scrollable Multi-Track Lanes + Playhead */}
          <div
            ref={timelineRef}
            className={`pr-tracks-canvas ${activeTool === 'razor' ? 'cursor-razor' : ''}`}
            onMouseDown={handleRulerMouseDown}
            onMouseMove={handleRulerMouseMove}
          >
            {/* Timecode Ruler */}
            <div className="pr-time-ruler">
              {/* Highlighted Work Area (In -> Out) */}
              <div
                className="pr-work-area"
                style={{
                  left: `${(workIn / seqDuration) * 100}%`,
                  width: `${Math.max(1, ((workOut - workIn) / seqDuration) * 100)}%`
                }}
              />
              {Array.from({ length: 9 }).map((_, idx) => {
                const t = (seqDuration / 8) * idx;
                return (
                  <span
                    key={idx}
                    className="pr-ruler-tick"
                    style={{ left: `${(idx / 8) * 100}%` }}
                  >
                    {formatSMPTE(t).slice(3, 8)}
                  </span>
                );
              })}
            </div>

            {/* Track V2: Graphics / Text Clips */}
            <div className="pr-track-lane">
              {v2Clips.map((clip) => (
                <div
                  key={clip.id}
                  className={`pr-clip pr-clip-v2 ${selectedClipId === clip.id ? 'selected' : ''}`}
                  style={{
                    left: `${(clip.start / seqDuration) * 100}%`,
                    width: `${((clip.end - clip.start) / seqDuration) * 100}%`
                  }}
                  onClick={(e) => handleClipClick(e, 'v2', clip)}
                >
                  <span className="pr-clip-fx">fx</span>
                  <span className="pr-clip-label">{gfxStyle.text || clip.name}</span>
                </div>
              ))}
            </div>

            {/* Track V1: Video Clips */}
            <div className="pr-track-lane">
              {v1Clips.map((clip) => (
                <div
                  key={clip.id}
                  className={`pr-clip pr-clip-v1 ${selectedClipId === clip.id ? 'selected' : ''}`}
                  style={{
                    left: `${(clip.start / seqDuration) * 100}%`,
                    width: `${((clip.end - clip.start) / seqDuration) * 100}%`
                  }}
                  onClick={(e) => handleClipClick(e, 'v1', clip)}
                >
                  <span className="pr-clip-fx">fx</span>
                  <span className="pr-clip-label">{clip.name}</span>
                  <span className="pr-clip-dur">{(clip.end - clip.start).toFixed(1)}s</span>
                </div>
              ))}
            </div>

            {/* Track A1: Linked Audio Clips with mini waveform pattern */}
            <div className="pr-track-lane">
              {v1Clips.map((clip) => (
                <div
                  key={`a1-${clip.id}`}
                  className={`pr-clip pr-clip-a1 ${trackA1Muted ? 'dimmed' : ''}`}
                  style={{
                    left: `${(clip.start / seqDuration) * 100}%`,
                    width: `${((clip.end - clip.start) / seqDuration) * 100}%`
                  }}
                  onClick={(e) => handleClipClick(e, 'v1', clip)}
                >
                  <span className="pr-clip-label">{clip.name} [Audio]</span>
                  <div className="pr-mini-wave-bg" />
                </div>
              ))}
            </div>

            {/* Signature Premiere Blue Playhead Line spanning all tracks */}
            <div
              className="pr-playhead-line"
              style={{ left: `${(playhead / seqDuration) * 100}%` }}
            >
              <div className="pr-playhead-cap" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
