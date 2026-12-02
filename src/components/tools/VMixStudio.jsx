import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Plus, Upload, Camera, MonitorPlay, Film, Image as ImageIcon,
  Volume2, VolumeX, Play, Pause, RotateCcw, Repeat, X,
  Maximize2, Circle, Square, Radio, Layers, Trash2, FolderPlus
} from 'lucide-react';

function formatClock(sec) {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function createBlankInput(num) {
  return {
    id: `vmix-slot-${num}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    num,
    name: `Blank ${num}`,
    kind: 'blank', // 'blank' | 'video' | 'image' | 'webcam' | 'screen'
    isBlank: true,
    mediaUrl: null,
    imgEl: null,
    videoEl: null,
    stream: null,
    playing: true,
    loop: true,
    muted: false,
    volume: 100
  };
}

export function VMixStudio({ onNotify }) {
  const previewCanvasRef = useRef(null);
  const programCanvasRef = useRef(null);
  const thumbCanvasMapRef = useRef({});
  const fullscreenWinRef = useRef(null);
  const recorderRef = useRef(null);
  const recChunksRef = useRef([]);
  const rafRef = useRef(null);
  const transAnimRef = useRef(null);
  const fileInputRef = useRef(null);

  // EXACTLY 2 DEFAULT BLANK (PURE BLACK) INPUTS — vMix 26 clean startup
  const [inputs, setInputs] = useState(() => [
    createBlankInput(1),
    createBlankInput(2)
  ]);

  const [programId, setProgramId] = useState(null);
  const [previewId, setPreviewId] = useState(null);

  // Initialize Program = Input 1, Preview = Input 2 once on mount
  useEffect(() => {
    setProgramId((prev) => prev || inputs[0]?.id);
    setPreviewId((prev) => prev || inputs[1]?.id);
  }, []);

  // Transition & T-Bar state
  const [tBar, setTBar] = useState(0); // 0 = Program, 1 = Preview
  const [transType, setTransType] = useState('fade'); // 'fade' | 'wipe' | 'slide' | 'zoom'
  const [transDuration, setTransDuration] = useState(500);
  const [ftbActive, setFtbActive] = useState(false);

  // vMix 26 4 Overlay Channels (stores inputId assigned to Overlay 1, 2, 3, 4; all OFF/null by default -> pure black!)
  const [overlayChannels, setOverlayChannels] = useState({
    1: null,
    2: null,
    3: null,
    4: null
  });

  // Output states
  const [isFullscreenOpen, setIsFullscreenOpen] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState('');

  // Drag-and-drop highlight states
  const [isDraggingGlobal, setIsDraggingGlobal] = useState(false);
  const [dragOverSlotId, setDragOverSlotId] = useState(null);

  // Add Input Modal/Menu toggle
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [targetSlotForUpload, setTargetSlotForUpload] = useState(null);

  // Master Audio Mixer state
  const [masterVol, setMasterVol] = useState(100);
  const [masterMuted, setMasterMuted] = useState(false);
  const [masterMeter, setMasterMeter] = useState({ l: 0, r: 0 });

  // Clean up streams and fullscreen popup on unmount
  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      cancelAnimationFrame(transAnimRef.current);
      if (fullscreenWinRef.current && !fullscreenWinRef.current.closed) {
        fullscreenWinRef.current.close();
      }
    };
  }, []);

  // Poll fullscreen popup closed state
  useEffect(() => {
    if (!isFullscreenOpen) return;
    const iv = setInterval(() => {
      if (!fullscreenWinRef.current || fullscreenWinRef.current.closed) {
        setIsFullscreenOpen(false);
      }
    }, 500);
    return () => clearInterval(iv);
  }, [isFullscreenOpen]);

  // Stream / Record timer
  useEffect(() => {
    let iv;
    if (isRecording || isStreaming) {
      iv = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    } else {
      setElapsedSec(0);
    }
    return () => clearInterval(iv);
  }, [isRecording, isStreaming]);

  // Render a single Input onto any Canvas 2D Context (PURE BLACK when Blank!)
  const renderInputToCtx = useCallback((ctx, inputObj, w, h) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    if (!inputObj || inputObj.isBlank || inputObj.kind === 'blank') {
      return;
    }

    if (inputObj.kind === 'image' && inputObj.imgEl && inputObj.imgEl.complete) {
      // Aspect-ratio preserving fit (letterbox/pillarbox on black like vMix 26)
      const iw = inputObj.imgEl.naturalWidth || w;
      const ih = inputObj.imgEl.naturalHeight || h;
      const scale = Math.min(w / iw, h / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(inputObj.imgEl, (w - dw) / 2, (h - dh) / 2, dw, dh);
      return;
    }

    if (
      (inputObj.kind === 'video' || inputObj.kind === 'webcam' || inputObj.kind === 'screen') &&
      inputObj.videoEl &&
      inputObj.videoEl.readyState >= 2
    ) {
      const vw = inputObj.videoEl.videoWidth || w;
      const vh = inputObj.videoEl.videoHeight || h;
      const scale = Math.min(w / vw, h / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      ctx.drawImage(inputObj.videoEl, (w - dw) / 2, (h - dh) / 2, dw, dh);
    }
  }, []);

  // Main 30/60fps Compositor Loop: Renders Preview, Program (with Transitions + 4 Overlays + FTB), and Live Input Thumbnails
  useEffect(() => {
    const offA = document.createElement('canvas');
    const offB = document.createElement('canvas');
    offA.width = 1280;
    offA.height = 720;
    offB.width = 1280;
    offB.height = 720;
    const ctxA = offA.getContext('2d');
    const ctxB = offB.getContext('2d');

    let frameTick = 0;

    const loop = () => {
      frameTick++;
      const pgmObj = inputs.find((i) => i.id === programId) || inputs[0];
      const pvwObj = inputs.find((i) => i.id === previewId) || inputs[1] || inputs[0];

      // 1. Render PREVIEW Monitor
      const pvwC = previewCanvasRef.current;
      if (pvwC) {
        const pCtx = pvwC.getContext('2d');
        renderInputToCtx(pCtx, pvwObj, pvwC.width, pvwC.height);
      }

      // 2. Render PROGRAM Output Monitor (1280x720 Full HD Canvas -> feeds Fullscreen Tab & Recorder!)
      const pgmC = programCanvasRef.current;
      if (pgmC) {
        const ctx = pgmC.getContext('2d');
        const w = pgmC.width;
        const h = pgmC.height;

        ctx.save();
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);

        if (tBar <= 0.001) {
          renderInputToCtx(ctx, pgmObj, w, h);
        } else if (tBar >= 0.999) {
          renderInputToCtx(ctx, pvwObj, w, h);
        } else {
          renderInputToCtx(ctxA, pgmObj, 1280, 720);
          renderInputToCtx(ctxB, pvwObj, 1280, 720);

          if (transType === 'fade') {
            ctx.drawImage(offA, 0, 0, w, h);
            ctx.globalAlpha = tBar;
            ctx.drawImage(offB, 0, 0, w, h);
            ctx.globalAlpha = 1;
          } else if (transType === 'wipe') {
            ctx.drawImage(offA, 0, 0, w, h);
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, w * tBar, h);
            ctx.clip();
            ctx.drawImage(offB, 0, 0, w, h);
            ctx.restore();
          } else if (transType === 'slide') {
            const dx = w * tBar;
            ctx.drawImage(offA, -dx, 0, w, h);
            ctx.drawImage(offB, w - dx, 0, w, h);
          } else if (transType === 'zoom') {
            ctx.drawImage(offA, 0, 0, w, h);
            ctx.globalAlpha = tBar;
            const zw = w * (0.35 + 0.65 * tBar);
            const zh = h * (0.35 + 0.65 * tBar);
            ctx.drawImage(offB, (w - zw) / 2, (h - zh) / 2, zw, zh);
            ctx.globalAlpha = 1;
          }
        }

        // Composite Overlay Channels 1, 2, 3, 4 on top of Program Output
        // Overlay 1 & 2 = Fullscreen alpha overlay (great for PNG graphics/logos/lower thirds)
        // Overlay 3 = Picture-in-Picture Top-Right
        // Overlay 4 = Picture-in-Picture Bottom-Right
        [1, 2, 3, 4].forEach((ch) => {
          const ovlId = overlayChannels[ch];
          if (!ovlId) return;
          const ovlInput = inputs.find((i) => i.id === ovlId);
          if (!ovlInput || ovlInput.isBlank) return;

          if (ch === 1 || ch === 2) {
            // Draw directly with transparency preserved for PNG images or video overlay
            if (ovlInput.kind === 'image' && ovlInput.imgEl && ovlInput.imgEl.complete) {
              const iw = ovlInput.imgEl.naturalWidth || w;
              const ih = ovlInput.imgEl.naturalHeight || h;
              const sc = Math.min(w / iw, h / ih);
              ctx.drawImage(ovlInput.imgEl, (w - iw * sc) / 2, (h - ih * sc) / 2, iw * sc, ih * sc);
            } else if (ovlInput.videoEl && ovlInput.videoEl.readyState >= 2) {
              ctx.drawImage(ovlInput.videoEl, 0, 0, w, h);
            }
          } else {
            // PiP box for Overlay 3 (Top-Right) & Overlay 4 (Bottom-Right)
            const pipW = w * 0.3;
            const pipH = h * 0.3;
            const pipX = w - pipW - 24;
            const pipY = ch === 3 ? 24 : h - pipH - 24;
            renderInputToCtx(ctxB, ovlInput, 1280, 720);
            ctx.save();
            ctx.drawImage(offB, pipX, pipY, pipW, pipH);
            ctx.strokeStyle = 'rgba(255,255,255,0.45)';
            ctx.lineWidth = 2;
            ctx.strokeRect(pipX, pipY, pipW, pipH);
            ctx.restore();
          }
        });

        // FTB (Fade To Black)
        if (ftbActive) {
          ctx.fillStyle = '#000000';
          ctx.fillRect(0, 0, w, h);
        }

        ctx.restore();
      }

      // 3. Update miniature live thumbnails on Input cards (every 3rd frame for smooth performance)
      if (frameTick % 3 === 0) {
        inputs.forEach((inp) => {
          const tc = thumbCanvasMapRef.current[inp.id];
          if (tc) {
            const tCtx = tc.getContext('2d');
            renderInputToCtx(tCtx, inp, tc.width, tc.height);
          }
        });

        // Update Master Audio VU bar based on whether active Program video is playing & unmuted
        const activeSound =
          !ftbActive &&
          !masterMuted &&
          masterVol > 0 &&
          pgmObj &&
          pgmObj.kind === 'video' &&
          pgmObj.playing &&
          !pgmObj.muted &&
          pgmObj.volume > 0;

        if (activeSound) {
          const mult = (masterVol / 100) * (pgmObj.volume / 100);
          setMasterMeter({
            l: Math.min(96, Math.round((40 + Math.random() * 48) * mult)),
            r: Math.min(96, Math.round((38 + Math.random() * 48) * mult))
          });
        } else {
          setMasterMeter({ l: 0, r: 0 });
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [inputs, programId, previewId, tBar, transType, overlayChannels, ftbActive, masterMuted, masterVol, renderInputToCtx]);

  // Sync HTMLVideoElement audio volumes with Mixer & Program active status
  useEffect(() => {
    inputs.forEach((inp) => {
      if (inp.videoEl) {
        const isLivePgm = inp.id === programId || Object.values(overlayChannels).includes(inp.id);
        const shouldMute = !isLivePgm || ftbActive || masterMuted || inp.muted;
        inp.videoEl.muted = shouldMute;
        inp.videoEl.volume = Math.max(0, Math.min(1, (masterVol / 100) * (inp.volume / 100)));
      }
    });
  }, [inputs, programId, overlayChannels, ftbActive, masterMuted, masterVol]);

  // SMART INPUT INSERTION LOGIC (Exact user spec!):
  // 1. If specific targetSlotId provided -> replace that slot.
  // 2. Otherwise -> find first Blank input among existing slots (Input 1 -> Input 2) and replace it!
  // 3. If NO blank inputs remain -> append a brand-new Input (Input 3, 4, 5...)!
  const attachMediaPayload = useCallback((payload, specificSlotId = null) => {
    setInputs((prev) => {
      const next = [...prev];
      let targetIdx = -1;

      if (specificSlotId) {
        targetIdx = next.findIndex((i) => i.id === specificSlotId);
      } else {
        targetIdx = next.findIndex((i) => i.isBlank);
      }

      if (targetIdx !== -1) {
        // Clean up old media in replaced slot
        const old = next[targetIdx];
        if (old.stream) old.stream.getTracks().forEach((t) => t.stop());
        if (old.videoEl) {
          old.videoEl.pause();
          old.videoEl.src = '';
        }
        next[targetIdx] = {
          ...old,
          ...payload,
          num: old.num,
          isBlank: false
        };
        return next;
      }

      // All default blank inputs are filled -> create a new Input!
      const nextNum = next.length + 1;
      const created = {
        id: `vmix-inp-${nextNum}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        num: nextNum,
        playing: true,
        loop: true,
        muted: false,
        volume: 100,
        isBlank: false,
        ...payload
      };
      return [...next, created];
    });
  }, []);

  // Process uploaded or dragged files (Images & Videos)
  const handleFilesAdded = useCallback(
    (fileList, specificSlotId = null) => {
      const files = Array.from(fileList || []);
      if (files.length === 0) return;

      files.forEach((file, fileIdx) => {
        const slotTarget = fileIdx === 0 ? specificSlotId : null;
        const url = URL.createObjectURL(file);

        if (file.type.startsWith('image/')) {
          const img = new window.Image();
          img.onload = () => {
            attachMediaPayload(
              {
                name: file.name,
                kind: 'image',
                mediaUrl: url,
                imgEl: img,
                videoEl: null,
                stream: null
              },
              slotTarget
            );
            onNotify?.(`Đã nạp ảnh "${file.name}" vào Input!`);
          };
          img.src = url;
        } else if (file.type.startsWith('video/')) {
          const vid = document.createElement('video');
          vid.src = url;
          vid.loop = true;
          vid.muted = true;
          vid.playsInline = true;
          vid.crossOrigin = 'anonymous';
          vid.play().catch(() => {});

          attachMediaPayload(
            {
              name: file.name,
              kind: 'video',
              mediaUrl: url,
              imgEl: null,
              videoEl: vid,
              stream: null,
              playing: true,
              loop: true
            },
            slotTarget
          );
          onNotify?.(`Đã nạp video "${file.name}" vào Input!`);
        } else {
          onNotify?.(`Định dạng "${file.name}" chưa hỗ trợ. Vui lòng chọn file Video (MP4/WebM) hoặc Ảnh (PNG/JPG/WEBP).`);
        }
      });
    },
    [attachMediaPayload, onNotify]
  );

  // Add Live Webcam Input
  const handleAddWebcam = async () => {
    setShowAddMenu(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      const vid = document.createElement('video');
      vid.srcObject = stream;
      vid.muted = true;
      vid.playsInline = true;
      await vid.play();
      attachMediaPayload({
        name: 'Camera (Webcam)',
        kind: 'webcam',
        videoEl: vid,
        stream,
        imgEl: null
      });
      onNotify?.('Đã thêm Camera Webcam vào Input!');
    } catch {
      onNotify?.('Không thể truy cập Webcam (chưa cấp quyền hoặc không có Camera).');
    }
  };

  // Add Screen Capture Input
  const handleAddScreenCapture = async () => {
    setShowAddMenu(false);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const vid = document.createElement('video');
      vid.srcObject = stream;
      vid.muted = true;
      vid.playsInline = true;
      await vid.play();
      attachMediaPayload({
        name: 'Desktop Capture',
        kind: 'screen',
        videoEl: vid,
        stream,
        imgEl: null
      });
      onNotify?.('Đã thêm nguồn chia sẻ Màn hình vào Input!');
    } catch {
      onNotify?.('Đã hủy chọn màn hình chia sẻ.');
    }
  };

  // Add Blank Black Input manually
  const handleAddBlankSlot = () => {
    setShowAddMenu(false);
    setInputs((prev) => [...prev, createBlankInput(prev.length + 1)]);
  };

  // Remove or Reset Input Slot
  const handleRemoveInput = (inp) => {
    if (inp.stream) inp.stream.getTracks().forEach((t) => t.stop());
    if (inp.videoEl) {
      inp.videoEl.pause();
      inp.videoEl.src = '';
    }

    // Clear overlay references
    setOverlayChannels((prev) => {
      const copy = { ...prev };
      [1, 2, 3, 4].forEach((k) => {
        if (copy[k] === inp.id) copy[k] = null;
      });
      return copy;
    });

    setInputs((prev) => {
      // Keep minimum 2 slots (if <= 2 slots, reset this slot back to Blank Black!)
      if (prev.length <= 2) {
        return prev.map((item) =>
          item.id === inp.id ? { ...createBlankInput(item.num), id: item.id } : item
        );
      }
      const filtered = prev
        .filter((item) => item.id !== inp.id)
        .map((item, idx) => ({ ...item, num: idx + 1 }));

      if (programId === inp.id) setProgramId(filtered[0]?.id || null);
      if (previewId === inp.id) setPreviewId(filtered[1]?.id || filtered[0]?.id || null);
      return filtered;
    });
  };

  // Toggle Play/Pause or Restart for a video input
  const toggleInputPlay = (inpId) => {
    setInputs((prev) =>
      prev.map((inp) => {
        if (inp.id !== inpId || !inp.videoEl) return inp;
        if (inp.playing) {
          inp.videoEl.pause();
          return { ...inp, playing: false };
        }
        inp.videoEl.play().catch(() => {});
        return { ...inp, playing: true };
      })
    );
  };

  const restartInputVideo = (inpId) => {
    const found = inputs.find((i) => i.id === inpId);
    if (found?.videoEl) {
      found.videoEl.currentTime = 0;
      found.videoEl.play().catch(() => {});
    }
  };

  const toggleInputLoop = (inpId) => {
    setInputs((prev) =>
      prev.map((inp) => {
        if (inp.id !== inpId) return inp;
        const nextLoop = !inp.loop;
        if (inp.videoEl) inp.videoEl.loop = nextLoop;
        return { ...inp, loop: nextLoop };
      })
    );
  };

  const toggleInputMute = (inpId) => {
    setInputs((prev) =>
      prev.map((inp) => (inp.id === inpId ? { ...inp, muted: !inp.muted } : inp))
    );
  };

  const setInputVolume = (inpId, vol) => {
    setInputs((prev) =>
      prev.map((inp) => (inp.id === inpId ? { ...inp, volume: Number(vol) } : inp))
    );
  };

  // SWITCHER TRANSITIONS
  const handleCut = () => {
    const oldPgm = programId;
    setProgramId(previewId);
    setPreviewId(oldPgm);
    setTBar(0);
  };

  const runAutoTransition = (type) => {
    setTransType(type);
    cancelAnimationFrame(transAnimRef.current);
    const start = performance.now();
    const dur = transDuration;
    const targetPvw = previewId;
    const oldPgm = programId;

    const step = (now) => {
      const p = Math.min(1, (now - start) / dur);
      setTBar(p);
      if (p < 1) {
        transAnimRef.current = requestAnimationFrame(step);
      } else {
        setProgramId(targetPvw);
        setPreviewId(oldPgm);
        setTBar(0);
      }
    };
    transAnimRef.current = requestAnimationFrame(step);
  };

  const handleTBarDrag = (val) => {
    const n = Number(val);
    if (n >= 0.99) {
      const oldPgm = programId;
      setProgramId(previewId);
      setPreviewId(oldPgm);
      setTBar(0);
    } else {
      setTBar(n);
    }
  };

  const toggleOverlaySlot = (chNum, inpId) => {
    setOverlayChannels((prev) => ({
      ...prev,
      [chNum]: prev[chNum] === inpId ? null : inpId
    }));
  };

  // VMIX 26 FULLSCREEN OUTPUT -> OPENS A SEPARATE DEDICATED TAB & ENTERS FULLSCREEN LIVE!
  const handleToggleFullscreenTab = () => {
    if (isFullscreenOpen && fullscreenWinRef.current && !fullscreenWinRef.current.closed) {
      fullscreenWinRef.current.close();
      fullscreenWinRef.current = null;
      setIsFullscreenOpen(false);
      onNotify?.('Đã tắt màn hình Fullscreen Output.');
      return;
    }

    const pgmCanvas = programCanvasRef.current;
    if (!pgmCanvas) return;

    // Open a dedicated new tab/window for Program Output
    const newWin = window.open('', '_blank');
    if (!newWin) {
      onNotify?.('Trình duyệt đã chặn cửa sổ bật lên (Pop-up). Hãy cho phép mở tab mới rồi nhấn lại Fullscreen!');
      return;
    }

    fullscreenWinRef.current = newWin;
    setIsFullscreenOpen(true);

    newWin.document.open();
    newWin.document.write(`<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>vMix 26 — Fullscreen Program Output</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100vw;
      height: 100vh;
      background: #000000;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    video {
      width: 100vw;
      height: 100vh;
      object-fit: contain;
      background: #000000;
      display: block;
    }
    #fs-hint {
      position: fixed;
      top: 18px;
      right: 18px;
      background: rgba(15, 23, 42, 0.85);
      color: #e2e8f0;
      border: 1px solid #334155;
      padding: 8px 14px;
      border-radius: 6px;
      font-size: 13px;
      cursor: pointer;
      z-index: 99;
      transition: opacity 0.25s ease;
    }
    #fs-hint:hover { background: #0284c7; color: #fff; }
  </style>
</head>
<body>
  <video id="vmix-out-video" autoplay muted playsinline></video>
  <button id="fs-hint">⛶ Nhấn vào đây (hoặc phím F) để phóng Fullscreen tuyệt đối</button>
  <script>
    const btn = document.getElementById('fs-hint');
    function goFS() {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        el.requestFullscreen().then(() => { btn.style.display = 'none'; }).catch(() => {});
      }
    }
    btn.addEventListener('click', goFS);
    document.addEventListener('dblclick', goFS);
    document.addEventListener('keydown', (e) => {
      if (e.key.toLowerCase() === 'f') goFS();
    });
    document.addEventListener('fullscreenchange', () => {
      btn.style.display = document.fullscreenElement ? 'none' : 'block';
    });
  </script>
</body>
</html>`);
    newWin.document.close();

    // Attach live 30fps MediaStream from Program Canvas to the separate tab's <video>
    try {
      const liveStream = pgmCanvas.captureStream(30);
      const attachStream = () => {
        const vEl = newWin.document.getElementById('vmix-out-video');
        if (vEl) {
          vEl.srcObject = liveStream;
          vEl.play().catch(() => {});
          // Attempt immediate fullscreen entry inside the new tab
          if (newWin.document.documentElement.requestFullscreen) {
            newWin.document.documentElement.requestFullscreen().catch(() => {});
          }
        }
      };
      setTimeout(attachStream, 80);
    } catch {
      onNotify?.('Không thể gắn luồng video sang tab Fullscreen.');
    }

    onNotify?.('Đã mở Tab Fullscreen Output riêng biệt! Mọi chuyển cảnh ở đây sẽ phát trực tiếp sang tab đó.');
  };

  // RECORD PROGRAM OUTPUT (.WEBM)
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
        a.download = `vmix26-record-${Date.now()}.webm`;
        a.click();
        onNotify?.('Đã lưu bản ghi Program Output (.WEBM)!');
      };
      recorderRef.current = rec;
      rec.start();
      setIsRecording(true);
      onNotify?.('🔴 Bắt đầu ghi hình Program Output (1280×720 30fps)...');
    } catch {
      onNotify?.('Trình duyệt không hỗ trợ ghi WebM.');
    }
  };

  const pgmObj = inputs.find((i) => i.id === programId);
  const pvwObj = inputs.find((i) => i.id === previewId);

  return (
    <div
      className={`vm26-shell ${isDraggingGlobal ? 'dragging-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingGlobal(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setIsDraggingGlobal(false);
          setDragOverSlotId(null);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingGlobal(false);
        setDragOverSlotId(null);
        if (e.dataTransfer?.files?.length) {
          handleFilesAdded(e.dataTransfer.files, null);
        }
      }}
    >
      {/* Hidden File Input for Click-to-Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,image/*"
        multiple
        hidden
        onChange={(e) => {
          handleFilesAdded(e.target.files, targetSlotForUpload);
          setTargetSlotForUpload(null);
          e.target.value = '';
        }}
      />

      {/* 1. VMIX 26 TOP MONITOR BAY: PREVIEW (GREEN) | TRANSITION STRIP & T-BAR | OUTPUT (ORANGE/RED) | MASTER METER */}
      <div className="vm26-top-bay">
        {/* PREVIEW MONITOR (GREEN HEADER) */}
        <div className="vm26-monitor-box">
          <div className="vm26-mon-bar pvw">
            <span className="vm26-mon-num">{pvwObj?.num || 2}</span>
            <span className="vm26-mon-title">{pvwObj?.name || 'Blank 2'}</span>
            <span className="vm26-mon-tag">PREVIEW</span>
          </div>
          <div className="vm26-mon-screen">
            <canvas ref={previewCanvasRef} width={640} height={360} className="vm26-canvas" />
          </div>
        </div>

        {/* CENTER VMIX 26 TRANSITION COLUMN */}
        <div className="vm26-trans-bay">
          <div className="vm26-trans-btns">
            <button type="button" className="vm26-tbtn cut" onClick={handleCut}>
              Cut
            </button>
            <button type="button" className="vm26-tbtn" onClick={() => runAutoTransition('fade')}>
              Fade
            </button>
            <button type="button" className="vm26-tbtn" onClick={() => runAutoTransition('wipe')}>
              Wipe
            </button>
            <button type="button" className="vm26-tbtn" onClick={() => runAutoTransition('slide')}>
              Slide
            </button>
            <button type="button" className="vm26-tbtn" onClick={() => runAutoTransition('zoom')}>
              Zoom
            </button>
            <select
              className="vm26-dur-select"
              value={transDuration}
              onChange={(e) => setTransDuration(Number(e.target.value))}
              aria-label="Thời gian chuyển cảnh"
            >
              <option value={300}>300ms</option>
              <option value={500}>500ms</option>
              <option value={1000}>1000ms</option>
            </select>
            <button
              type="button"
              className={`vm26-tbtn ftb ${ftbActive ? 'active' : ''}`}
              onClick={() => setFtbActive(!ftbActive)}
              title="Fade To Black"
            >
              FTB
            </button>
          </div>

          {/* Vertical T-Bar Hardware Fader */}
          <div className="vm26-tbar-col" title="Kéo T-Bar để trộn hình thủ công từ Preview sang Output">
            <div className="vm26-tbar-track">
              <div className="vm26-tbar-fill" style={{ height: `${tBar * 100}%` }} />
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={tBar}
                onChange={(e) => handleTBarDrag(e.target.value)}
                className="vm26-tbar-vertical"
                aria-label="T-Bar Fader"
              />
            </div>
            <span className="vm26-tbar-lbl">T-BAR</span>
          </div>
        </div>

        {/* PROGRAM / OUTPUT MONITOR (ORANGE-RED HEADER) */}
        <div className="vm26-monitor-box">
          <div className="vm26-mon-bar pgm">
            <span className="vm26-mon-num">{pgmObj?.num || 1}</span>
            <span className="vm26-mon-title">{pgmObj?.name || 'Blank 1'}</span>
            <span className="vm26-mon-tag">OUTPUT</span>
          </div>
          <div className="vm26-mon-screen">
            <canvas ref={programCanvasRef} width={1280} height={720} className="vm26-canvas" />
          </div>
        </div>

        {/* FAR RIGHT: MASTER OUTPUT VU METER */}
        <div className="vm26-master-meter" title="Master Stereo Output Level">
          <div className="vm26-vu-bars">
            <div className="vm26-vu-rail">
              <div className="vm26-vu-seg" style={{ height: `${masterMeter.l}%` }} />
            </div>
            <div className="vm26-vu-rail">
              <div className="vm26-vu-seg" style={{ height: `${masterMeter.r}%` }} />
            </div>
          </div>
          <span className="vm26-vu-lbl">M</span>
        </div>
      </div>

      {/* 2. MIDDLE AREA: INPUTS RACK (LEFT) + VMIX 26 AUDIO MIXER (RIGHT) */}
      <div className="vm26-middle-area">
        {/* INPUTS RACK (Drag & Drop Media Anywhere Here!) */}
        <div className="vm26-inputs-pane">
          <div className="vm26-pane-header">
            <span>
              <strong>All Inputs ({inputs.length})</strong> — Kéo thả file Ảnh / Video trực tiếp vào ô trống hoặc bất kỳ đâu để nạp nguồn
            </span>
            <button
              type="button"
              className="vm26-mini-btn"
              onClick={() => {
                setTargetSlotForUpload(null);
                fileInputRef.current?.click();
              }}
            >
              <Upload size={13} /> Tải Ảnh / Video Lên
            </button>
          </div>

          <div className="vm26-inputs-grid">
            {inputs.map((inp) => {
              const isPgm = inp.id === programId;
              const isPvw = inp.id === previewId;
              const isDragOver = dragOverSlotId === inp.id;

              return (
                <div
                  key={inp.id}
                  className={`vm26-input-tile ${isPgm ? 'is-pgm' : isPvw ? 'is-pvw' : ''} ${
                    isDragOver ? 'drag-highlight' : ''
                  }`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverSlotId(inp.id);
                  }}
                  onDragLeave={(e) => {
                    e.stopPropagation();
                    if (dragOverSlotId === inp.id) setDragOverSlotId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingGlobal(false);
                    setDragOverSlotId(null);
                    if (e.dataTransfer?.files?.length) {
                      handleFilesAdded(e.dataTransfer.files, inp.id);
                    }
                  }}
                >
                  {/* Input Top Header Bar (Green = Preview, Orange/Red = Output, Dark = Idle) */}
                  <div
                    className={`vm26-tile-head ${isPgm ? 'pgm' : isPvw ? 'pvw' : ''}`}
                    onClick={() => setPreviewId(inp.id)}
                  >
                    <span className="vm26-tile-num">{inp.num}</span>
                    <span className="vm26-tile-name" title={inp.name}>
                      {inp.name}
                    </span>
                    <button
                      type="button"
                      className="vm26-tile-close"
                      title={inputs.length <= 2 ? 'Xóa về màn hình đen (Blank)' : 'Đóng Input này'}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveInput(inp);
                      }}
                    >
                      <X size={12} />
                    </button>
                  </div>

                  {/* Live 16:9 Thumbnail Canvas (Pure Black if Blank) */}
                  <div
                    className="vm26-tile-preview"
                    onClick={() => setPreviewId(inp.id)}
                    onDoubleClick={() => {
                      setProgramId(inp.id);
                    }}
                  >
                    <canvas
                      ref={(el) => {
                        if (el) thumbCanvasMapRef.current[inp.id] = el;
                      }}
                      width={240}
                      height={135}
                      className="vm26-thumb-canvas"
                    />
                    {inp.isBlank && (
                      <div
                        className="vm26-blank-overlay"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTargetSlotForUpload(inp.id);
                          fileInputRef.current?.click();
                        }}
                      >
                        <Upload size={15} />
                        <span>Trống (Đen) — Kéo thả / Click chọn media</span>
                      </div>
                    )}
                  </div>

                  {/* vMix 26 Bottom Control Bar per Input: Quick Play, Loop, Audio, Overlay 1 2 3 4 */}
                  <div className="vm26-tile-footer">
                    <div className="vm26-tile-ctrls">
                      <button
                        type="button"
                        className="vm26-fbtn"
                        title="Quick Cut lên Output (Program)"
                        onClick={() => setProgramId(inp.id)}
                      >
                        Cut
                      </button>

                      {inp.kind === 'video' && (
                        <>
                          <button
                            type="button"
                            className="vm26-fbtn icon"
                            title={inp.playing ? 'Tạm dừng video' : 'Phát video'}
                            onClick={() => toggleInputPlay(inp.id)}
                          >
                            {inp.playing ? <Pause size={11} /> : <Play size={11} />}
                          </button>
                          <button
                            type="button"
                            className="vm26-fbtn icon"
                            title="Phát lại từ đầu"
                            onClick={() => restartInputVideo(inp.id)}
                          >
                            <RotateCcw size={11} />
                          </button>
                          <button
                            type="button"
                            className={`vm26-fbtn icon ${inp.loop ? 'active' : ''}`}
                            title="Lặp lại (Loop)"
                            onClick={() => toggleInputLoop(inp.id)}
                          >
                            <Repeat size={11} />
                          </button>
                        </>
                      )}

                      {inp.kind === 'video' && (
                        <button
                          type="button"
                          className={`vm26-fbtn icon ${inp.muted ? 'muted' : ''}`}
                          title="Tắt / Bật tiếng Input"
                          onClick={() => toggleInputMute(inp.id)}
                        >
                          {inp.muted ? <VolumeX size={11} /> : <Volume2 size={11} />}
                        </button>
                      )}
                    </div>

                    {/* 4 Overlay Channel Triggers: 1 2 3 4 */}
                    <div className="vm26-ovl-row">
                      {[1, 2, 3, 4].map((ch) => {
                        const isOn = overlayChannels[ch] === inp.id;
                        return (
                          <button
                            key={ch}
                            type="button"
                            className={`vm26-ovl-btn ${isOn ? 'active' : ''}`}
                            title={
                              ch <= 2
                                ? `Overlay ${ch} (Phủ toàn màn hình — hợp với ảnh PNG/Logo)`
                                : `Overlay ${ch} (Khung nhỏ PiP góc ${ch === 3 ? 'trên' : 'dưới'} phải)`
                            }
                            onClick={() => toggleOverlaySlot(ch, inp.id)}
                          >
                            {ch}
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

        {/* RIGHT: VMIX 26 AUDIO MIXER DOCK */}
        <div className="vm26-mixer-pane">
          <div className="vm26-pane-header">
            <strong>Audio Mixer</strong>
            <span className="mono-text">{masterMuted ? 'MUTED' : `${masterVol}%`}</span>
          </div>

          <div className="vm26-mixer-list">
            {/* Master Bus */}
            <div className="vm26-mix-row master">
              <div className="vm26-mix-top">
                <span className="vm26-mix-name">Master</span>
                <button
                  type="button"
                  className={`vm26-mix-mute ${masterMuted ? 'muted' : ''}`}
                  onClick={() => setMasterMuted(!masterMuted)}
                >
                  {masterMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                </button>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={masterVol}
                onChange={(e) => setMasterVol(Number(e.target.value))}
                className="vm26-mix-slider"
              />
            </div>

            {/* Individual Inputs Audio Strips */}
            {inputs.map((inp) => (
              <div key={`mix-${inp.id}`} className="vm26-mix-row">
                <div className="vm26-mix-top">
                  <span className="vm26-mix-name">
                    {inp.num}. {inp.name}
                  </span>
                  <button
                    type="button"
                    className={`vm26-mix-mute ${inp.muted ? 'muted' : ''}`}
                    onClick={() => toggleInputMute(inp.id)}
                  >
                    {inp.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                  </button>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={inp.volume}
                  onChange={(e) => setInputVolume(inp.id, e.target.value)}
                  className="vm26-mix-slider"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 3. SIGNATURE VMIX 26 BOTTOM FOOTER BAR */}
      <div className="vm26-footer-bar">
        {/* Left: Add Input Button with vMix 26 Popup Picker */}
        <div className="vm26-add-wrap">
          <button
            type="button"
            className="vm26-foot-btn add-input"
            onClick={() => setShowAddMenu((s) => !s)}
          >
            <Plus size={15} />
            <span>Add Input</span>
          </button>

          {showAddMenu && (
            <div className="vm26-add-popover">
              <button
                type="button"
                onClick={() => {
                  setShowAddMenu(false);
                  setTargetSlotForUpload(null);
                  fileInputRef.current?.click();
                }}
              >
                <Film size={15} /> Video / Image File (MP4, WebM, PNG, JPG)
              </button>
              <button type="button" onClick={handleAddWebcam}>
                <Camera size={15} /> Camera (Webcam)
              </button>
              <button type="button" onClick={handleAddScreenCapture}>
                <MonitorPlay size={15} /> Desktop / Screen Capture
              </button>
              <button type="button" onClick={handleAddBlankSlot}>
                <FolderPlus size={15} /> Blank Input (Màn hình đen)
              </button>
            </div>
          )}
        </div>

        {/* Center: vMix 26 Main Output Controls (Record, Stream, Fullscreen Separate Tab) */}
        <div className="vm26-foot-center">
          <button
            type="button"
            className={`vm26-foot-btn ${isRecording ? 'active-red' : ''}`}
            onClick={handleToggleRecord}
          >
            {isRecording ? <Square size={14} /> : <Circle size={14} />}
            <span>{isRecording ? `Recording (${formatClock(elapsedSec)})` : 'Record'}</span>
          </button>

          <button
            type="button"
            className={`vm26-foot-btn ${isStreaming ? 'active-red' : ''}`}
            onClick={() => {
              setIsStreaming(!isStreaming);
              onNotify?.(!isStreaming ? 'Đang bật trạng thái Stream ON AIR.' : 'Đã tắt Stream.');
            }}
          >
            <Radio size={14} />
            <span>{isStreaming ? 'Stream (LIVE)' : 'Stream'}</span>
          </button>

          <button
            id="btn-vmix-fullscreen-tab"
            type="button"
            className={`vm26-foot-btn ${isFullscreenOpen ? 'active-green' : ''}`}
            onClick={handleToggleFullscreenTab}
            title="Mở 1 tab trình duyệt riêng biệt phát trực tiếp Program Output và phóng toàn màn hình"
          >
            <Maximize2 size={14} />
            <span>{isFullscreenOpen ? 'Fullscreen (ON)' : 'Fullscreen'}</span>
          </button>

          {recordedUrl && (
            <a href={recordedUrl} download="vmix26-output.webm" className="vm26-foot-btn active-blue">
              Tải Video Đã Ghi (.WEBM)
            </a>
          )}
        </div>

        {/* Right: vMix 26 Telemetry */}
        <div className="vm26-foot-telemetry">
          <span>1280×720 30p</span>
          <span>•</span>
          <span>vMix 26 Web</span>
        </div>
      </div>
    </div>
  );
}
