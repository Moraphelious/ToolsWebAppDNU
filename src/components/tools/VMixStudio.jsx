import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Plus, Upload, Camera, MonitorPlay, Film, Music,
  Volume2, VolumeX, Play, Pause, RotateCcw, Repeat, X,
  Maximize2, Circle, Square, Radio, FolderPlus, Zap,
  Rewind, FastForward
} from 'lucide-react';

function formatClock(sec) {
  const h = String(Math.floor(sec / 3600)).padStart(2, '0');
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function formatMediaTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getNativeScreenRes(win = typeof window !== 'undefined' ? window : null) {
  try {
    if (!win) return { width: 1920, height: 1080 };
    const dpr = win.devicePixelRatio || 1;
    const rawW = Math.round((win.screen?.width || 1920) * dpr);
    const rawH = Math.round((win.screen?.height || 1080) * dpr);
    const width = Math.max(640, rawW % 2 === 0 ? rawW : rawW + 1);
    const height = Math.max(360, rawH % 2 === 0 ? rawH : rawH + 1);
    return { width, height };
  } catch {
    return { width: 1920, height: 1080 };
  }
}

function createBlankInput(num) {
  return {
    id: `vmix-slot-${num}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    num,
    name: `Blank ${num}`,
    kind: 'blank', // 'blank' | 'video' | 'audio' | 'image' | 'webcam' | 'screen'
    isBlank: true,
    mediaUrl: null,
    imgEl: null,
    videoEl: null,
    audioEl: null,
    stream: null,
    playing: false,
    loop: false,
    muted: false,
    volume: 100,
    isVertical: false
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

  // Target input ID during Quick Play / Auto transitions (allows transitioning ANY input directly to Output!)
  const transTargetIdRef = useRef(null);

  // EXACTLY 2 DEFAULT BLANK (PURE BLACK) INPUTS — vMix 26 clean startup
  const [inputs, setInputs] = useState(() => [
    createBlankInput(1),
    createBlankInput(2)
  ]);

  const [programId, setProgramId] = useState(null);
  const [previewId, setPreviewId] = useState(null);

  // Separate lightweight time map so seekbars glide smoothly without restarting the 60fps canvas compositor
  const [mediaTimes, setMediaTimes] = useState({});

  // Output Resolution & Scaling (Defaults to AUTO FULL SCREEN native resolution!)
  const [resPreset, setResPreset] = useState('auto');
  const [outputRes, setOutputRes] = useState(() => getNativeScreenRes());
  const [outputFps, setOutputFps] = useState(60);
  const [scaleMode, setScaleMode] = useState('fit'); // 'fit' | 'fill' | 'stretch'

  // Initialize Program = Input 1, Preview = Input 2 once on mount
  useEffect(() => {
    setProgramId((prev) => prev || inputs[0]?.id);
    setPreviewId((prev) => prev || inputs[1]?.id);
  }, []);

  // Keep Output Resolution synced with Screen when preset === 'auto'
  useEffect(() => {
    const applyPreset = () => {
      if (resPreset === 'auto') {
        const targetWin =
          fullscreenWinRef.current && !fullscreenWinRef.current.closed
            ? fullscreenWinRef.current
            : window;
        setOutputRes(getNativeScreenRes(targetWin));
      } else if (resPreset === '4k') {
        setOutputRes({ width: 3840, height: 2160 });
      } else if (resPreset === '1440p') {
        setOutputRes({ width: 2560, height: 1440 });
      } else if (resPreset === '1080p') {
        setOutputRes({ width: 1920, height: 1080 });
      } else if (resPreset === '720p') {
        setOutputRes({ width: 1280, height: 720 });
      }
    };
    applyPreset();
    window.addEventListener('resize', applyPreset);
    return () => window.removeEventListener('resize', applyPreset);
  }, [resPreset]);

  // Transition & T-Bar state
  const [tBar, setTBar] = useState(0);
  const [transType, setTransType] = useState('fade');
  const [transDuration, setTransDuration] = useState(500);
  const [ftbActive, setFtbActive] = useState(false);

  // vMix 26 4 Overlay Channels (all OFF by default -> pure black!)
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

  // Add Input Popover & Upload Slot targeting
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

  // Poll fullscreen popup closed state & dynamically track 2nd-monitor screen resolution!
  useEffect(() => {
    if (!isFullscreenOpen) return;
    const iv = setInterval(() => {
      const fWin = fullscreenWinRef.current;
      if (!fWin || fWin.closed) {
        setIsFullscreenOpen(false);
        if (resPreset === 'auto') {
          setOutputRes(getNativeScreenRes(window));
        }
        return;
      }
      if (resPreset === 'auto') {
        const nextRes = getNativeScreenRes(fWin);
        setOutputRes((prev) =>
          prev.width !== nextRes.width || prev.height !== nextRes.height ? nextRes : prev
        );
      }
    }, 500);
    return () => clearInterval(iv);
  }, [isFullscreenOpen, resPreset]);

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

  // Smooth 200ms Seekbar & Timecode Telemetry Sync (independent of 60fps canvas loop!)
  useEffect(() => {
    const iv = setInterval(() => {
      const next = {};
      let hasMedia = false;
      inputs.forEach((inp) => {
        const el = inp.videoEl || inp.audioEl;
        if (el && (inp.kind === 'video' || inp.kind === 'audio')) {
          hasMedia = true;
          next[inp.id] = {
            current: Number.isFinite(el.currentTime) ? el.currentTime : 0,
            duration: Number.isFinite(el.duration) ? el.duration : 0
          };
        }
      });
      if (hasMedia) {
        setMediaTimes(next);
      }
    }, 200);
    return () => clearInterval(iv);
  }, [inputs]);

  // Helper to compute draw box:
  // IMPORTANT: For Portrait / Vertical Videos (TikTok, YouTube Shorts, Reels where srcH > srcW),
  // ALWAYS preserve exact original portrait proportion centered on PURE BLACK (#000000) background
  // so they are NEVER cropped or stretched!
  const drawMediaFitted = useCallback(
    (ctx, sourceEl, srcW, srcH, dstW, dstH) => {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const isVerticalMedia = srcH > srcW;
      if (isVerticalMedia) {
        // TikTok / YouTube Shorts mode: preserve 100% original image centered on pure black pillarbox
        const scale = Math.min(dstW / srcW, dstH / srcH);
        const dw = srcW * scale;
        const dh = srcH * scale;
        ctx.drawImage(sourceEl, (dstW - dw) / 2, (dstH - dh) / 2, dw, dh);
        return;
      }

      if (scaleMode === 'stretch') {
        ctx.drawImage(sourceEl, 0, 0, dstW, dstH);
        return;
      }
      const scale =
        scaleMode === 'fill'
          ? Math.max(dstW / srcW, dstH / srcH)
          : Math.min(dstW / srcW, dstH / srcH);
      const dw = srcW * scale;
      const dh = srcH * scale;
      ctx.drawImage(sourceEl, (dstW - dw) / 2, (dstH - dh) / 2, dw, dh);
    },
    [scaleMode]
  );

  // Render a single Input onto any Canvas 2D Context (PURE BLACK when Blank or Audio-only!)
  const renderInputToCtx = useCallback(
    (ctx, inputObj, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);

      if (!inputObj || inputObj.isBlank || inputObj.kind === 'blank' || inputObj.kind === 'audio') {
        return;
      }

      if (inputObj.kind === 'image' && inputObj.imgEl && inputObj.imgEl.complete) {
        const iw = inputObj.imgEl.naturalWidth || w;
        const ih = inputObj.imgEl.naturalHeight || h;
        drawMediaFitted(ctx, inputObj.imgEl, iw, ih, w, h);
        return;
      }

      if (
        (inputObj.kind === 'video' || inputObj.kind === 'webcam' || inputObj.kind === 'screen') &&
        inputObj.videoEl &&
        inputObj.videoEl.readyState >= 2
      ) {
        const vw = inputObj.videoEl.videoWidth || w;
        const vh = inputObj.videoEl.videoHeight || h;
        drawMediaFitted(ctx, inputObj.videoEl, vw, vh, w, h);
      }
    },
    [drawMediaFitted]
  );

  // Main 60fps Compositor Loop: Preview + Full Native Screen Program Output + Live Thumbnails
  useEffect(() => {
    const outW = outputRes.width;
    const outH = outputRes.height;

    const offA = document.createElement('canvas');
    const offB = document.createElement('canvas');
    offA.width = outW;
    offA.height = outH;
    offB.width = outW;
    offB.height = outH;
    const ctxA = offA.getContext('2d');
    const ctxB = offB.getContext('2d');

    let frameTick = 0;

    const loop = () => {
      frameTick++;
      const pgmObj = inputs.find((i) => i.id === programId) || inputs[0];
      const pvwObj = inputs.find((i) => i.id === previewId) || inputs[1] || inputs[0];
      const transTargetObj =
        (transTargetIdRef.current && inputs.find((i) => i.id === transTargetIdRef.current)) ||
        pvwObj;

      // 1. Render PREVIEW Monitor
      const pvwC = previewCanvasRef.current;
      if (pvwC) {
        const pCtx = pvwC.getContext('2d');
        renderInputToCtx(pCtx, pvwObj, pvwC.width, pvwC.height);
      }

      // 2. Render PROGRAM Output Monitor at FULL NATIVE SCREEN RESOLUTION
      const pgmC = programCanvasRef.current;
      if (pgmC) {
        if (pgmC.width !== outW || pgmC.height !== outH) {
          pgmC.width = outW;
          pgmC.height = outH;
        }
        const ctx = pgmC.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const w = pgmC.width;
        const h = pgmC.height;

        ctx.save();
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, w, h);

        if (tBar <= 0.001) {
          renderInputToCtx(ctx, pgmObj, w, h);
        } else if (tBar >= 0.999) {
          renderInputToCtx(ctx, transTargetObj, w, h);
        } else {
          renderInputToCtx(ctxA, pgmObj, outW, outH);
          renderInputToCtx(ctxB, transTargetObj, outW, outH);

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
        [1, 2, 3, 4].forEach((ch) => {
          const ovlId = overlayChannels[ch];
          if (!ovlId) return;
          const ovlInput = inputs.find((i) => i.id === ovlId);
          if (!ovlInput || ovlInput.isBlank || ovlInput.kind === 'audio') return;

          if (ch === 1 || ch === 2) {
            if (ovlInput.kind === 'image' && ovlInput.imgEl && ovlInput.imgEl.complete) {
              const iw = ovlInput.imgEl.naturalWidth || w;
              const ih = ovlInput.imgEl.naturalHeight || h;
              drawMediaFitted(ctx, ovlInput.imgEl, iw, ih, w, h);
            } else if (ovlInput.videoEl && ovlInput.videoEl.readyState >= 2) {
              const vw = ovlInput.videoEl.videoWidth || w;
              const vh = ovlInput.videoEl.videoHeight || h;
              drawMediaFitted(ctx, ovlInput.videoEl, vw, vh, w, h);
            }
          } else {
            const pipW = Math.round(w * 0.3);
            const pipH = Math.round(h * 0.3);
            const margin = Math.round(Math.min(w, h) * 0.03);
            const pipX = w - pipW - margin;
            const pipY = ch === 3 ? margin : h - pipH - margin;
            renderInputToCtx(ctxB, ovlInput, outW, outH);
            ctx.save();
            ctx.drawImage(offB, pipX, pipY, pipW, pipH);
            ctx.strokeStyle = 'rgba(255,255,255,0.45)';
            ctx.lineWidth = Math.max(2, Math.round(w / 640));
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

      // 3. Update miniature live thumbnails on Input cards (every 3rd frame)
      if (frameTick % 3 === 0) {
        inputs.forEach((inp) => {
          const tc = thumbCanvasMapRef.current[inp.id];
          if (tc) {
            const tCtx = tc.getContext('2d');
            renderInputToCtx(tCtx, inp, tc.width, tc.height);
          }
        });

        // Update Master Audio VU bar based on actively playing audible Program/Audio inputs
        const audibleInputs = inputs.filter((inp) => {
          const isLive =
            inp.kind === 'audio' ||
            inp.id === programId ||
            Object.values(overlayChannels).includes(inp.id);
          return (
            isLive &&
            (inp.kind === 'video' || inp.kind === 'audio') &&
            inp.playing &&
            !inp.muted &&
            inp.volume > 0
          );
        });

        if (!ftbActive && !masterMuted && masterVol > 0 && audibleInputs.length > 0) {
          const maxVol = Math.max(...audibleInputs.map((a) => a.volume));
          const mult = (masterVol / 100) * (maxVol / 100);
          setMasterMeter({
            l: Math.min(96, Math.round((42 + Math.random() * 48) * mult)),
            r: Math.min(96, Math.round((39 + Math.random() * 48) * mult))
          });
        } else {
          setMasterMeter({ l: 0, r: 0 });
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [
    inputs, programId, previewId, tBar, transType, overlayChannels,
    ftbActive, masterMuted, masterVol, outputRes, renderInputToCtx, drawMediaFitted
  ]);

  // Sync HTMLVideoElement & HTMLAudioElement volumes with Audio Mixer & Live Output
  useEffect(() => {
    inputs.forEach((inp) => {
      const mediaEl = inp.videoEl || inp.audioEl;
      if (!mediaEl) return;
      const isLiveAudio =
        inp.kind === 'audio' ||
        inp.id === programId ||
        Object.values(overlayChannels).includes(inp.id);
      const shouldMute = !isLiveAudio || ftbActive || masterMuted || inp.muted;
      mediaEl.muted = shouldMute;
      mediaEl.volume = Math.max(0, Math.min(1, (masterVol / 100) * (inp.volume / 100)));
    });
  }, [inputs, programId, overlayChannels, ftbActive, masterMuted, masterVol]);

  // SMART INPUT INSERTION LOGIC:
  // 1. Specific slot target -> replace that slot.
  // 2. Otherwise -> replace first Blank slot (Input 1 -> Input 2).
  // 3. When both blank slots are filled -> append new Input 3, 4, 5...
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
        const old = next[targetIdx];
        if (old.stream) old.stream.getTracks().forEach((t) => t.stop());
        if (old.videoEl) {
          old.videoEl.pause();
          old.videoEl.src = '';
        }
        if (old.audioEl) {
          old.audioEl.pause();
          old.audioEl.src = '';
        }
        next[targetIdx] = {
          ...old,
          ...payload,
          num: old.num,
          isBlank: false
        };
        return next;
      }

      const nextNum = next.length + 1;
      const created = {
        id: `vmix-inp-${nextNum}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        num: nextNum,
        playing: false,
        loop: false,
        muted: false,
        volume: 100,
        isBlank: false,
        isVertical: false,
        ...payload
      };
      return [...next, created];
    });
  }, []);

  // Process uploaded or dragged files (Videos, Images, Audio) — NO AUTO-PLAY on upload!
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
                audioEl: null,
                stream: null,
                playing: false,
                isVertical: img.naturalHeight > img.naturalWidth
              },
              slotTarget
            );
            onNotify?.(`Đã nạp ảnh "${file.name}" vào Input!`);
          };
          img.src = url;
        } else if (file.type.startsWith('video/')) {
          const vid = document.createElement('video');
          vid.src = url;
          vid.loop = false;
          vid.muted = true;
          vid.playsInline = true;
          vid.preload = 'auto';
          vid.crossOrigin = 'anonymous';

          // Decode initial visible frame WITHOUT auto-playing (exact vMix 26 behavior!)
          vid.addEventListener('loadedmetadata', () => {
            const vertical = (vid.videoHeight || 0) > (vid.videoWidth || 0);
            if (vid.currentTime === 0 && (vid.duration || 0) > 0.05) {
              vid.currentTime = 0.05;
            }
            setInputs((prev) =>
              prev.map((item) =>
                item.videoEl === vid ? { ...item, isVertical: vertical } : item
              )
            );
          });

          vid.addEventListener('ended', () => {
            setInputs((prev) =>
              prev.map((item) =>
                item.videoEl === vid && !item.loop ? { ...item, playing: false } : item
              )
            );
          });

          vid.load();

          attachMediaPayload(
            {
              name: file.name,
              kind: 'video',
              mediaUrl: url,
              imgEl: null,
              videoEl: vid,
              audioEl: null,
              stream: null,
              playing: false, // Stay PAUSED until Play or Quick Play!
              loop: false,
              isVertical: false
            },
            slotTarget
          );
          onNotify?.(`Đã nạp video "${file.name}" (đang tạm dừng — bấm Quick Play hoặc Play để phát)!`);
        } else if (file.type.startsWith('audio/')) {
          const aud = document.createElement('audio');
          aud.src = url;
          aud.loop = false;
          aud.preload = 'auto';

          aud.addEventListener('ended', () => {
            setInputs((prev) =>
              prev.map((item) =>
                item.audioEl === aud && !item.loop ? { ...item, playing: false } : item
              )
            );
          });

          aud.load();

          attachMediaPayload(
            {
              name: file.name,
              kind: 'audio',
              mediaUrl: url,
              imgEl: null,
              videoEl: null,
              audioEl: aud,
              stream: null,
              playing: false,
              loop: false,
              isVertical: false
            },
            slotTarget
          );
          onNotify?.(`Đã nạp file âm thanh "${file.name}" vào Input!`);
        } else {
          onNotify?.(`Định dạng "${file.name}" chưa hỗ trợ. Vui lòng chọn Video, Ảnh hoặc Âm thanh (MP3/WAV).`);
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
        audioEl: null,
        stream,
        imgEl: null,
        playing: true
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
        audioEl: null,
        stream,
        imgEl: null,
        playing: true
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
    if (inp.audioEl) {
      inp.audioEl.pause();
      inp.audioEl.src = '';
    }

    setOverlayChannels((prev) => {
      const copy = { ...prev };
      [1, 2, 3, 4].forEach((k) => {
        if (copy[k] === inp.id) copy[k] = null;
      });
      return copy;
    });

    setInputs((prev) => {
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

  // MEDIA TRANSPORT CONTROLS (Play/Pause, Restart, Seekbar, Skip -5s/+5s, Loop, Mute, Volume)
  const toggleInputPlay = (inpId) => {
    setInputs((prev) =>
      prev.map((inp) => {
        const el = inp.videoEl || inp.audioEl;
        if (inp.id !== inpId || !el) return inp;
        if (inp.playing) {
          el.pause();
          return { ...inp, playing: false };
        }
        if (el.duration && el.currentTime >= el.duration - 0.1) {
          el.currentTime = 0;
        }
        el.play().catch(() => {});
        return { ...inp, playing: true };
      })
    );
  };

  const restartInputMedia = (inpId) => {
    setInputs((prev) =>
      prev.map((inp) => {
        const el = inp.videoEl || inp.audioEl;
        if (inp.id !== inpId || !el) return inp;
        el.currentTime = 0;
        if (inp.playing) {
          el.play().catch(() => {});
        }
        return inp;
      })
    );
    setMediaTimes((prev) => ({
      ...prev,
      [inpId]: { ...(prev[inpId] || { duration: 0 }), current: 0 }
    }));
  };

  const seekInputMedia = (inpId, targetSec) => {
    const found = inputs.find((i) => i.id === inpId);
    const el = found?.videoEl || found?.audioEl;
    if (!el) return;
    const dur = Number.isFinite(el.duration) ? el.duration : 0;
    const clamped = Math.max(0, Math.min(dur || targetSec, Number(targetSec)));
    el.currentTime = clamped;
    setMediaTimes((prev) => ({
      ...prev,
      [inpId]: { current: clamped, duration: dur }
    }));
  };

  const skipInputMedia = (inpId, deltaSec) => {
    const found = inputs.find((i) => i.id === inpId);
    const el = found?.videoEl || found?.audioEl;
    if (!el) return;
    seekInputMedia(inpId, (el.currentTime || 0) + deltaSec);
  };

  const toggleInputLoop = (inpId) => {
    setInputs((prev) =>
      prev.map((inp) => {
        if (inp.id !== inpId) return inp;
        const nextLoop = !inp.loop;
        const el = inp.videoEl || inp.audioEl;
        if (el) el.loop = nextLoop;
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

  // SWITCHER TRANSITIONS + VMIX 26 QUICK PLAY
  const runAutoTransition = useCallback(
    (type, overrideTargetId = null, customMs = null) => {
      const targetId = overrideTargetId || previewId;
      const oldPgmId = programId;
      if (!targetId || targetId === oldPgmId) return;

      transTargetIdRef.current = targetId;
      setTransType(type);
      cancelAnimationFrame(transAnimRef.current);
      const start = performance.now();
      const dur = customMs ?? transDuration;

      const step = (now) => {
        const p = Math.min(1, (now - start) / dur);
        setTBar(p);
        if (p < 1) {
          transAnimRef.current = requestAnimationFrame(step);
        } else {
          setProgramId(targetId);
          setPreviewId(oldPgmId);
          transTargetIdRef.current = null;
          setTBar(0);
        }
      };
      transAnimRef.current = requestAnimationFrame(step);
    },
    [previewId, programId, transDuration]
  );

  const handleCut = () => {
    const oldPgm = programId;
    setProgramId(previewId);
    setPreviewId(oldPgm);
    transTargetIdRef.current = null;
    setTBar(0);
  };

  // VMIX 26 SIGNATURE QUICK PLAY:
  // Instantly transitions ANY input straight to Output (300ms Quick Fade) AND starts playing its video/audio!
  // Also cleanly pauses the previous Program video so two videos never clash!
  const handleQuickPlay = (inpId) => {
    const target = inputs.find((i) => i.id === inpId);
    if (!target) return;

    // 1. Start playing target media (or restart if at end), and pause old Program video
    setInputs((prev) =>
      prev.map((inp) => {
        const el = inp.videoEl || inp.audioEl;
        if (inp.id === inpId && el && (inp.kind === 'video' || inp.kind === 'audio')) {
          if (el.duration && (el.currentTime >= el.duration - 0.15 || el.currentTime <= 0.08)) {
            el.currentTime = 0;
          }
          el.play().catch(() => {});
          return { ...inp, playing: true };
        }
        // Pause previous Program video when switching away via Quick Play
        if (inp.id === programId && inp.id !== inpId && inp.kind === 'video' && inp.videoEl && inp.playing) {
          inp.videoEl.pause();
          return { ...inp, playing: false };
        }
        return inp;
      })
    );

    // 2. If it's a visual input (not audio-only) and not already on Program, transition directly to Output!
    if (target.kind !== 'audio' && target.id !== programId) {
      runAutoTransition('fade', target.id, 300);
    }

    onNotify?.(`Quick Play: Đang phát "${target.name}" trên Output!`);
  };

  const handleTBarDrag = (val) => {
    const n = Number(val);
    transTargetIdRef.current = previewId;
    if (n >= 0.99) {
      const oldPgm = programId;
      setProgramId(previewId);
      setPreviewId(oldPgm);
      transTargetIdRef.current = null;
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

  // VMIX 26 FULLSCREEN OUTPUT -> OPENS SEPARATE DEDICATED TAB AT FULL NATIVE SCREEN RESOLUTION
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
  <button id="fs-hint">⛶ Click màn hình (hoặc phím F) để Fullscreen (${outputRes.width}×${outputRes.height})</button>
  <script>
    const btn = document.getElementById('fs-hint');
    function goFS() {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        el.requestFullscreen().then(() => { btn.style.display = 'none'; }).catch(() => {});
      }
    }
    btn.addEventListener('click', goFS);
    document.body.addEventListener('click', () => {
      if (!document.fullscreenElement) goFS();
    });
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

    if (resPreset === 'auto') {
      setOutputRes(getNativeScreenRes(newWin));
    }

    try {
      const liveStream = pgmCanvas.captureStream(outputFps);
      const attachStream = () => {
        const vEl = newWin.document.getElementById('vmix-out-video');
        if (vEl) {
          vEl.srcObject = liveStream;
          vEl.play().catch(() => {});
          if (newWin.document.documentElement.requestFullscreen) {
            newWin.document.documentElement.requestFullscreen().catch(() => {});
          }
        }
      };
      setTimeout(attachStream, 80);
    } catch {
      onNotify?.('Không thể gắn luồng video sang tab Fullscreen.');
    }

    onNotify?.(
      `Đã mở Tab Fullscreen Output (${outputRes.width}×${outputRes.height} @ ${outputFps}fps)!`
    );
  };

  // RECORD PROGRAM OUTPUT (.WEBM) AT FULL NATIVE SCREEN RESOLUTION & HIGH BITRATE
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
      const stream = pgm.captureStream(outputFps);
      const bitrate = outputRes.width >= 2560 ? 20000000 : 12000000;
      let rec;
      try {
        rec = new MediaRecorder(stream, {
          mimeType: 'video/webm;codecs=vp9',
          videoBitsPerSecond: bitrate
        });
      } catch {
        rec = new MediaRecorder(stream, {
          mimeType: 'video/webm',
          videoBitsPerSecond: bitrate
        });
      }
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
        a.download = `vmix26-${outputRes.width}x${outputRes.height}-${Date.now()}.webm`;
        a.click();
        onNotify?.(`Đã lưu bản ghi Program Output (${outputRes.width}×${outputRes.height})!`);
      };
      recorderRef.current = rec;
      rec.start();
      setIsRecording(true);
      onNotify?.(`🔴 Đang ghi hình Program Output (${outputRes.width}×${outputRes.height} @ ${outputFps}fps)...`);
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
      {/* Hidden File Input (Supports Video, Image, and Audio!) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,image/*,audio/*"
        multiple
        hidden
        onChange={(e) => {
          handleFilesAdded(e.target.files, targetSlotForUpload);
          setTargetSlotForUpload(null);
          e.target.value = '';
        }}
      />

      {/* 1. VMIX 26 TOP MONITOR BAY */}
      <div className="vm26-top-bay">
        {/* PREVIEW MONITOR (GREEN) */}
        <div className="vm26-monitor-box">
          <div className="vm26-mon-bar pvw">
            <span className="vm26-mon-num">{pvwObj?.num || 2}</span>
            <span className="vm26-mon-title">{pvwObj?.name || 'Blank 2'}</span>
            <span className="vm26-mon-tag">PREVIEW</span>
          </div>
          <div className="vm26-mon-screen">
            <canvas
              ref={previewCanvasRef}
              width={960}
              height={Math.max(360, Math.round((960 * outputRes.height) / outputRes.width))}
              className="vm26-canvas"
            />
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

        {/* PROGRAM / OUTPUT MONITOR (ORANGE-RED) */}
        <div className="vm26-monitor-box">
          <div className="vm26-mon-bar pgm">
            <span className="vm26-mon-num">{pgmObj?.num || 1}</span>
            <span className="vm26-mon-title">{pgmObj?.name || 'Blank 1'}</span>
            <span className="vm26-mon-tag">
              OUTPUT • {outputRes.width}×{outputRes.height}
            </span>
          </div>
          <div className="vm26-mon-screen">
            <canvas
              ref={programCanvasRef}
              width={outputRes.width}
              height={outputRes.height}
              className="vm26-canvas"
            />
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

      {/* 2. MIDDLE AREA: INPUTS RACK (LEFT) + AUDIO MIXER & MEDIA TRANSPORT (RIGHT) */}
      <div className="vm26-middle-area">
        {/* LEFT: INPUTS RACK */}
        <div className="vm26-inputs-pane">
          <div className="vm26-pane-header">
            <span>
              <strong>All Inputs ({inputs.length})</strong> — Kéo thả Ảnh / Video / Âm thanh vào ô trống (video nạp vào sẽ tạm dừng sẵn khung hình đầu)
            </span>
            <button
              type="button"
              className="vm26-mini-btn"
              onClick={() => {
                setTargetSlotForUpload(null);
                fileInputRef.current?.click();
              }}
            >
              <Upload size={13} /> Tải Media Lên
            </button>
          </div>

          <div className="vm26-inputs-grid">
            {inputs.map((inp) => {
              const isPgm = inp.id === programId;
              const isPvw = inp.id === previewId;
              const isDragOver = dragOverSlotId === inp.id;
              const isPlayable = inp.kind === 'video' || inp.kind === 'audio';
              const tInfo = mediaTimes[inp.id] || { current: 0, duration: 0 };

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
                  {/* Header Bar */}
                  <div
                    className={`vm26-tile-head ${isPgm ? 'pgm' : isPvw ? 'pvw' : ''}`}
                    onClick={() => setPreviewId(inp.id)}
                  >
                    <span className="vm26-tile-num">{inp.num}</span>
                    <span className="vm26-tile-name" title={inp.name}>
                      {inp.name}
                    </span>
                    {inp.isVertical && (
                      <span
                        className="vm26-vertical-pill"
                        title="Video dọc (TikTok / YouTube Shorts) — Tự giữ nguyên tỷ lệ ảnh gốc & phủ nền đen"
                      >
                        9:16
                      </span>
                    )}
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

                  {/* Live Thumbnail Canvas */}
                  <div
                    className="vm26-tile-preview"
                    onClick={() => setPreviewId(inp.id)}
                    onDoubleClick={() => handleQuickPlay(inp.id)}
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
                    {inp.kind === 'audio' && (
                      <div className="vm26-audio-tile-badge">
                        <Music size={20} />
                        <span>{inp.playing ? 'Đang phát âm thanh...' : 'File Âm Thanh (Tạm dừng)'}</span>
                      </div>
                    )}
                  </div>

                  {/* Compact Seekbar directly on Video/Audio Input Tile */}
                  {isPlayable && (
                    <div className="vm26-tile-seekbar">
                      <span className="vm26-time-mini">{formatMediaTime(tInfo.current)}</span>
                      <input
                        type="range"
                        min="0"
                        max={tInfo.duration || 1}
                        step="0.1"
                        value={Math.min(tInfo.current, tInfo.duration || 1)}
                        onChange={(e) => seekInputMedia(inp.id, e.target.value)}
                        className="vm26-seek-input"
                        aria-label={`Tua ${inp.name}`}
                      />
                      <span className="vm26-time-mini">{formatMediaTime(tInfo.duration)}</span>
                    </div>
                  )}

                  {/* Bottom Input Strip: Quick Play + Cut + Play/Pause/Loop + Overlays 1 2 3 4 */}
                  <div className="vm26-tile-footer">
                    <div className="vm26-tile-ctrls">
                      <button
                        type="button"
                        className="vm26-fbtn quickplay"
                        title="Quick Play (vMix): Chuyển thẳng lên Output & bắt đầu phát ngay"
                        onClick={() => handleQuickPlay(inp.id)}
                      >
                        <Zap size={10} /> Quick Play
                      </button>

                      <button
                        type="button"
                        className="vm26-fbtn"
                        title="Cut lên Output (giữ nguyên trạng thái phát/dừng)"
                        onClick={() => setProgramId(inp.id)}
                      >
                        Cut
                      </button>

                      {isPlayable && (
                        <>
                          <button
                            type="button"
                            className={`vm26-fbtn icon ${inp.playing ? 'active' : ''}`}
                            title={inp.playing ? 'Tạm dừng' : 'Phát'}
                            onClick={() => toggleInputPlay(inp.id)}
                          >
                            {inp.playing ? <Pause size={11} /> : <Play size={11} />}
                          </button>
                          <button
                            type="button"
                            className="vm26-fbtn icon"
                            title="Phát lại từ đầu"
                            onClick={() => restartInputMedia(inp.id)}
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
                                ? `Overlay ${ch} (Phủ toàn màn hình — hợp ảnh PNG/Logo)`
                                : `Overlay ${ch} (PiP góc ${ch === 3 ? 'trên' : 'dưới'} phải)`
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

        {/* RIGHT: VMIX 26 AUDIO MIXER + MEDIA SEEKBAR & VIDEO TRANSPORT CONTROLS */}
        <div className="vm26-mixer-pane">
          <div className="vm26-pane-header">
            <strong>Audio Mixer & Điều Khiển Media</strong>
            <span className="mono-text">{masterMuted ? 'MUTED' : `${masterVol}%`}</span>
          </div>

          <div className="vm26-mixer-list">
            {/* Master Bus */}
            <div className="vm26-mix-row master">
              <div className="vm26-mix-top">
                <span className="vm26-mix-name">Master Output</span>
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

            {/* Individual Inputs: Volume + Mute + Seekbar + Basic Video Transport Controls */}
            {inputs.map((inp) => {
              const isPlayable = inp.kind === 'video' || inp.kind === 'audio';
              const tInfo = mediaTimes[inp.id] || { current: 0, duration: 0 };
              const isLive = inp.id === programId;

              return (
                <div key={`mix-${inp.id}`} className={`vm26-mix-row ${isLive ? 'live-bus' : ''}`}>
                  <div className="vm26-mix-top">
                    <span className="vm26-mix-name" title={inp.name}>
                      {inp.num}. {inp.name}
                    </span>
                    <div className="vm26-mix-badges">
                      {isLive && <span className="vm26-bus-tag">OUT</span>}
                      <button
                        type="button"
                        className={`vm26-mix-mute ${inp.muted ? 'muted' : ''}`}
                        title="Tắt / Bật âm thanh Input"
                        onClick={() => toggleInputMute(inp.id)}
                      >
                        {inp.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                      </button>
                    </div>
                  </div>

                  {/* Audio Volume Fader */}
                  <div className="vm26-mix-vol-row">
                    <span className="vm26-mix-sub">Vol</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={inp.volume}
                      onChange={(e) => setInputVolume(inp.id, e.target.value)}
                      className="vm26-mix-slider"
                    />
                    <span className="vm26-mix-pct">{inp.volume}%</span>
                  </div>

                  {/* Video / Audio Seekbar & Basic Playback Controls right in the Audio panel! */}
                  {isPlayable && (
                    <div className="vm26-mix-media-deck">
                      <div className="vm26-mix-seek-row">
                        <span className="vm26-time-mini">{formatMediaTime(tInfo.current)}</span>
                        <input
                          type="range"
                          min="0"
                          max={tInfo.duration || 1}
                          step="0.1"
                          value={Math.min(tInfo.current, tInfo.duration || 1)}
                          onChange={(e) => seekInputMedia(inp.id, e.target.value)}
                          className="vm26-seek-input"
                          aria-label={`Seekbar ${inp.name}`}
                        />
                        <span className="vm26-time-mini">{formatMediaTime(tInfo.duration)}</span>
                      </div>

                      <div className="vm26-mix-transport">
                        <button
                          type="button"
                          className="vm26-fbtn quickplay"
                          title="Quick Play: Đưa lên Output & phát ngay"
                          onClick={() => handleQuickPlay(inp.id)}
                        >
                          <Zap size={10} /> Quick Play
                        </button>
                        <button
                          type="button"
                          className={`vm26-fbtn icon ${inp.playing ? 'active' : ''}`}
                          title={inp.playing ? 'Tạm dừng' : 'Phát'}
                          onClick={() => toggleInputPlay(inp.id)}
                        >
                          {inp.playing ? <Pause size={11} /> : <Play size={11} />}
                        </button>
                        <button
                          type="button"
                          className="vm26-fbtn icon"
                          title="Lùi 5 giây"
                          onClick={() => skipInputMedia(inp.id, -5)}
                        >
                          <Rewind size={11} />
                        </button>
                        <button
                          type="button"
                          className="vm26-fbtn icon"
                          title="Tiến 5 giây"
                          onClick={() => skipInputMedia(inp.id, 5)}
                        >
                          <FastForward size={11} />
                        </button>
                        <button
                          type="button"
                          className="vm26-fbtn icon"
                          title="Về đầu (00:00)"
                          onClick={() => restartInputMedia(inp.id)}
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
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 3. SIGNATURE VMIX 26 BOTTOM FOOTER BAR */}
      <div className="vm26-footer-bar">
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
                <Film size={15} /> Video / Image / Audio (MP4, PNG, MP3...)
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

        <div className="vm26-foot-telemetry">
          <select
            className="vm26-foot-select"
            value={resPreset}
            onChange={(e) => setResPreset(e.target.value)}
            title="Độ phân giải đầu ra Output (Mặc định khớp 100% theo màn hình)"
            aria-label="Độ phân giải Output"
          >
            <option value="auto">
              Full Screen ({outputRes.width}×{outputRes.height})
            </option>
            <option value="1080p">1920×1080 (Full HD)</option>
            <option value="1440p">2560×1440 (2K QHD)</option>
            <option value="4k">3840×2160 (4K UHD)</option>
            <option value="720p">1280×720 (HD)</option>
          </select>

          <select
            className="vm26-foot-select"
            value={outputFps}
            onChange={(e) => setOutputFps(Number(e.target.value))}
            title="Tốc độ khung hình đầu ra"
            aria-label="Tốc độ khung hình"
          >
            <option value={60}>60p</option>
            <option value={30}>30p</option>
          </select>

          <select
            className="vm26-foot-select"
            value={scaleMode}
            onChange={(e) => setScaleMode(e.target.value)}
            title="Chế độ co giãn khung hình (Video dọc TikTok/Shorts luôn giữ nguyên tỷ lệ & phủ nền đen)"
            aria-label="Chế độ co giãn"
          >
            <option value="fit">Fit (Giữ tỷ lệ)</option>
            <option value="fill">Fill (Tràn viền ngang)</option>
            <option value="stretch">Stretch (Kéo khít)</option>
          </select>
        </div>
      </div>
    </div>
  );
}
