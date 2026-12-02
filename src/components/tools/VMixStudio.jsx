import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Radio, Video, Camera, MonitorPlay, Film, Layers, Volume2, VolumeX,
  Circle, Square, Maximize2, Plus, Upload, Sparkles, Type, Sliders,
  Download, Tv, Play, Pause, CheckCircle2, Eye
} from 'lucide-react';

function formatElapsed(sec) {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

const INITIAL_INPUTS = [
  {
    id: 'inp-1',
    num: 1,
    name: 'CAM 1 — Studio Main',
    type: 'virtual-cam',
    theme: 'studio-blue',
    desc: 'Camera chính trường quay ảo (Live Motion)'
  },
  {
    id: 'inp-2',
    num: 2,
    name: 'CAM 2 — Webcam Live',
    type: 'webcam',
    theme: 'webcam',
    desc: 'Kết nối trực tiếp Camera máy tính'
  },
  {
    id: 'inp-3',
    num: 3,
    name: 'SCREEN — Slide / Màn Hình',
    type: 'screen',
    theme: 'screen',
    desc: 'Chia sẻ màn hình trình chiếu / PowerPoint'
  },
  {
    id: 'inp-4',
    num: 4,
    name: 'MEDIA — Video B-Roll',
    type: 'media',
    theme: 'emerald',
    desc: 'Phát file video MP4/WebM hoặc B-Roll mẫu'
  },
  {
    id: 'inp-5',
    num: 5,
    name: 'MULTIVIEW — Chia Đôi 2-Up',
    type: 'multiview',
    theme: 'amber',
    desc: 'Khung hình đôi dẫn chương trình + khách mời'
  },
  {
    id: 'inp-6',
    num: 6,
    name: 'CHROMA — Phông Xanh',
    type: 'chroma',
    theme: 'chroma',
    desc: 'Trường quay ảo xóa phông xanh (Keying)'
  }
];

export function VMixStudio({ onNotify }) {
  const previewCanvasRef = useRef(null);
  const programCanvasRef = useRef(null);
  const webcamVideoRef = useRef(null);
  const screenVideoRef = useRef(null);
  const mediaVideoRef = useRef(null);
  const customImgRef = useRef(null);

  const recorderRef = useRef(null);
  const recChunksRef = useRef([]);
  const rafRef = useRef(null);
  const transitionAnimRef = useRef(null);

  // Switcher State
  const [inputs, setInputs] = useState(INITIAL_INPUTS);
  const [programId, setProgramId] = useState('inp-1');
  const [previewId, setPreviewId] = useState('inp-4');

  // Transition Engine State (T-Bar 0..1, Type, Duration, FTB)
  const [tBar, setTBar] = useState(0); // 0 = Program, 1 = Preview
  const [transitionType, setTransitionType] = useState('fade'); // 'fade' | 'wipe' | 'slide' | 'zoom'
  const [transitionMs, setTransitionMs] = useState(500);
  const [ftbActive, setFtbActive] = useState(false);

  // 4 Broadcast Overlay Channels (Classic vMix 1-2-3-4)
  const [overlays, setOverlays] = useState({
    1: true,  // Lower-Third Title Bar
    2: true,  // Station Logo + LIVE Bug
    3: false, // Picture-in-Picture (PiP)
    4: true   // Breaking News Scrolling Ticker
  });
  const [pipInputId, setPipInputId] = useState('inp-4');

  // GT Title Designer (Live Graphics Text)
  const [gtTitle, setGtTitle] = useState({
    headline: 'DNU LIVE STUDIO • CHƯƠNG TRÌNH TRỰC TIẾP',
    subline: 'Hệ thống bàn trộn hình vMix Web — Chuyển cảnh, PiP & Chạy chữ thời gian thực',
    stationBug: 'DNU TV',
    ticker: '🔴 TIN NÓNG: Đang phát sóng trực tiếp từ DNU 123Tools vMix Web Switcher • Hỗ trợ 4 lớp Overlay, T-Bar chuyển cảnh mượt, Picture-in-Picture và ghi hình Full HD WebM trực tiếp trên trình duyệt!   •   '
  });

  // Live Media Connection States
  const [webcamActive, setWebcamActive] = useState(false);
  const [screenActive, setScreenActive] = useState(false);
  const [mediaVideoUrl, setMediaVideoUrl] = useState('');
  const [customBgUrl, setCustomBgUrl] = useState('');
  const [chromaEnabled, setChromaEnabled] = useState(true);

  // Broadcast Output: Stream & Record
  const [isStreaming, setIsStreaming] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState('');

  // Audio Mixer Channels (vMix Mixer)
  const [mixer, setMixer] = useState([
    { id: 'master', name: 'Master', vol: 88, muted: false, level: 65 },
    { id: 'cam1', name: 'Mic / Cam', vol: 80, muted: false, level: 52 },
    { id: 'media', name: 'Media Deck', vol: 72, muted: false, level: 48 },
    { id: 'bgm', name: 'Studio BGM', vol: 45, muted: false, level: 30 }
  ]);

  // Right Dock Tab: 'mixer' | 'titles' | 'inputs'
  const [dockTab, setDockTab] = useState('titles');

  // Elapsed timer for Stream / Record
  useEffect(() => {
    let timer;
    if (isStreaming || isRecording) {
      timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    } else {
      setElapsedSec(0);
    }
    return () => clearInterval(timer);
  }, [isStreaming, isRecording]);

  // Animate realistic VU levels in Audio Mixer
  useEffect(() => {
    const iv = setInterval(() => {
      setMixer((prev) =>
        prev.map((ch) => ({
          ...ch,
          level: ch.muted || ftbActive
            ? 2
            : Math.min(98, Math.max(8, Math.round((ch.vol / 100) * (48 + Math.random() * 44))))
        }))
      );
    }, 120);
    return () => clearInterval(iv);
  }, [ftbActive]);

  // Helper: Draw a single Input source onto any canvas context (w x h)
  const drawSource = useCallback(
    (ctx, inputId, w, h, nowMs) => {
      const t = nowMs * 0.001;
      const inp = inputs.find((i) => i.id === inputId) || inputs[0];

      // 1. Live Webcam if connected
      if (inp.type === 'webcam' && webcamActive && webcamVideoRef.current && webcamVideoRef.current.readyState >= 2) {
        ctx.drawImage(webcamVideoRef.current, 0, 0, w, h);
        return;
      }

      // 2. Live Screen Share if connected
      if (inp.type === 'screen' && screenActive && screenVideoRef.current && screenVideoRef.current.readyState >= 2) {
        ctx.drawImage(screenVideoRef.current, 0, 0, w, h);
        return;
      }

      // 3. Uploaded Media Video
      if (inp.type === 'media' && mediaVideoUrl && mediaVideoRef.current && mediaVideoRef.current.readyState >= 2) {
        ctx.drawImage(mediaVideoRef.current, 0, 0, w, h);
        return;
      }

      // 4. Custom Uploaded Image Input
      if (inp.type === 'image' && inp.imgElement) {
        ctx.drawImage(inp.imgElement, 0, 0, w, h);
        return;
      }

      // Procedural High-Craft Broadcast Sources (so user can test switching immediately!)
      if (inp.type === 'virtual-cam') {
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#0a1428');
        g.addColorStop(0.55, '#132a54');
        g.addColorStop(1, '#0284c7');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        // Studio newsroom geometric desk & animated light sweep
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
        ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const y = h * 0.25 + i * 28;
          ctx.beginPath();
          ctx.moveTo(0, y + Math.sin(t * 1.4 + i) * 8);
          ctx.lineTo(w, y - Math.cos(t * 1.1 + i) * 8);
          ctx.stroke();
        }

        // Virtual Presenter Silhouette / Broadcast Globe
        const cx = w * 0.5;
        const cy = h * 0.44;
        const rad = Math.min(w, h) * 0.22;
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(cx, cy, rad * Math.abs(Math.cos(t * 0.7)), rad, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(cx, cy, rad, rad * 0.35, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#e0f2fe';
        ctx.font = `700 ${Math.round(w * 0.036)}px "Be Vietnam Pro", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('CAM 1 • STUDIO MAIN FEED', cx, h * 0.74);
      } else if (inp.type === 'webcam') {
        // Standby Slate inviting Webcam connection
        ctx.fillStyle = '#111827';
        ctx.fillRect(0, 0, w, h);
        // SMPTE Broadcast Color Bars at top
        const bars = ['#e2e8f0', '#facc15', '#22d3ee', '#4ade80', '#e879f9', '#f43f5e', '#3b82f6'];
        bars.forEach((col, i) => {
          ctx.fillStyle = col;
          ctx.fillRect((w / bars.length) * i, 0, w / bars.length + 1, h * 0.12);
        });
        ctx.fillStyle = '#94a3b8';
        ctx.font = `700 ${Math.round(w * 0.034)}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.fillText('CAM 2 • WEBCAM STANDBY', w / 2, h * 0.48);
        ctx.font = `500 ${Math.round(w * 0.022)}px "Be Vietnam Pro", sans-serif`;
        ctx.fillStyle = '#38bdf8';
        ctx.fillText('Nhấn "Bật Webcam" ở thanh công cụ để cấp nguồn Camera thật', w / 2, h * 0.58);
      } else if (inp.type === 'screen') {
        // Presentation / Keynote Demo Slide
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#0f172a');
        g.addColorStop(1, '#1e293b');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        // Mock Live Presentation Slide with Bar Chart
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(w * 0.08, h * 0.14, w * 0.84, h * 0.7);
        ctx.fillStyle = '#38bdf8';
        ctx.font = `700 ${Math.round(w * 0.032)}px "Be Vietnam Pro", sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText('SLIDE TRÌNH CHIẾU — BÁO CÁO SỐ LIỆU Q4', w * 0.12, h * 0.26);

        // Animated Live Chart Bars
        const vals = [0.55, 0.78, 0.64, 0.92, 0.84];
        vals.forEach((v, i) => {
          const animV = v * (0.85 + 0.15 * Math.sin(t * 2 + i));
          const bh = animV * h * 0.42;
          const bx = w * 0.14 + i * (w * 0.145);
          ctx.fillStyle = i === 3 ? '#38bdf8' : '#0ea5e9';
          ctx.fillRect(bx, h * 0.76 - bh, w * 0.09, bh);
        });
      } else if (inp.type === 'media') {
        // Animated Emerald Cinema B-Roll
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#064e3b');
        g.addColorStop(0.5, '#0f766e');
        g.addColorStop(1, '#0c4a6e');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(94, 234, 212, 0.45)';
        ctx.lineWidth = 3;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          for (let x = 0; x <= w; x += 12) {
            const y = h * 0.5 + Math.sin(x * 0.018 + t * 2.4 + i) * (26 + i * 12);
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.fillStyle = '#ccfbf1';
        ctx.font = `700 ${Math.round(w * 0.035)}px "Be Vietnam Pro", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('MEDIA DECK • B-ROLL FOOTAGE', w / 2, h * 0.24);
      } else if (inp.type === 'multiview') {
        // 2-Up Broadcast Split Screen (Host + Guest)
        ctx.fillStyle = '#090d16';
        ctx.fillRect(0, 0, w, h);
        const pad = w * 0.035;
        const boxW = (w - pad * 3) / 2;
        const boxH = h * 0.62;
        const boxY = h * 0.16;

        // Left Box (Host)
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(pad, boxY, boxW, boxH);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.strokeRect(pad, boxY, boxW, boxH);
        ctx.fillStyle = '#e0f2fe';
        ctx.font = `700 ${Math.round(w * 0.025)}px "Be Vietnam Pro", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('HOST • STUDIO A', pad + boxW / 2, boxY + boxH * 0.52);

        // Right Box (Guest)
        ctx.fillStyle = '#115e59';
        ctx.fillRect(pad * 2 + boxW, boxY, boxW, boxH);
        ctx.strokeStyle = '#2dd4bf';
        ctx.strokeRect(pad * 2 + boxW, boxY, boxW, boxH);
        ctx.fillStyle = '#ccfbf1';
        ctx.fillText('GUEST • REMOTE CALL', pad * 2 + boxW * 1.5, boxY + boxH * 0.52);
      } else if (inp.type === 'chroma') {
        if (chromaEnabled) {
          // Virtual Set Background Replaced (Keyed!)
          const g = ctx.createLinearGradient(0, 0, w, h);
          g.addColorStop(0, '#1e1b4b');
          g.addColorStop(0.5, '#312e81');
          g.addColorStop(1, '#0284c7');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.fillRect(w * 0.12, h * 0.18, w * 0.76, h * 0.45);
          ctx.fillStyle = '#38bdf8';
          ctx.font = `700 ${Math.round(w * 0.032)}px "Be Vietnam Pro", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('VIRTUAL SET • CHROMA KEY ACTIVE', w / 2, h * 0.42);
        } else {
          // Raw Green Screen
          ctx.fillStyle = '#16a34a';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#ffffff';
          ctx.font = `700 ${Math.round(w * 0.032)}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.fillText('RAW GREEN SCREEN (CHROMA KEY OFF)', w / 2, h * 0.5);
        }
      }
    },
    [inputs, webcamActive, screenActive, mediaVideoUrl, chromaEnabled]
  );

  // Main Real-Time Broadcast Render Loop for both PREVIEW & PROGRAM Monitors
  useEffect(() => {
    const offA = document.createElement('canvas');
    const offB = document.createElement('canvas');
    offA.width = 640;
    offA.height = 360;
    offB.width = 640;
    offB.height = 360;
    const ctxA = offA.getContext('2d');
    const ctxB = offB.getContext('2d');

    const render = (now) => {
      // 1. Render PREVIEW Monitor (Green Tally)
      const pvwCanvas = previewCanvasRef.current;
      if (pvwCanvas) {
        const pCtx = pvwCanvas.getContext('2d');
        drawSource(pCtx, previewId, pvwCanvas.width, pvwCanvas.height, now);
      }

      // 2. Render PROGRAM Monitor (Red Tally) with Live Transition + 4 Overlays + FTB
      const pgmCanvas = programCanvasRef.current;
      if (pgmCanvas) {
        const ctx = pgmCanvas.getContext('2d');
        const w = pgmCanvas.width;
        const h = pgmCanvas.height;

        ctx.save();
        ctx.clearRect(0, 0, w, h);

        if (tBar <= 0.001) {
          drawSource(ctx, programId, w, h, now);
        } else if (tBar >= 0.999) {
          drawSource(ctx, previewId, w, h, now);
        } else {
          // Composite Transition between Program (offA) and Preview (offB)
          drawSource(ctxA, programId, 640, 360, now);
          drawSource(ctxB, previewId, 640, 360, now);

          if (transitionType === 'fade') {
            ctx.drawImage(offA, 0, 0, w, h);
            ctx.globalAlpha = tBar;
            ctx.drawImage(offB, 0, 0, w, h);
            ctx.globalAlpha = 1;
          } else if (transitionType === 'wipe') {
            ctx.drawImage(offA, 0, 0, w, h);
            const wipeX = w * tBar;
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, wipeX, h);
            ctx.clip();
            ctx.drawImage(offB, 0, 0, w, h);
            ctx.restore();
            // Wipe edge highlight
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(wipeX - 2, 0, 4, h);
          } else if (transitionType === 'slide') {
            const shift = w * tBar;
            ctx.drawImage(offA, -shift, 0, w, h);
            ctx.drawImage(offB, w - shift, 0, w, h);
          } else if (transitionType === 'zoom') {
            ctx.drawImage(offA, 0, 0, w, h);
            ctx.globalAlpha = tBar;
            const zw = w * (0.4 + 0.6 * tBar);
            const zh = h * (0.4 + 0.6 * tBar);
            ctx.drawImage(offB, (w - zw) / 2, (h - zh) / 2, zw, zh);
            ctx.globalAlpha = 1;
          }
        }

        // OVERLAY 3: Picture-in-Picture (PiP) in Top-Right Corner
        if (overlays[3]) {
          const pipW = w * 0.28;
          const pipH = h * 0.28;
          const pipX = w - pipW - 16;
          const pipY = 16;
          drawSource(ctxB, pipInputId, 640, 360, now);
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.65)';
          ctx.shadowBlur = 12;
          ctx.drawImage(offB, pipX, pipY, pipW, pipH);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(pipX, pipY, pipW, pipH);
          ctx.restore();
        }

        // OVERLAY 2: Broadcast Station Bug + Live Indicator (Top-Left)
        if (overlays[2]) {
          ctx.save();
          ctx.fillStyle = isStreaming ? '#dc2626' : '#0284c7';
          ctx.fillRect(16, 16, 62, 26);
          ctx.fillStyle = '#ffffff';
          ctx.font = '700 12px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(isStreaming ? '● LIVE' : 'STUDIO', 47, 33);

          ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
          ctx.fillRect(78, 16, 84, 26);
          ctx.fillStyle = '#f8fafc';
          ctx.font = '700 12px "Be Vietnam Pro", sans-serif';
          ctx.fillText(gtTitle.stationBug || 'DNU TV', 120, 33);

          // Real Clock
          const clockStr = new Date().toTimeString().slice(0, 8);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
          ctx.fillRect(162, 16, 72, 26);
          ctx.fillStyle = '#38bdf8';
          ctx.font = '600 11px "JetBrains Mono", monospace';
          ctx.fillText(clockStr, 198, 33);
          ctx.restore();
        }

        // OVERLAY 1: Broadcast Lower-Third News Title Bar
        if (overlays[1]) {
          const ltY = overlays[4] ? h - 88 : h - 64;
          ctx.save();
          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          ctx.fillRect(20, ltY, w - 40, 52);
          ctx.fillStyle = '#0284c7';
          ctx.fillRect(20, ltY, 6, 52);

          ctx.fillStyle = '#ffffff';
          ctx.font = '700 15px "Be Vietnam Pro", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(gtTitle.headline.slice(0, 62), 36, ltY + 22);

          ctx.fillStyle = '#93c5fd';
          ctx.font = '500 12px "Be Vietnam Pro", sans-serif';
          ctx.fillText(gtTitle.subline.slice(0, 80), 36, ltY + 42);
          ctx.restore();
        }

        // OVERLAY 4: Bottom Scrolling Breaking News Ticker Crawl
        if (overlays[4]) {
          ctx.save();
          ctx.fillStyle = '#b91c1c';
          ctx.fillRect(0, h - 28, w, 28);
          ctx.fillStyle = '#ffffff';
          ctx.font = '600 12px "Be Vietnam Pro", sans-serif';
          ctx.textAlign = 'left';
          const text = gtTitle.ticker || 'DNU LIVE BROADCAST';
          const tw = Math.max(400, ctx.measureText(text).width);
          const scrollX = w - ((now * 0.085) % (tw + w));
          ctx.fillText(text, scrollX, h - 10);
          ctx.restore();
        }

        // FTB (Fade To Black)
        if (ftbActive) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.96)';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#ef4444';
          ctx.font = '700 16px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('FTB — FADE TO BLACK ACTIVE', w / 2, h / 2);
        }

        ctx.restore();
      }

      rafRef.current = requestAnimationFrame(render);
    };

    rafRef.current = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafRef.current);
  }, [drawSource, previewId, programId, tBar, transitionType, overlays, pipInputId, gtTitle, isStreaming, ftbActive]);

  // Instant Hard CUT (Swap Preview <-> Program)
  const handleCut = () => {
    const oldPgm = programId;
    setProgramId(previewId);
    setPreviewId(oldPgm);
    setTBar(0);
    onNotify?.('CUT — Đã chuyển nguồn sang Program Live!');
  };

  // Smooth Auto Transition (Fade / Wipe / Slide / Zoom)
  const triggerTransition = (type) => {
    setTransitionType(type);
    cancelAnimationFrame(transitionAnimRef.current);
    const start = performance.now();
    const duration = transitionMs;

    const step = (now) => {
      const progress = Math.min(1, (now - start) / duration);
      setTBar(progress);
      if (progress < 1) {
        transitionAnimRef.current = requestAnimationFrame(step);
      } else {
        // Complete swap at 1.0
        setProgramId((prevPgm) => {
          setPreviewId(prevPgm);
          return previewId;
        });
        setTBar(0);
      }
    };
    transitionAnimRef.current = requestAnimationFrame(step);
  };

  // Manual T-Bar drag release completion
  const handleTBarChange = (val) => {
    const num = Number(val);
    if (num >= 0.99) {
      const oldPgm = programId;
      setProgramId(previewId);
      setPreviewId(oldPgm);
      setTBar(0);
    } else {
      setTBar(num);
    }
  };

  const toggleOverlay = (chNum, sourceIdForPip = null) => {
    if (chNum === 3 && sourceIdForPip) {
      setPipInputId(sourceIdForPip);
    }
    setOverlays((prev) => ({ ...prev, [chNum]: !prev[chNum] }));
  };

  // Connect Real Browser Webcam to Input 2
  const handleConnectWebcam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      if (webcamVideoRef.current) {
        webcamVideoRef.current.srcObject = stream;
        webcamVideoRef.current.play();
      }
      setWebcamActive(true);
      setPreviewId('inp-2');
      onNotify?.('Đã kết nối Webcam thật vào Input 2 (Preview)!');
    } catch {
      onNotify?.('Trình duyệt chưa cấp quyền Webcam hoặc không tìm thấy Camera.');
    }
  };

  // Connect Real Browser Screen Share to Input 3
  const handleConnectScreen = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      if (screenVideoRef.current) {
        screenVideoRef.current.srcObject = stream;
        screenVideoRef.current.play();
      }
      setScreenActive(true);
      setPreviewId('inp-3');
      onNotify?.('Đã kết nối Màn hình trình chiếu vào Input 3 (Preview)!');
    } catch {
      onNotify?.('Đã hủy chọn màn hình chia sẻ.');
    }
  };

  // Upload Video file to Input 4 (Media Deck)
  const handleUploadMediaClip = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setMediaVideoUrl(url);
    setPreviewId('inp-4');
    setTimeout(() => {
      mediaVideoRef.current?.play().catch(() => {});
    }, 100);
    onNotify?.(`Đã nạp video "${file.name}" vào Input 4 (Media Deck)!`);
  };

  // Add Custom Image Input to Rack
  const handleAddImageInput = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      const newNum = inputs.length + 1;
      const newInp = {
        id: `inp-custom-${Date.now()}`,
        num: newNum,
        name: `IMG ${newNum} — ${file.name.slice(0, 14)}`,
        type: 'image',
        imgElement: img,
        desc: 'Hình ảnh / Slide tùy chỉnh'
      };
      setInputs((prev) => [...prev, newInp]);
      setPreviewId(newInp.id);
      onNotify?.(`Đã thêm Input ${newNum} (${file.name}) vào bàn trộn vMix!`);
    };
    img.src = url;
  };

  // Real Broadcast Program Recording (.WEBM)
  const handleToggleRecord = () => {
    if (isRecording) {
      if (recorderRef.current && recorderRef.current.state === 'recording') {
        recorderRef.current.stop();
      }
      setIsRecording(false);
      return;
    }

    const pgm = programCanvasRef.current;
    if (!pgm) return;
    try {
      const stream = pgm.captureStream(30);
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
      recChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const blob = new Blob(recChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedUrl(url);
        const a = document.createElement('a');
        a.href = url;
        a.download = `dnu-vmix-broadcast-${Date.now()}.webm`;
        a.click();
        onNotify?.('Đã dừng ghi hình và tải xuống file phát sóng .WEBM!');
      };
      recorderRef.current = rec;
      rec.start();
      setIsRecording(true);
      onNotify?.('🔴 Bắt đầu ghi hình luồng Program Output (30fps WebM)...');
    } catch {
      onNotify?.('Trình duyệt không hỗ trợ MediaRecorder WebM.');
    }
  };

  const handleFullscreenProgram = () => {
    const pgm = programCanvasRef.current;
    if (pgm?.requestFullscreen) {
      pgm.requestFullscreen();
    }
  };

  const pgmName = inputs.find((i) => i.id === programId)?.name || 'Input 1';
  const pvwName = inputs.find((i) => i.id === previewId)?.name || 'Input 2';

  return (
    <div className="vmix-shell">
      {/* Hidden Live Media Feeds */}
      <video ref={webcamVideoRef} className="hidden-source-video" muted playsInline />
      <video ref={screenVideoRef} className="hidden-source-video" muted playsInline />
      {mediaVideoUrl && (
        <video ref={mediaVideoRef} src={mediaVideoUrl} className="hidden-source-video" loop muted playsInline />
      )}

      {/* 1. VMIX TOP BROADCAST CONTROL BAR */}
      <div className="vmix-topbar">
        <div className="vmix-brand">
          <span className="vmix-logo-badge">vMix</span>
          <div>
            <strong>DNU Live Production Switcher</strong>
            <span className="vmix-status-telemetry">
              1280×720p30 • {isStreaming ? '6000 kbps LIVE' : 'STANDBY'} •{' '}
              {(isStreaming || isRecording) ? formatElapsed(elapsedSec) : '00:00:00'}
            </span>
          </div>
        </div>

        <div className="vmix-top-controls">
          <button
            type="button"
            className={`vmix-btn ${isRecording ? 'vmix-btn-rec-active' : 'vmix-btn-dark'}`}
            onClick={handleToggleRecord}
          >
            {isRecording ? <Square size={14} /> : <Circle size={14} />}
            <span>{isRecording ? 'Stop Record' : 'Record (.WEBM)'}</span>
          </button>

          <button
            type="button"
            className={`vmix-btn ${isStreaming ? 'vmix-btn-live-active' : 'vmix-btn-dark'}`}
            onClick={() => {
              setIsStreaming(!isStreaming);
              onNotify?.(!isStreaming ? '🔴 ON AIR: Đã bật chế độ phát sóng trực tiếp!' : 'Đã tắt phát sóng trực tiếp.');
            }}
          >
            <Radio size={14} />
            <span>{isStreaming ? 'ON AIR (LIVE)' : 'Stream'}</span>
          </button>

          <button type="button" className="vmix-btn vmix-btn-dark" onClick={handleFullscreenProgram}>
            <Maximize2 size={14} />
            <span>Fullscreen</span>
          </button>

          <button type="button" className="vmix-btn vmix-btn-dark" onClick={handleConnectWebcam}>
            <Camera size={14} />
            <span>Bật Webcam</span>
          </button>

          <button type="button" className="vmix-btn vmix-btn-dark" onClick={handleConnectScreen}>
            <MonitorPlay size={14} />
            <span>Share Screen</span>
          </button>

          <label className="vmix-btn vmix-btn-accent cursor-pointer">
            <Plus size={14} />
            <span>Add Image</span>
            <input type="file" accept="image/*" hidden onChange={handleAddImageInput} />
          </label>
        </div>
      </div>

      {/* 2. DUAL MONITOR BAY: PREVIEW (GREEN) | TRANSITION T-BAR | PROGRAM (RED) */}
      <div className="vmix-monitors-row">
        {/* PREVIEW MONITOR (GREEN TALLY) */}
        <div className="vmix-monitor-card preview-tally">
          <div className="vmix-monitor-header pvw">
            <span>PREVIEW (NEXT)</span>
            <strong className="mono-text">{pvwName}</strong>
          </div>
          <div className="vmix-monitor-screen">
            <canvas ref={previewCanvasRef} width={640} height={360} className="vmix-canvas" />
          </div>
        </div>

        {/* CENTER TRANSITION SWITCHER & T-BAR FADER */}
        <div className="vmix-transition-column">
          <button type="button" className="vmix-trans-btn cut-btn" onClick={handleCut}>
            Cut
          </button>
          <button type="button" className="vmix-trans-btn" onClick={() => triggerTransition('fade')}>
            Fade
          </button>
          <button type="button" className="vmix-trans-btn" onClick={() => triggerTransition('wipe')}>
            Wipe
          </button>
          <button type="button" className="vmix-trans-btn" onClick={() => triggerTransition('slide')}>
            Slide
          </button>
          <button type="button" className="vmix-trans-btn" onClick={() => triggerTransition('zoom')}>
            Zoom
          </button>

          {/* Transition Speed Selector */}
          <select
            className="vmix-speed-select"
            value={transitionMs}
            onChange={(e) => setTransitionMs(Number(e.target.value))}
            aria-label="Thời gian chuyển cảnh"
          >
            <option value={300}>300ms</option>
            <option value={500}>500ms</option>
            <option value={1000}>1000ms</option>
          </select>

          {/* Hardware-style Manual T-Bar Fader */}
          <div className="vmix-tbar-box" title="Kéo thanh T-Bar để trộn hình thủ công từ Preview sang Program">
            <span className="vmix-tbar-label">T-BAR</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={tBar}
              onChange={(e) => handleTBarChange(e.target.value)}
              className="vmix-tbar-slider"
            />
          </div>

          <button
            type="button"
            className={`vmix-trans-btn ftb-btn ${ftbActive ? 'active' : ''}`}
            onClick={() => setFtbActive(!ftbActive)}
            title="Fade To Black (Tắt đen màn hình khẩn cấp)"
          >
            FTB
          </button>
        </div>

        {/* PROGRAM OUTPUT MONITOR (RED TALLY) */}
        <div className="vmix-monitor-card program-tally">
          <div className="vmix-monitor-header pgm">
            <span>PROGRAM (LIVE OUTPUT)</span>
            <strong className="mono-text">{pgmName}</strong>
          </div>
          <div className="vmix-monitor-screen">
            <canvas ref={programCanvasRef} width={640} height={360} className="vmix-canvas" />
          </div>
        </div>
      </div>

      {/* 3. BOTTOM WORKSPACE: INPUT SWITCHER RACK (LEFT) + MIXER & GT TITLES (RIGHT) */}
      <div className="vmix-lower-dock">
        {/* LEFT: INPUT RACK WITH TALLY & 1-2-3-4 OVERLAY BUTTONS */}
        <div className="vmix-input-bay">
          <div className="vmix-section-head">
            <span>INPUTS RACK ({inputs.length} nguồn) — Click để đưa lên Preview (Xanh) • Quick Cut để lên Sóng (Đỏ)</span>
            <label className="vmix-mini-upload cursor-pointer">
              <Upload size={13} /> Nạp Video vào Input 4
              <input type="file" accept="video/*" hidden onChange={handleUploadMediaClip} />
            </label>
          </div>

          <div className="vmix-inputs-grid">
            {inputs.map((inp) => {
              const isPgm = inp.id === programId;
              const isPvw = inp.id === previewId;

              return (
                <div
                  key={inp.id}
                  className={`vmix-input-card ${isPgm ? 'is-pgm' : isPvw ? 'is-pvw' : ''}`}
                >
                  <div
                    className="vmix-input-header"
                    onClick={() => setPreviewId(inp.id)}
                    role="button"
                    tabIndex={0}
                  >
                    <span className="vmix-inp-num">{inp.num}</span>
                    <span className="vmix-inp-name">{inp.name}</span>
                    {isPgm && <span className="tally-pill pgm">LIVE</span>}
                    {isPvw && !isPgm && <span className="tally-pill pvw">PVW</span>}
                  </div>

                  <div
                    className="vmix-input-thumb"
                    onClick={() => setPreviewId(inp.id)}
                    onDoubleClick={() => {
                      setProgramId(inp.id);
                      onNotify?.(`Quick Cut: Đã đưa ${inp.name} lên sóng Program!`);
                    }}
                  >
                    <span className="vmix-thumb-desc">{inp.desc}</span>
                    {inp.type === 'chroma' && (
                      <button
                        type="button"
                        className={`vmix-chroma-chip ${chromaEnabled ? 'on' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setChromaEnabled(!chromaEnabled);
                        }}
                      >
                        Chroma Key: {chromaEnabled ? 'ON' : 'OFF'}
                      </button>
                    )}
                  </div>

                  {/* Classic vMix Bottom Input Strip: Quick Cut + Overlay 1 2 3 4 */}
                  <div className="vmix-input-footer">
                    <button
                      type="button"
                      className="vmix-inp-action"
                      onClick={() => {
                        setProgramId(inp.id);
                        onNotify?.(`Đã chuyển ${inp.name} lên Program!`);
                      }}
                    >
                      Cut
                    </button>
                    <div className="vmix-ovl-group">
                      {[1, 2, 3, 4].map((ovlNum) => {
                        const isPipThis = ovlNum === 3 && overlays[3] && pipInputId === inp.id;
                        const isActive = ovlNum === 3 ? isPipThis : overlays[ovlNum];
                        return (
                          <button
                            key={ovlNum}
                            type="button"
                            className={`vmix-ovl-btn ${isActive ? 'active' : ''}`}
                            title={
                              ovlNum === 1
                                ? 'Overlay 1: Lower-Third Tiêu đề'
                                : ovlNum === 2
                                ? 'Overlay 2: Logo LIVE & Đồng hồ'
                                : ovlNum === 3
                                ? `Overlay 3: Đưa ${inp.name} thành khung nhỏ PiP`
                                : 'Overlay 4: Chữ chạy Breaking News'
                            }
                            onClick={() => toggleOverlay(ovlNum, inp.id)}
                          >
                            {ovlNum}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT: VMIX AUDIO MIXER & GT TITLE OVERLAY CONTROL */}
        <div className="vmix-right-console">
          <div className="vmix-console-tabs">
            <button
              type="button"
              className={`vmix-ctab ${dockTab === 'titles' ? 'active' : ''}`}
              onClick={() => setDockTab('titles')}
            >
              <Type size={14} /> Overlays & GT Titles
            </button>
            <button
              type="button"
              className={`vmix-ctab ${dockTab === 'mixer' ? 'active' : ''}`}
              onClick={() => setDockTab('mixer')}
            >
              <Volume2 size={14} /> Audio Mixer
            </button>
          </div>

          {dockTab === 'titles' ? (
            <div className="vmix-titles-panel">
              <div className="vmix-ovl-toggles">
                {[
                  { n: 1, label: '1: Lower-Third' },
                  { n: 2, label: '2: LIVE Bug' },
                  { n: 3, label: '3: PiP Góc Phải' },
                  { n: 4, label: '4: Ticker Chạy Chữ' }
                ].map((o) => (
                  <button
                    key={o.n}
                    type="button"
                    className={`vmix-ovl-pill ${overlays[o.n] ? 'active' : ''}`}
                    onClick={() => toggleOverlay(o.n)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>

              <div className="vmix-field">
                <label>Tiêu đề chính (Overlay 1 — Lower-Third)</label>
                <input
                  type="text"
                  value={gtTitle.headline}
                  onChange={(e) => setGtTitle({ ...gtTitle, headline: e.target.value })}
                />
              </div>

              <div className="vmix-field">
                <label>Dòng phụ / Chức danh khách mời</label>
                <input
                  type="text"
                  value={gtTitle.subline}
                  onChange={(e) => setGtTitle({ ...gtTitle, subline: e.target.value })}
                />
              </div>

              <div className="vmix-field">
                <label>Tên Kênh / Logo Bug (Overlay 2)</label>
                <input
                  type="text"
                  value={gtTitle.stationBug}
                  onChange={(e) => setGtTitle({ ...gtTitle, stationBug: e.target.value })}
                />
              </div>

              <div className="vmix-field">
                <label>Nội dung chữ chạy (Overlay 4 — News Ticker)</label>
                <textarea
                  rows={2}
                  value={gtTitle.ticker}
                  onChange={(e) => setGtTitle({ ...gtTitle, ticker: e.target.value })}
                />
              </div>
            </div>
          ) : (
            <div className="vmix-mixer-panel">
              {mixer.map((ch) => (
                <div key={ch.id} className="vmix-mixer-strip">
                  <div className="vmix-vu-bar-wrap">
                    <div className="vmix-vu-bar-fill" style={{ height: `${ch.level}%` }} />
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={ch.vol}
                    className="vmix-fader-range"
                    onChange={(e) =>
                      setMixer((prev) =>
                        prev.map((c) => (c.id === ch.id ? { ...c, vol: Number(e.target.value) } : c))
                      )
                    }
                  />
                  <span className="vmix-mixer-pct">{ch.vol}%</span>
                  <button
                    type="button"
                    className={`vmix-mute-btn ${ch.muted ? 'muted' : ''}`}
                    onClick={() =>
                      setMixer((prev) =>
                        prev.map((c) => (c.id === ch.id ? { ...c, muted: !c.muted } : c))
                      )
                    }
                  >
                    {ch.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                  </button>
                  <strong className="vmix-mixer-lbl">{ch.name}</strong>
                </div>
              ))}
            </div>
          )}

          {recordedUrl && (
            <div className="vmix-rec-done">
              <CheckCircle2 size={15} className="text-ok" />
              <span>File phát sóng đã sẵn sàng!</span>
              <a href={recordedUrl} download="dnu-vmix-broadcast.webm" className="vmix-btn vmix-btn-accent">
                <Download size={13} /> Tải .WEBM
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
