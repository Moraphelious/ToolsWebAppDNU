import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  Folder, FolderUp, Sparkles, Type, Frame, Video, MessageSquare,
  Undo2, Redo2, Download, Scissors, Copy, Trash2, Volume2, VolumeX,
  SkipBack, Play, Pause, SkipForward, ZoomIn, ZoomOut, Maximize,
  RotateCw, FlipHorizontal, FlipVertical, Plus, Music, Image as ImageIcon,
  Film, Camera, MonitorPlay, Mic, Circle, Square, Magnet, ArrowLeft,
  ArrowRight, Grid, CheckCircle2, X, Sliders
} from 'lucide-react';

function formatEditorTime(sec) {
  const s = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

function formatRulerTick(sec) {
  const mins = Math.floor(sec / 60);
  const secs = Math.floor(sec % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const ASPECT_CONFIGS = {
  '16:9': { label: '16:9 YouTube / Ngang', w: 1280, h: 720 },
  '9:16': { label: '9:16 TikTok / Shorts', w: 720, h: 1280 },
  '1:1': { label: '1:1 Vuông (Instagram)', w: 1080, h: 1080 },
  '4:3': { label: '4:3 Cổ điển', w: 960, h: 720 }
};

const COLOR_PRESETS = {
  none: { label: 'Mặc định', brightness: 100, contrast: 100, saturate: 100, hue: 0 },
  cinematic: { label: 'Điện ảnh', brightness: 98, contrast: 120, saturate: 118, hue: -6 },
  vivid: { label: 'Rực rỡ', brightness: 104, contrast: 115, saturate: 145, hue: 0 },
  warm: { label: 'Phim ấm', brightness: 105, contrast: 96, saturate: 88, hue: 12 },
  bw: { label: 'Đen trắng', brightness: 104, contrast: 135, saturate: 0, hue: 0 }
};

export function VideoEditorPage({ tool, onBackHome, onNotify }) {
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const timelineScrollRef = useRef(null);
  const mediaElsRef = useRef({}); // { [mediaId]: { el, kind, duration, w, h } }
  const audioCtxRef = useRef(null);
  const exportDestRef = useRef(null);
  const rafRef = useRef(null);
  const lastTsRef = useRef(performance.now());

  // Recorder inside "Ghi" tab
  const recStreamRef = useRef(null);
  const recMediaRef = useRef(null);
  const recPreviewVidRef = useRef(null);

  // Project metadata & sidebar state
  const [projectName, setProjectName] = useState('Dự án mới');
  const [activeRail, setActiveRail] = useState(() => {
    if (tool?.mode === 'text') return 'text';
    if (tool?.mode === 'crop' || tool?.mode === 'resize') return 'canvas';
    if (tool?.mode === 'rotate' || tool?.mode === 'flip' || tool?.mode === 'speed' || tool?.mode === 'delogo') return 'effects';
    return 'files';
  });
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Canvas settings
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [canvasBg, setCanvasBg] = useState('#000000');
  const [fitMode, setFitMode] = useState('fit'); // 'fit' | 'fill'
  const [showSafeGrid, setShowSafeGrid] = useState(false);

  // Media Library Bin (uploaded videos, images, audio)
  const [mediaBin, setMediaBin] = useState([]);

  // Multi-track Timeline State (Serializable -> supports full Undo/Redo!)
  const [v1Clips, setV1Clips] = useState([]);
  const [textClips, setTextClips] = useState([]);
  const [audioClips, setAudioClips] = useState([]);
  const [selectedRef, setSelectedRef] = useState(null); // { track: 'v1'|'t1'|'a1', id }

  // Undo / Redo History Stacks
  const [pastHistory, setPastHistory] = useState([]);
  const [futureHistory, setFutureHistory] = useState([]);

  // Playback & Timeline Viewport
  const [playhead, setPlayhead] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [pxPerSec, setPxPerSec] = useState(48);
  const [isDraggingOverStage, setIsDraggingOverStage] = useState(false);

  // Active Drag Interaction on Timeline (move clip / trim-left / trim-right / scrub playhead)
  const dragOpRef = useRef(null);

  // Built-in Recorder tab state
  const [recMode, setRecMode] = useState('webcam'); // 'webcam' | 'screen'
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureSec, setCaptureSec] = useState(0);

  // Built-in TTS tab state
  const [ttsText, setTtsText] = useState('Xin chào! Đây là trình chỉnh sửa và cắt ghép video trực tuyến DNU 123Tools.');
  const [ttsRate, setTtsRate] = useState(1);

  // Export Sequence Modal state
  const [exportState, setExportState] = useState({
    active: false,
    progress: 0,
    resolution: '1080p',
    doneUrl: '',
    doneName: ''
  });
  const exportRecorderRef = useRef(null);
  const exportCancelRef = useRef(false);

  // Compute Total Sequence Duration across all 3 tracks
  const totalDuration = useMemo(() => {
    const ends = [
      ...v1Clips.map((c) => c.start + c.duration),
      ...textClips.map((c) => c.start + c.duration),
      ...audioClips.map((c) => c.start + c.duration)
    ];
    return ends.length > 0 ? Math.max(...ends) : 0;
  }, [v1Clips, textClips, audioClips]);

  const hasAnyContent = v1Clips.length > 0 || textClips.length > 0 || audioClips.length > 0;

  // Currently selected clip object
  const selectedClip = useMemo(() => {
    if (!selectedRef) return null;
    if (selectedRef.track === 'v1') return v1Clips.find((c) => c.id === selectedRef.id) || null;
    if (selectedRef.track === 't1') return textClips.find((c) => c.id === selectedRef.id) || null;
    if (selectedRef.track === 'a1') return audioClips.find((c) => c.id === selectedRef.id) || null;
    return null;
  }, [selectedRef, v1Clips, textClips, audioClips]);

  // History helper — push current tracks snapshot before mutating
  const pushHistory = useCallback(() => {
    setPastHistory((prev) => [
      ...prev.slice(-29),
      { v1: v1Clips, t1: textClips, a1: audioClips }
    ]);
    setFutureHistory([]);
  }, [v1Clips, textClips, audioClips]);

  const handleUndo = useCallback(() => {
    setPastHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFutureHistory((f) => [{ v1: v1Clips, t1: textClips, a1: audioClips }, ...f]);
      setV1Clips(last.v1);
      setTextClips(last.t1);
      setAudioClips(last.a1);
      return prev.slice(0, -1);
    });
  }, [v1Clips, textClips, audioClips]);

  const handleRedo = useCallback(() => {
    setFutureHistory((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      setPastHistory((p) => [...p, { v1: v1Clips, t1: textClips, a1: audioClips }]);
      setV1Clips(next.v1);
      setTextClips(next.t1);
      setAudioClips(next.a1);
      return prev.slice(1);
    });
  }, [v1Clips, textClips, audioClips]);

  // Helper: Pause all underlying HTML video/audio elements
  const pauseAllMediaElements = useCallback(() => {
    Object.values(mediaElsRef.current).forEach((entry) => {
      if (entry?.el && typeof entry.el.pause === 'function') {
        try {
          entry.el.pause();
        } catch {}
      }
    });
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      pauseAllMediaElements();
      if (recStreamRef.current) {
        recStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [pauseAllMediaElements]);

  // Capture timer for built-in recorder
  useEffect(() => {
    let iv;
    if (isCapturing) {
      iv = setInterval(() => setCaptureSec((s) => s + 1), 1000);
    } else {
      setCaptureSec(0);
    }
    return () => clearInterval(iv);
  }, [isCapturing]);

  // Append a Media Bin item onto the Timeline
  const appendMediaToTimeline = useCallback(
    (mediaItem, withHistory = true) => {
      if (withHistory) pushHistory();

      if (mediaItem.kind === 'audio') {
        setAudioClips((prev) => {
          const endOfTrack = prev.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
          const newClip = {
            id: `a1-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            mediaId: mediaItem.id,
            kind: 'audio',
            name: mediaItem.name,
            start: Number(endOfTrack.toFixed(2)),
            duration: Number((mediaItem.duration || 10).toFixed(2)),
            sourceOffset: 0,
            sourceDuration: mediaItem.duration || 10,
            volume: 100,
            muted: false
          };
          setSelectedRef({ track: 'a1', id: newClip.id });
          return [...prev, newClip];
        });
      } else {
        setV1Clips((prev) => {
          const endOfTrack = prev.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
          const clipDur = mediaItem.kind === 'image' ? 5 : Math.max(0.5, mediaItem.duration || 5);
          const newClip = {
            id: `v1-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            mediaId: mediaItem.id,
            kind: mediaItem.kind,
            name: mediaItem.name,
            start: Number(endOfTrack.toFixed(2)),
            duration: Number(clipDur.toFixed(2)),
            sourceOffset: 0,
            sourceDuration: mediaItem.kind === 'image' ? 600 : mediaItem.duration || clipDur,
            speed: 1,
            volume: 100,
            muted: false,
            rotation: 0,
            flipH: false,
            flipV: false,
            scale: 100,
            posX: 0,
            posY: 0,
            opacity: 100,
            brightness: 100,
            contrast: 100,
            saturate: 100,
            hue: 0,
            delogo: false,
            delogoX: 40,
            delogoY: 40,
            delogoW: 160,
            delogoH: 60
          };
          setSelectedRef({ track: 'v1', id: newClip.id });
          return [...prev, newClip];
        });
      }
    },
    [pushHistory]
  );

  // Import Multiple Videos / Images / Audio Files (supports multi-file stitching!)
  const handleImportFiles = useCallback(
    (fileList) => {
      const files = Array.from(fileList || []);
      if (files.length === 0) return;

      files.forEach((file) => {
        const url = URL.createObjectURL(file);
        const mediaId = `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

        if (file.type.startsWith('video/')) {
          const vid = document.createElement('video');
          vid.src = url;
          vid.preload = 'auto';
          vid.playsInline = true;
          vid.crossOrigin = 'anonymous';
          vid.muted = false;

          vid.addEventListener('loadedmetadata', () => {
            const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 6;
            const w = vid.videoWidth || 1280;
            const h = vid.videoHeight || 720;
            if (vid.currentTime === 0 && dur > 0.05) {
              vid.currentTime = 0.05;
            }
            mediaElsRef.current[mediaId] = { el: vid, kind: 'video', duration: dur, w, h };

            const item = {
              id: mediaId,
              name: file.name,
              kind: 'video',
              url,
              duration: dur,
              w,
              h
            };
            setMediaBin((prev) => [...prev, item]);
            appendMediaToTimeline(item, false);
            onNotify?.(`Đã thêm video "${file.name}" (${formatRulerTick(dur)}) vào Timeline!`);
          });
          vid.load();
        } else if (file.type.startsWith('image/')) {
          const img = new window.Image();
          img.onload = () => {
            const w = img.naturalWidth || 1280;
            const h = img.naturalHeight || 720;
            mediaElsRef.current[mediaId] = { el: img, kind: 'image', duration: 5, w, h };
            const item = {
              id: mediaId,
              name: file.name,
              kind: 'image',
              url,
              duration: 5,
              w,
              h
            };
            setMediaBin((prev) => [...prev, item]);
            appendMediaToTimeline(item, false);
            onNotify?.(`Đã thêm ảnh "${file.name}" (5s) vào Timeline!`);
          };
          img.src = url;
        } else if (file.type.startsWith('audio/')) {
          const aud = document.createElement('audio');
          aud.src = url;
          aud.preload = 'auto';
          aud.crossOrigin = 'anonymous';

          aud.addEventListener('loadedmetadata', () => {
            const dur = Number.isFinite(aud.duration) && aud.duration > 0 ? aud.duration : 15;
            mediaElsRef.current[mediaId] = { el: aud, kind: 'audio', duration: dur, w: 0, h: 0 };
            const item = {
              id: mediaId,
              name: file.name,
              kind: 'audio',
              url,
              duration: dur,
              w: 0,
              h: 0
            };
            setMediaBin((prev) => [...prev, item]);
            appendMediaToTimeline(item, false);
            onNotify?.(`Đã thêm âm thanh "${file.name}" vào Track A1!`);
          });
          aud.load();
        } else {
          onNotify?.(`Định dạng "${file.name}" chưa hỗ trợ. Hãy chọn Video (MP4/WebM), Ảnh (PNG/JPG) hoặc Nhạc (MP3/WAV).`);
        }
      });
    },
    [appendMediaToTimeline, onNotify]
  );

  // Add Text Clip onto Track T1
  const handleAddTextClip = (presetText = 'Tiêu đề mới') => {
    pushHistory();
    const startAt = Number(playhead.toFixed(2));
    const newText = {
      id: `t1-${Date.now()}`,
      kind: 'text',
      text: presetText,
      start: startAt,
      duration: 4,
      color: '#ffffff',
      size: 46,
      posX: 50,
      posY: 82,
      bg: true
    };
    setTextClips((prev) => [...prev, newText]);
    setSelectedRef({ track: 't1', id: newText.id });
    setActiveRail('text');
    setDrawerOpen(true);
    onNotify?.('Đã thêm lớp Văn bản lên Track T1!');
  };

  // Update Selected Clip properties cleanly
  const updateSelectedClip = useCallback(
    (patch) => {
      if (!selectedRef) return;
      if (selectedRef.track === 'v1') {
        setV1Clips((prev) =>
          prev.map((c) => {
            if (c.id !== selectedRef.id) return c;
            const updated = { ...c, ...patch };
            // If speed changed on a video clip, adjust timeline duration proportionally
            if (patch.speed && c.kind === 'video' && patch.speed !== c.speed) {
              const mediaSpan = c.duration * (c.speed || 1);
              updated.duration = Number(Math.max(0.25, mediaSpan / patch.speed).toFixed(2));
            }
            return updated;
          })
        );
      } else if (selectedRef.track === 't1') {
        setTextClips((prev) =>
          prev.map((c) => (c.id === selectedRef.id ? { ...c, ...patch } : c))
        );
      } else if (selectedRef.track === 'a1') {
        setAudioClips((prev) =>
          prev.map((c) => (c.id === selectedRef.id ? { ...c, ...patch } : c))
        );
      }
    },
    [selectedRef]
  );

  // ================= CORE VIDEO EDITING ACTIONS (SPLIT, DUPLICATE, DELETE, RIPPLE, REORDER) =================

  // 1. SPLIT CLIP AT PLAYHEAD (Cắt đôi clip chính xác tại vị trí Playhead!)
  const handleSplitAtPlayhead = useCallback(() => {
    // Prefer selected clip if playhead intersects it; otherwise pick active V1 clip under playhead
    let targetTrack = selectedRef?.track;
    let targetClip = selectedClip;

    const intersects = (c) => c && playhead > c.start + 0.15 && playhead < c.start + c.duration - 0.15;

    if (!intersects(targetClip)) {
      const activeV1 = v1Clips.find(intersects);
      if (activeV1) {
        targetTrack = 'v1';
        targetClip = activeV1;
      } else {
        const activeA1 = audioClips.find(intersects);
        if (activeA1) {
          targetTrack = 'a1';
          targetClip = activeA1;
        } else {
          const activeT1 = textClips.find(intersects);
          if (activeT1) {
            targetTrack = 't1';
            targetClip = activeT1;
          }
        }
      }
    }

    if (!targetClip || !intersects(targetClip)) {
      onNotify?.('Hãy đưa thanh thời gian (Playhead) vào giữa đoạn clip muốn cắt rồi nhấn Tách (S)!');
      return;
    }

    pushHistory();
    const cutOffsetOnTimeline = Number((playhead - targetClip.start).toFixed(2));
    const rightDur = Number((targetClip.duration - cutOffsetOnTimeline).toFixed(2));

    const leftPart = {
      ...targetClip,
      duration: cutOffsetOnTimeline
    };
    const rightPart = {
      ...targetClip,
      id: `${targetTrack}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      start: Number(playhead.toFixed(2)),
      duration: rightDur,
      sourceOffset:
        targetClip.kind === 'video' || targetClip.kind === 'audio'
          ? Number(((targetClip.sourceOffset || 0) + cutOffsetOnTimeline * (targetClip.speed || 1)).toFixed(2))
          : 0
    };

    const replaceFn = (list) =>
      list.flatMap((c) => (c.id === targetClip.id ? [leftPart, rightPart] : [c]));

    if (targetTrack === 'v1') setV1Clips(replaceFn);
    else if (targetTrack === 't1') setTextClips(replaceFn);
    else if (targetTrack === 'a1') setAudioClips(replaceFn);

    setSelectedRef({ track: targetTrack, id: rightPart.id });
    onNotify?.(`✂ Đã cắt đôi clip tại ${formatEditorTime(playhead)}!`);
  }, [selectedRef, selectedClip, playhead, v1Clips, audioClips, textClips, pushHistory, onNotify]);

  // 2. DUPLICATE SELECTED CLIP
  const handleDuplicateSelected = useCallback(() => {
    if (!selectedClip || !selectedRef) {
      onNotify?.('Vui lòng chọn 1 clip trên Timeline để nhân bản.');
      return;
    }
    pushHistory();
    const clone = {
      ...selectedClip,
      id: `${selectedRef.track}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      start: Number((selectedClip.start + selectedClip.duration).toFixed(2))
    };
    if (selectedRef.track === 'v1') setV1Clips((p) => [...p, clone]);
    else if (selectedRef.track === 't1') setTextClips((p) => [...p, clone]);
    else if (selectedRef.track === 'a1') setAudioClips((p) => [...p, clone]);
    setSelectedRef({ track: selectedRef.track, id: clone.id });
    onNotify?.('Đã nhân bản clip trên Timeline!');
  }, [selectedClip, selectedRef, pushHistory, onNotify]);

  // 3. DELETE SELECTED CLIP
  const handleDeleteSelected = useCallback(() => {
    if (!selectedRef) return;
    pushHistory();
    if (selectedRef.track === 'v1') {
      setV1Clips((p) => p.filter((c) => c.id !== selectedRef.id));
    } else if (selectedRef.track === 't1') {
      setTextClips((p) => p.filter((c) => c.id !== selectedRef.id));
    } else if (selectedRef.track === 'a1') {
      setAudioClips((p) => p.filter((c) => c.id !== selectedRef.id));
    }
    setSelectedRef(null);
    onNotify?.('Đã xóa clip khỏi Timeline!');
  }, [selectedRef, pushHistory, onNotify]);

  // 4. RIPPLE CLOSE GAPS (Ghép sát tất cả các đoạn video V1 liên tiếp không khoảng đen!)
  const handleRippleCloseGaps = useCallback(() => {
    if (v1Clips.length === 0) return;
    pushHistory();
    setV1Clips((prev) => {
      const sorted = [...prev].sort((a, b) => a.start - b.start);
      let cursor = 0;
      return sorted.map((c) => {
        const nextClip = { ...c, start: Number(cursor.toFixed(2)) };
        cursor += c.duration;
        return nextClip;
      });
    });
    onNotify?.('🧲 Đã ghép sát toàn bộ các đoạn video liền mạch không khoảng trống!');
  }, [v1Clips.length, pushHistory, onNotify]);

  // 5. REORDER SELECTED V1 CLIP LEFT / RIGHT
  const handleReorderV1 = (dir) => {
    if (selectedRef?.track !== 'v1' || v1Clips.length < 2) return;
    pushHistory();
    setV1Clips((prev) => {
      const sorted = [...prev].sort((a, b) => a.start - b.start);
      const idx = sorted.findIndex((c) => c.id === selectedRef.id);
      const targetIdx = idx + dir;
      if (idx === -1 || targetIdx < 0 || targetIdx >= sorted.length) return prev;
      [sorted[idx], sorted[targetIdx]] = [sorted[targetIdx], sorted[idx]];
      let cursor = 0;
      return sorted.map((c) => {
        const nextC = { ...c, start: Number(cursor.toFixed(2)) };
        cursor += c.duration;
        return nextC;
      });
    });
  };

  // Keyboard shortcuts (Space = Play/Pause, S/C = Split, Delete = Remove, Ctrl+Z/Y = Undo/Redo)
  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (hasAnyContent) setIsPlaying((p) => !p);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'c') {
        handleSplitAtPlayhead();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedRef) {
          e.preventDefault();
          handleDeleteSelected();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasAnyContent, selectedRef, handleUndo, handleRedo, handleSplitAtPlayhead, handleDeleteSelected]);

  // ================= MAIN MULTI-CLIP CANVAS & AUDIO COMPOSITOR LOOP =================
  useEffect(() => {
    const cfg = ASPECT_CONFIGS[aspectRatio];

    const renderLoop = (now) => {
      const dt = Math.min(0.1, (now - lastTsRef.current) / 1000);
      lastTsRef.current = now;

      // Advance playhead while playing
      let currentT = playhead;
      if (isPlaying && totalDuration > 0) {
        currentT = playhead + dt;
        if (currentT >= totalDuration) {
          if (exportState.active) {
            // Finish Export cleanly at sequence end!
            setIsPlaying(false);
            if (exportRecorderRef.current && exportRecorderRef.current.state === 'recording') {
              exportRecorderRef.current.stop();
            }
          } else {
            currentT = 0;
            setIsPlaying(false);
            pauseAllMediaElements();
          }
        }
        setPlayhead(currentT);
        if (exportState.active && totalDuration > 0) {
          setExportState((prev) => ({
            ...prev,
            progress: Math.min(100, Math.round((currentT / totalDuration) * 100))
          }));
        }
      }

      // Find active V1 clip & A1 clip at currentT
      const activeV1 = v1Clips.find((c) => currentT >= c.start && currentT < c.start + c.duration);
      const activeA1 = audioClips.find((c) => currentT >= c.start && currentT < c.start + c.duration);
      const activeTexts = textClips.filter((c) => currentT >= c.start && currentT < c.start + c.duration);

      // Sync all underlying Video & Audio HTML elements accurately
      const activeMediaIds = new Set();
      if (activeV1?.kind === 'video') activeMediaIds.add(activeV1.mediaId);
      if (activeA1?.kind === 'audio') activeMediaIds.add(activeA1.mediaId);

      Object.entries(mediaElsRef.current).forEach(([mId, entry]) => {
        if (!entry || (entry.kind !== 'video' && entry.kind !== 'audio')) return;
        const el = entry.el;

        if (!activeMediaIds.has(mId)) {
          if (!el.paused) el.pause();
          return;
        }

        const clip = activeV1?.mediaId === mId ? activeV1 : activeA1;
        if (!clip) return;

        const speed = clip.speed || 1;
        const expectedTime = Math.min(
          Math.max(0, (entry.duration || 999) - 0.05),
          (clip.sourceOffset || 0) + (currentT - clip.start) * speed
        );

        el.muted = Boolean(clip.muted);
        el.volume = Math.max(0, Math.min(1, (clip.volume ?? 100) / 100));
        if (Math.abs(el.playbackRate - speed) > 0.01) {
          el.playbackRate = speed;
        }

        if (isPlaying) {
          if (Math.abs(el.currentTime - expectedTime) > 0.35) {
            el.currentTime = expectedTime;
          }
          if (el.paused) {
            el.play().catch(() => {});
          }
        } else {
          if (!el.paused) el.pause();
          if (Math.abs(el.currentTime - expectedTime) > 0.08) {
            el.currentTime = expectedTime;
          }
        }
      });

      // Paint Program Canvas
      const canvas = canvasRef.current;
      if (canvas) {
        if (canvas.width !== cfg.w || canvas.height !== cfg.h) {
          canvas.width = cfg.w;
          canvas.height = cfg.h;
        }
        const ctx = canvas.getContext('2d');
        const w = canvas.width;
        const h = canvas.height;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        ctx.save();
        ctx.fillStyle = canvasBg;
        ctx.fillRect(0, 0, w, h);

        // Render active V1 clip (Video or Image)
        if (activeV1) {
          const mediaEntry = mediaElsRef.current[activeV1.mediaId];
          const el = mediaEntry?.el;
          const ready =
            (activeV1.kind === 'image' && el && el.complete) ||
            (activeV1.kind === 'video' && el && el.readyState >= 2);

          if (ready) {
            const srcW = activeV1.kind === 'image' ? el.naturalWidth || w : el.videoWidth || w;
            const srcH = activeV1.kind === 'image' ? el.naturalHeight || h : el.videoHeight || h;
            const isVertical = srcH > srcW;

            ctx.save();
            ctx.globalAlpha = (activeV1.opacity ?? 100) / 100;
            ctx.filter = `brightness(${activeV1.brightness ?? 100}%) contrast(${activeV1.contrast ?? 100}%) saturate(${activeV1.saturate ?? 100}%) hue-rotate(${activeV1.hue ?? 0}deg)`;

            ctx.translate(w / 2 + (activeV1.posX || 0), h / 2 + (activeV1.posY || 0));
            ctx.rotate(((activeV1.rotation || 0) * Math.PI) / 180);
            const userScale = (activeV1.scale ?? 100) / 100;
            ctx.scale((activeV1.flipH ? -1 : 1) * userScale, (activeV1.flipV ? -1 : 1) * userScale);

            const baseScale =
              fitMode === 'fill' && !isVertical
                ? Math.max(w / srcW, h / srcH)
                : Math.min(w / srcW, h / srcH);
            const dw = srcW * baseScale;
            const dh = srcH * baseScale;
            ctx.drawImage(el, -dw / 2, -dh / 2, dw, dh);

            if (activeV1.delogo) {
              ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
              ctx.fillRect(-w / 2 + activeV1.delogoX, -h / 2 + activeV1.delogoY, activeV1.delogoW, activeV1.delogoH);
            }
            ctx.restore();
          }
        }

        // Render active T1 Text Overlays
        activeTexts.forEach((tc) => {
          if (!tc.text?.trim()) return;
          ctx.save();
          ctx.font = `700 ${tc.size || 44}px "Be Vietnam Pro", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const tx = ((tc.posX ?? 50) / 100) * w;
          const ty = ((tc.posY ?? 82) / 100) * h;
          const metrics = ctx.measureText(tc.text);
          const padX = 24;
          const boxH = (tc.size || 44) * 1.38;

          if (tc.bg) {
            ctx.fillStyle = 'rgba(10, 12, 18, 0.74)';
            ctx.fillRect(tx - metrics.width / 2 - padX, ty - boxH / 2, metrics.width + padX * 2, boxH);
          }
          ctx.fillStyle = tc.color || '#ffffff';
          ctx.fillText(tc.text, tx, ty);
          ctx.restore();
        });

        // Safe Margin Grid overlay (not recorded during export)
        if (showSafeGrid && !exportState.active) {
          ctx.strokeStyle = 'rgba(255,255,255,0.35)';
          ctx.lineWidth = 1;
          ctx.strokeRect(w * 0.05, h * 0.05, w * 0.9, h * 0.9);
          ctx.strokeRect(w * 0.1, h * 0.1, w * 0.8, h * 0.8);
        }

        ctx.restore();
      }

      rafRef.current = requestAnimationFrame(renderLoop);
    };

    lastTsRef.current = performance.now();
    rafRef.current = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [
    playhead, isPlaying, totalDuration, v1Clips, textClips, audioClips,
    aspectRatio, canvasBg, fitMode, showSafeGrid, exportState.active, pauseAllMediaElements
  ]);

  // ================= TIMELINE POINTER DRAGGING (SCRUB / MOVE CLIP / TRIM IN / TRIM OUT) =================
  const handleTimelineMouseMove = useCallback(
    (e) => {
      const op = dragOpRef.current;
      if (!op) return;

      if (op.type === 'scrub') {
        const container = timelineScrollRef.current;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        const x = Math.max(0, e.clientX - rect.left + container.scrollLeft - 68);
        setPlayhead(Number((x / pxPerSec).toFixed(2)));
        return;
      }

      const deltaPx = e.clientX - op.startClientX;
      const deltaSec = deltaPx / pxPerSec;

      const updateTrack = (setter) => {
        setter((prev) =>
          prev.map((c) => {
            if (c.id !== op.clipId) return c;

            if (op.type === 'move') {
              let nextStart = Math.max(0, op.origStart + deltaSec);
              // Magnetic snap to 0, playhead, or sibling clip edges (within 0.2s)
              const snapTargets = [0, playhead];
              prev.forEach((other) => {
                if (other.id !== c.id) {
                  snapTargets.push(other.start, other.start + other.duration);
                }
              });
              for (const snapT of snapTargets) {
                if (Math.abs(nextStart - snapT) < 0.18) {
                  nextStart = snapT;
                  break;
                }
                if (Math.abs(nextStart + c.duration - snapT) < 0.18) {
                  nextStart = Math.max(0, snapT - c.duration);
                  break;
                }
              }
              return { ...c, start: Number(nextStart.toFixed(2)) };
            }

            if (op.type === 'trim-left') {
              const speed = c.speed || 1;
              const maxTrimRight = op.origDuration - 0.25;
              const minTrimLeft =
                c.kind === 'video' || c.kind === 'audio'
                  ? -(op.origSourceOffset / speed)
                  : -op.origStart;
              const clampedDelta = Math.max(
                Math.max(-op.origStart, minTrimLeft),
                Math.min(maxTrimRight, deltaSec)
              );
              const nextStart = Number((op.origStart + clampedDelta).toFixed(2));
              const nextDur = Number((op.origDuration - clampedDelta).toFixed(2));
              const nextOffset =
                c.kind === 'video' || c.kind === 'audio'
                  ? Number(Math.max(0, op.origSourceOffset + clampedDelta * speed).toFixed(2))
                  : 0;
              return { ...c, start: nextStart, duration: nextDur, sourceOffset: nextOffset };
            }

            if (op.type === 'trim-right') {
              const speed = c.speed || 1;
              const maxDur =
                c.kind === 'video' || c.kind === 'audio'
                  ? Math.max(0.25, (c.sourceDuration - (c.sourceOffset || 0)) / speed)
                  : 600;
              const nextDur = Number(
                Math.max(0.25, Math.min(maxDur, op.origDuration + deltaSec)).toFixed(2)
              );
              return { ...c, duration: nextDur };
            }

            return c;
          })
        );
      };

      if (op.track === 'v1') updateTrack(setV1Clips);
      else if (op.track === 't1') updateTrack(setTextClips);
      else if (op.track === 'a1') updateTrack(setAudioClips);
    },
    [pxPerSec, playhead]
  );

  const handleTimelineMouseUp = useCallback(() => {
    dragOpRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleTimelineMouseMove);
    window.addEventListener('mouseup', handleTimelineMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleTimelineMouseMove);
      window.removeEventListener('mouseup', handleTimelineMouseUp);
    };
  }, [handleTimelineMouseMove, handleTimelineMouseUp]);

  const startClipDrag = (e, type, track, clip) => {
    e.stopPropagation();
    pushHistory();
    setSelectedRef({ track, id: clip.id });
    dragOpRef.current = {
      type,
      track,
      clipId: clip.id,
      startClientX: e.clientX,
      origStart: clip.start,
      origDuration: clip.duration,
      origSourceOffset: clip.sourceOffset || 0
    };
  };

  // Built-in Recorder inside "Ghi" Sidebar Tab -> Drops straight onto Timeline!
  const handleStartBuiltInCapture = async () => {
    try {
      const stream =
        recMode === 'screen'
          ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
          : await navigator.mediaDevices.getUserMedia({ video: true, audio: true });

      recStreamRef.current = stream;
      if (recPreviewVidRef.current) {
        recPreviewVidRef.current.srcObject = stream;
        recPreviewVidRef.current.play().catch(() => {});
      }
      const chunks = [];
      const rec = new MediaRecorder(stream, { mimeType: 'video/webm' });
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: 'video/webm' });
        const file = new File([blob], `BanGhi-${recMode}-${Date.now()}.webm`, { type: 'video/webm' });
        handleImportFiles([file]);
        setIsCapturing(false);
      };
      recMediaRef.current = rec;
      rec.start();
      setIsCapturing(true);
    } catch {
      onNotify?.('Trình duyệt chưa cấp quyền ghi hình hoặc đã hủy.');
    }
  };

  const handleStopBuiltInCapture = () => {
    if (recMediaRef.current && recMediaRef.current.state === 'recording') {
      recMediaRef.current.stop();
    }
  };

  // ================= REAL FULL-SEQUENCE EXPORT (VIDEO + MIXED AUDIO -> .WEBM) =================
  const handleStartExport = () => {
    if (!hasAnyContent || totalDuration <= 0) {
      onNotify?.('Timeline đang trống. Hãy thêm ít nhất 1 video hoặc ảnh trước khi Xuất!');
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    exportCancelRef.current = false;
    pauseAllMediaElements();
    setPlayhead(0);

    try {
      // Combine Canvas video track + Web Audio mixed stream from all media elements
      const canvasStream = canvas.captureStream(30);
      const tracks = [...canvasStream.getVideoTracks()];

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          if (!audioCtxRef.current) {
            audioCtxRef.current = new AudioCtx();
          }
          const actx = audioCtxRef.current;
          if (actx.state === 'suspended') actx.resume();
          const dest = actx.createMediaStreamDestination();
          exportDestRef.current = dest;

          Object.values(mediaElsRef.current).forEach((entry) => {
            if (entry && (entry.kind === 'video' || entry.kind === 'audio') && entry.el) {
              if (!entry.el._dnuAudioNode) {
                const srcNode = actx.createMediaElementSource(entry.el);
                srcNode.connect(actx.destination);
                entry.el._dnuAudioNode = srcNode;
              }
              try {
                entry.el._dnuAudioNode.connect(dest);
              } catch {}
            }
          });
          tracks.push(...dest.stream.getAudioTracks());
        }
      } catch {}

      const combinedStream = new MediaStream(tracks);
      const bitrate = exportState.resolution === '1080p' ? 12000000 : 7500000;
      let rec;
      try {
        rec = new MediaRecorder(combinedStream, {
          mimeType: 'video/webm;codecs=vp9,opus',
          videoBitsPerSecond: bitrate
        });
      } catch {
        rec = new MediaRecorder(combinedStream, {
          mimeType: 'video/webm',
          videoBitsPerSecond: bitrate
        });
      }

      const chunks = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        pauseAllMediaElements();
        if (exportCancelRef.current) {
          setExportState((prev) => ({ ...prev, active: false, progress: 0 }));
          return;
        }
        const blob = new Blob(chunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const filename = `${(projectName || 'dnu-video').replace(/[^a-zA-Z0-9-_]/g, '_')}-${Date.now()}.webm`;
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        setExportState((prev) => ({
          ...prev,
          active: false,
          progress: 100,
          doneUrl: url,
          doneName: filename
        }));
        onNotify?.(`Đã xuất xong video "${filename}"!`);
      };

      exportRecorderRef.current = rec;
      setExportState((prev) => ({ ...prev, active: true, progress: 0, doneUrl: '' }));
      rec.start();
      setIsPlaying(true);
    } catch {
      onNotify?.('Trình duyệt không hỗ trợ xuất video WebM.');
    }
  };

  const handleCancelExport = () => {
    exportCancelRef.current = true;
    setIsPlaying(false);
    if (exportRecorderRef.current && exportRecorderRef.current.state === 'recording') {
      exportRecorderRef.current.stop();
    }
    setExportState((prev) => ({ ...prev, active: false, progress: 0 }));
  };

  const handleSnapshotPng = () => {
    const c = canvasRef.current;
    if (!c) return;
    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `frame-${formatRulerTick(playhead).replace(':', '-')}.png`;
    a.click();
    onNotify?.('Đã chụp khung hình hiện tại ra file PNG!');
  };

  // Fit entire sequence neatly into visible timeline width
  const handleFitTimelineZoom = () => {
    const scroller = timelineScrollRef.current;
    if (!scroller || totalDuration <= 0) return;
    const availW = Math.max(300, scroller.clientWidth - 110);
    setPxPerSec(Math.max(12, Math.min(120, Math.floor(availW / totalDuration))));
  };

  // Ruler duration & tick calculation
  const timelineVisualSec = Math.max(30, Math.ceil(totalDuration + 15));
  const tickStep = pxPerSec >= 75 ? 1 : pxPerSec >= 35 ? 5 : 10;
  const rulerTicks = [];
  for (let s = 0; s <= timelineVisualSec; s += tickStep) {
    rulerTicks.push(s);
  }

  const toggleRailTab = (tabId) => {
    if (activeRail === tabId && drawerOpen) {
      setDrawerOpen(false);
    } else {
      setActiveRail(tabId);
      setDrawerOpen(true);
    }
  };

  return (
    <div
      className={`ve-app-shell ${isDraggingOverStage ? 'drag-active' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOverStage(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setIsDraggingOverStage(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingOverStage(false);
        if (e.dataTransfer?.files?.length) {
          handleImportFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Hidden Multi-File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,image/*,audio/*"
        multiple
        hidden
        onChange={(e) => {
          handleImportFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* 1. STANDALONE EDITOR TOP HEADER (NO HOMEPAGE CHROME) */}
      <header className="ve-topbar">
        <div className="ve-topbar-left">
          <button
            type="button"
            className="ve-brand-btn"
            onClick={onBackHome}
            title="Quay về cổng công cụ DNU 123Tools"
          >
            <span className="ve-brand-dots">
              <i style={{ background: '#38bdf8' }} />
              <i style={{ background: '#f43f5e' }} />
              <i style={{ background: '#eab308' }} />
              <i style={{ background: '#22c55e' }} />
            </span>
            <strong>123TOOLS</strong>
          </button>

          <button type="button" className="ve-crumb-btn" onClick={onBackHome}>
            <Folder size={14} />
            <span>Dự án của tôi</span>
          </button>

          <span className="ve-crumb-sep">/</span>

          <input
            type="text"
            className="ve-project-input"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Tên dự án"
          />
        </div>

        <div className="ve-topbar-right">
          <button
            type="button"
            className="ve-icon-action"
            disabled={pastHistory.length === 0}
            onClick={handleUndo}
            title="Hoàn tác (Ctrl+Z)"
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            className="ve-icon-action"
            disabled={futureHistory.length === 0}
            onClick={handleRedo}
            title="Làm lại (Ctrl+Y)"
          >
            <Redo2 size={16} />
          </button>

          <span className="ve-divider-v" />

          <select
            className="ve-ratio-pill"
            value={aspectRatio}
            onChange={(e) => setAspectRatio(e.target.value)}
            title="Tỷ lệ khung hình xuất"
            aria-label="Tỷ lệ khung hình"
          >
            <option value="16:9">16:9 HD</option>
            <option value="9:16">9:16 TikTok</option>
            <option value="1:1">1:1 Vuông</option>
            <option value="4:3">4:3</option>
          </select>

          <button
            type="button"
            className="ve-btn-ghost"
            onClick={handleSnapshotPng}
            disabled={!hasAnyContent}
            title="Chụp khung hình hiện tại ra ảnh PNG"
          >
            <ImageIcon size={14} />
            <span>Chụp PNG</span>
          </button>

          <button
            type="button"
            className="ve-btn-export"
            onClick={handleStartExport}
            disabled={!hasAnyContent || exportState.active}
          >
            <Download size={14} />
            <span>{exportState.active ? `Đang xuất ${exportState.progress}%` : 'Xuất'}</span>
          </button>
        </div>
      </header>

      {/* 2. MIDDLE EDITOR BODY: LEFT RAIL + COLLAPSIBLE DRAWER + CENTER STAGE */}
      <div className="ve-body">
        {/* Far-Left Vertical Icon Rail (Exact 123apps 6 Tabs) */}
        <aside className="ve-left-rail">
          {[
            { id: 'files', label: 'Tệp của tôi', Icon: Folder },
            { id: 'effects', label: 'Chỉnh sửa', Icon: Sliders },
            { id: 'text', label: 'Văn bản', Icon: Type },
            { id: 'canvas', label: 'Khung vẽ', Icon: Frame },
            { id: 'record', label: 'Ghi', Icon: Video },
            { id: 'tts', label: 'Đọc văn bản', Icon: MessageSquare }
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`ve-rail-btn ${activeRail === id && drawerOpen ? 'active' : ''}`}
              onClick={() => toggleRailTab(id)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          ))}
        </aside>

        {/* Expandable Side Panel Drawer */}
        {drawerOpen && (
          <aside className="ve-side-drawer">
            <div className="ve-drawer-head">
              <strong>
                {activeRail === 'files' && 'Tệp của tôi (Media Bin)'}
                {activeRail === 'effects' && 'Chỉnh sửa & Hiệu ứng Clip'}
                {activeRail === 'text' && 'Văn bản & Phụ đề (Track T1)'}
                {activeRail === 'canvas' && 'Khung vẽ & Tỷ lệ (Canvas)'}
                {activeRail === 'record' && 'Ghi hình trực tiếp'}
                {activeRail === 'tts' && 'Đọc văn bản (TTS)'}
              </strong>
              <button
                type="button"
                className="ve-drawer-close"
                onClick={() => setDrawerOpen(false)}
              >
                <X size={15} />
              </button>
            </div>

            <div className="ve-drawer-content">
              {/* TAB 1: MY FILES / MEDIA BIN */}
              {activeRail === 'files' && (
                <div className="ve-drawer-stack">
                  <button
                    type="button"
                    className="ve-upload-btn-wide"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <FolderUp size={16} />
                    <span>Thêm Video / Ảnh / Nhạc nền</span>
                  </button>
                  <p className="ve-hint-text">
                    Chọn nhiều video cùng lúc để ghép nối liên tiếp trên Timeline V1, hoặc nạp thêm nhạc MP3 vào Track A1.
                  </p>

                  {mediaBin.length === 0 ? (
                    <div className="ve-empty-bin">Chưa có tệp nào được nạp.</div>
                  ) : (
                    <div className="ve-bin-grid">
                      {mediaBin.map((item) => (
                        <div key={item.id} className="ve-bin-card">
                          <div className="ve-bin-icon">
                            {item.kind === 'video' && <Film size={16} />}
                            {item.kind === 'image' && <ImageIcon size={16} />}
                            {item.kind === 'audio' && <Music size={16} />}
                          </div>
                          <div className="ve-bin-info">
                            <strong title={item.name}>{item.name}</strong>
                            <span>
                              {item.kind.toUpperCase()} • {formatRulerTick(item.duration)}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="ve-bin-add"
                            title="Ghép thêm vào cuối Timeline"
                            onClick={() => appendMediaToTimeline(item)}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: CLIP EFFECTS, TRANSFORM, SPEED, VOLUME, COLOR, DELOGO */}
              {activeRail === 'effects' && (
                <div className="ve-drawer-stack">
                  {!selectedClip || selectedRef?.track !== 'v1' ? (
                    <div className="ve-empty-bin">
                      Hãy nhấp chọn 1 đoạn Video hoặc Ảnh trên thanh Timeline (Track V1) để chỉnh sửa tốc độ, xoay, lật, âm lượng và màu sắc.
                    </div>
                  ) : (
                    <>
                      <div className="ve-prop-section">
                        <div className="ve-prop-label">Sắp xếp thứ tự ghép clip</div>
                        <div className="ve-btn-row">
                          <button type="button" className="ve-mini-btn" onClick={() => handleReorderV1(-1)}>
                            <ArrowLeft size={13} /> Đẩy lên trước
                          </button>
                          <button type="button" className="ve-mini-btn" onClick={() => handleReorderV1(1)}>
                            Đẩy ra sau <ArrowRight size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="ve-prop-section">
                        <div className="ve-prop-label">Xoay & Lật khung hình</div>
                        <div className="ve-btn-row">
                          <button
                            type="button"
                            className="ve-mini-btn"
                            onClick={() =>
                              updateSelectedClip({ rotation: ((selectedClip.rotation || 0) + 90) % 360 })
                            }
                          >
                            <RotateCw size={13} /> Xoay ({selectedClip.rotation || 0}°)
                          </button>
                          <button
                            type="button"
                            className={`ve-mini-btn ${selectedClip.flipH ? 'active' : ''}`}
                            onClick={() => updateSelectedClip({ flipH: !selectedClip.flipH })}
                          >
                            <FlipHorizontal size={13} /> Lật ngang
                          </button>
                          <button
                            type="button"
                            className={`ve-mini-btn ${selectedClip.flipV ? 'active' : ''}`}
                            onClick={() => updateSelectedClip({ flipV: !selectedClip.flipV })}
                          >
                            <FlipVertical size={13} /> Lật dọc
                          </button>
                        </div>
                      </div>

                      {selectedClip.kind === 'video' && (
                        <>
                          <div className="ve-prop-section">
                            <div className="ve-slider-row">
                              <span>Tốc độ phát (Speed)</span>
                              <strong>{selectedClip.speed || 1}x</strong>
                            </div>
                            <input
                              type="range"
                              min="0.25"
                              max="4"
                              step="0.25"
                              value={selectedClip.speed || 1}
                              onChange={(e) => updateSelectedClip({ speed: Number(e.target.value) })}
                            />
                          </div>

                          <div className="ve-prop-section">
                            <div className="ve-slider-row">
                              <span>Âm lượng clip</span>
                              <strong>{selectedClip.volume ?? 100}%</strong>
                            </div>
                            <input
                              type="range"
                              min="0"
                              max="100"
                              step="5"
                              value={selectedClip.volume ?? 100}
                              onChange={(e) => updateSelectedClip({ volume: Number(e.target.value) })}
                            />
                          </div>
                        </>
                      )}

                      <div className="ve-prop-section">
                        <div className="ve-slider-row">
                          <span>Thu phóng (Scale)</span>
                          <strong>{selectedClip.scale ?? 100}%</strong>
                        </div>
                        <input
                          type="range"
                          min="25"
                          max="200"
                          value={selectedClip.scale ?? 100}
                          onChange={(e) => updateSelectedClip({ scale: Number(e.target.value) })}
                        />
                      </div>

                      <div className="ve-prop-section">
                        <div className="ve-prop-label">Bộ lọc màu (Color Presets)</div>
                        <div className="ve-btn-row">
                          {Object.entries(COLOR_PRESETS).map(([k, p]) => (
                            <button
                              key={k}
                              type="button"
                              className="ve-mini-btn"
                              onClick={() =>
                                updateSelectedClip({
                                  brightness: p.brightness,
                                  contrast: p.contrast,
                                  saturate: p.saturate,
                                  hue: p.hue
                                })
                              }
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                        <div className="ve-slider-row mt-2">
                          <span>Độ sáng</span>
                          <strong>{selectedClip.brightness ?? 100}%</strong>
                        </div>
                        <input
                          type="range"
                          min="50"
                          max="160"
                          value={selectedClip.brightness ?? 100}
                          onChange={(e) => updateSelectedClip({ brightness: Number(e.target.value) })}
                        />
                        <div className="ve-slider-row mt-2">
                          <span>Tương phản</span>
                          <strong>{selectedClip.contrast ?? 100}%</strong>
                        </div>
                        <input
                          type="range"
                          min="50"
                          max="180"
                          value={selectedClip.contrast ?? 100}
                          onChange={(e) => updateSelectedClip({ contrast: Number(e.target.value) })}
                        />
                      </div>

                      <div className="ve-prop-section">
                        <label className="ve-check-row">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedClip.delogo)}
                            onChange={(e) => updateSelectedClip({ delogo: e.target.checked })}
                          />
                          <span>Che / Làm mờ Logo trên clip</span>
                        </label>
                        {selectedClip.delogo && (
                          <div className="ve-dual-sliders mt-2">
                            <input
                              type="range"
                              min="0"
                              max="1100"
                              value={selectedClip.delogoX ?? 40}
                              onChange={(e) => updateSelectedClip({ delogoX: Number(e.target.value) })}
                            />
                            <input
                              type="range"
                              min="0"
                              max="640"
                              value={selectedClip.delogoY ?? 40}
                              onChange={(e) => updateSelectedClip({ delogoY: Number(e.target.value) })}
                            />
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 3: TEXT OVERLAYS (TRACK T1) */}
              {activeRail === 'text' && (
                <div className="ve-drawer-stack">
                  <button
                    type="button"
                    className="ve-upload-btn-wide"
                    onClick={() => handleAddTextClip('Tiêu đề video')}
                  >
                    <Plus size={16} />
                    <span>Thêm lớp chữ mới vào Timeline</span>
                  </button>

                  {selectedRef?.track === 't1' && selectedClip ? (
                    <div className="ve-prop-section">
                      <div className="ve-prop-label">Chỉnh sửa chữ đang chọn</div>
                      <input
                        type="text"
                        className="ve-text-input"
                        value={selectedClip.text}
                        onChange={(e) => updateSelectedClip({ text: e.target.value })}
                      />
                      <div className="ve-slider-row mt-2">
                        <span>Cỡ chữ</span>
                        <strong>{selectedClip.size}px</strong>
                      </div>
                      <input
                        type="range"
                        min="18"
                        max="96"
                        value={selectedClip.size}
                        onChange={(e) => updateSelectedClip({ size: Number(e.target.value) })}
                      />
                      <div className="ve-slider-row mt-2">
                        <span>Vị trí ngang (X)</span>
                        <strong>{selectedClip.posX}%</strong>
                      </div>
                      <input
                        type="range"
                        min="10"
                        max="90"
                        value={selectedClip.posX}
                        onChange={(e) => updateSelectedClip({ posX: Number(e.target.value) })}
                      />
                      <div className="ve-slider-row mt-2">
                        <span>Vị trí dọc (Y)</span>
                        <strong>{selectedClip.posY}%</strong>
                      </div>
                      <input
                        type="range"
                        min="10"
                        max="92"
                        value={selectedClip.posY}
                        onChange={(e) => updateSelectedClip({ posY: Number(e.target.value) })}
                      />
                      <div className="ve-btn-row mt-2">
                        <label className="ve-color-pick">
                          <span>Màu chữ</span>
                          <input
                            type="color"
                            value={selectedClip.color}
                            onChange={(e) => updateSelectedClip({ color: e.target.value })}
                          />
                        </label>
                        <label className="ve-check-row">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedClip.bg)}
                            onChange={(e) => updateSelectedClip({ bg: e.target.checked })}
                          />
                          <span>Nền tối</span>
                        </label>
                      </div>
                    </div>
                  ) : (
                    <p className="ve-hint-text">
                      Bấm nút trên để thêm phụ đề/tiêu đề tại vị trí Playhead hiện tại, sau đó kéo cạnh clip T1 để chỉnh thời gian xuất hiện.
                    </p>
                  )}
                </div>
              )}

              {/* TAB 4: CANVAS / ASPECT RATIO */}
              {activeRail === 'canvas' && (
                <div className="ve-drawer-stack">
                  <div className="ve-prop-section">
                    <div className="ve-prop-label">Tỷ lệ khung hình (Aspect Ratio)</div>
                    <div className="ve-ratio-grid">
                      {Object.entries(ASPECT_CONFIGS).map(([key, cfg]) => (
                        <button
                          key={key}
                          type="button"
                          className={`ve-mini-btn ${aspectRatio === key ? 'active' : ''}`}
                          onClick={() => setAspectRatio(key)}
                        >
                          {cfg.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="ve-prop-section">
                    <div className="ve-prop-label">Chế độ khớp khung hình</div>
                    <div className="ve-btn-row">
                      <button
                        type="button"
                        className={`ve-mini-btn ${fitMode === 'fit' ? 'active' : ''}`}
                        onClick={() => setFitMode('fit')}
                      >
                        Fit (Giữ nguyên ảnh)
                      </button>
                      <button
                        type="button"
                        className={`ve-mini-btn ${fitMode === 'fill' ? 'active' : ''}`}
                        onClick={() => setFitMode('fill')}
                      >
                        Fill (Tràn khung)
                      </button>
                    </div>
                  </div>

                  <div className="ve-prop-section">
                    <div className="ve-btn-row">
                      <label className="ve-color-pick">
                        <span>Màu nền Canvas</span>
                        <input
                          type="color"
                          value={canvasBg}
                          onChange={(e) => setCanvasBg(e.target.value)}
                        />
                      </label>
                      <label className="ve-check-row">
                        <input
                          type="checkbox"
                          checked={showSafeGrid}
                          onChange={(e) => setShowSafeGrid(e.target.checked)}
                        />
                        <span>Lưới căn lề</span>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: BUILT-IN WEBCAM / SCREEN RECORDER */}
              {activeRail === 'record' && (
                <div className="ve-drawer-stack">
                  <div className="ve-btn-row">
                    <button
                      type="button"
                      className={`ve-mini-btn ${recMode === 'webcam' ? 'active' : ''}`}
                      onClick={() => setRecMode('webcam')}
                    >
                      <Camera size={13} /> Webcam
                    </button>
                    <button
                      type="button"
                      className={`ve-mini-btn ${recMode === 'screen' ? 'active' : ''}`}
                      onClick={() => setRecMode('screen')}
                    >
                      <MonitorPlay size={13} /> Màn hình
                    </button>
                  </div>
                  <video ref={recPreviewVidRef} muted playsInline className="ve-rec-preview" />
                  {!isCapturing ? (
                    <button
                      type="button"
                      className="ve-upload-btn-wide"
                      onClick={handleStartBuiltInCapture}
                    >
                      <Circle size={14} /> Bắt đầu ghi & ghép vào Timeline
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="ve-btn-danger-wide"
                      onClick={handleStopBuiltInCapture}
                    >
                      <Square size={14} /> Dừng ghi ({formatRulerTick(captureSec)})
                    </button>
                  )}
                </div>
              )}

              {/* TAB 6: TEXT TO SPEECH */}
              {activeRail === 'tts' && (
                <div className="ve-drawer-stack">
                  <textarea
                    rows={5}
                    className="ve-text-input"
                    value={ttsText}
                    onChange={(e) => setTtsText(e.target.value)}
                    placeholder="Nhập văn bản cần đọc..."
                  />
                  <div className="ve-slider-row">
                    <span>Tốc độ đọc</span>
                    <strong>{ttsRate}x</strong>
                  </div>
                  <input
                    type="range"
                    min="0.6"
                    max="1.8"
                    step="0.1"
                    value={ttsRate}
                    onChange={(e) => setTtsRate(Number(e.target.value))}
                  />
                  <button
                    type="button"
                    className="ve-upload-btn-wide"
                    onClick={() => {
                      if (!('speechSynthesis' in window)) return;
                      window.speechSynthesis.cancel();
                      const u = new SpeechSynthesisUtterance(ttsText);
                      u.rate = ttsRate;
                      u.lang = 'vi-VN';
                      window.speechSynthesis.speak(u);
                    }}
                  >
                    <Play size={14} /> Nghe thử giọng đọc
                  </button>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Center Preview Stage (Exact 123apps Empty Dropzone -> Full Live Multi-Clip Canvas) */}
        <main className="ve-stage">
          {!hasAnyContent ? (
            <div
              className="ve-dropzone-card"
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && fileInputRef.current?.click()}
            >
              <FolderUp size={38} className="ve-drop-icon" />
              <h2>Thêm tệp</h2>
              <p>hoặc kéo và thả tệp vào đây</p>
              <span className="ve-drop-sub">
                Hỗ trợ kéo thả cùng lúc nhiều Video (MP4, WebM), Ảnh (PNG, JPG) & Nhạc nền (MP3, WAV) để cắt ghép
              </span>
            </div>
          ) : (
            <div className="ve-canvas-wrap">
              <canvas ref={canvasRef} className="ve-stage-canvas" />
            </div>
          )}

          {/* Export Progress Overlay Modal */}
          {exportState.active && (
            <div className="ve-export-overlay">
              <div className="ve-export-modal">
                <h3>Đang kết xuất Video ({aspectRatio})...</h3>
                <p>
                  Đang ghép tất cả các đoạn cắt, lớp chữ & âm thanh theo thời gian thực ({exportState.progress}%)
                </p>
                <div className="ve-progress-track">
                  <div className="ve-progress-fill" style={{ width: `${exportState.progress}%` }} />
                </div>
                <button type="button" className="ve-mini-btn" onClick={handleCancelExport}>
                  Hủy xuất
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* 3. BOTTOM MULTI-TRACK TIMELINE DOCK (EXACT 123APPS LAYOUT) */}
      <section className="ve-timeline-dock">
        {/* Timeline Action Toolbar */}
        <div className="ve-tl-toolbar">
          {/* Left: Split, Duplicate, Delete, Ripple Close Gaps, Mute */}
          <div className="ve-tl-tools-left">
            <button
              type="button"
              className="ve-tl-btn"
              disabled={!hasAnyContent}
              onClick={handleSplitAtPlayhead}
              title="Tách / Cắt đôi clip tại Playhead (Phím S)"
            >
              <Scissors size={15} />
              <span>Tách</span>
            </button>
            <button
              type="button"
              className="ve-tl-btn"
              disabled={!selectedClip}
              onClick={handleDuplicateSelected}
              title="Nhân bản clip đang chọn"
            >
              <Copy size={15} />
            </button>
            <button
              type="button"
              className="ve-tl-btn"
              disabled={!selectedClip}
              onClick={handleDeleteSelected}
              title="Xóa clip đang chọn (Phím Delete)"
            >
              <Trash2 size={15} />
            </button>
            <span className="ve-divider-v" />
            <button
              type="button"
              className="ve-tl-btn"
              disabled={v1Clips.length === 0}
              onClick={handleRippleCloseGaps}
              title="Ghép sát tất cả các đoạn video liên tiếp không để khoảng đen"
            >
              <Magnet size={15} />
              <span>Ghép sát</span>
            </button>
            <button
              type="button"
              className={`ve-tl-btn ${selectedClip?.muted ? 'active-red' : ''}`}
              disabled={!selectedClip || selectedRef?.track === 't1'}
              onClick={() => updateSelectedClip({ muted: !selectedClip?.muted })}
              title="Tắt / Bật tiếng clip đang chọn"
            >
              {selectedClip?.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
            <button
              type="button"
              className="ve-tl-btn"
              onClick={() => fileInputRef.current?.click()}
              title="Thêm thêm Video / Ảnh / Nhạc vào Timeline"
            >
              <Plus size={15} />
              <span>Thêm tệp</span>
            </button>
          </div>

          {/* Center: Timecode + Play/Pause Transport (Exact Screenshot Match) */}
          <div className="ve-tl-transport">
            <span className="ve-timecode">{formatEditorTime(playhead)}</span>
            <button
              type="button"
              className="ve-tl-btn"
              disabled={!hasAnyContent}
              onClick={() => setPlayhead((p) => Math.max(0, Number((p - 5).toFixed(2))))}
              title="Lùi 5 giây"
            >
              <SkipBack size={15} />
            </button>
            <button
              type="button"
              className="ve-tl-play-btn"
              disabled={!hasAnyContent}
              onClick={() => {
                if (playhead >= totalDuration && totalDuration > 0) setPlayhead(0);
                setIsPlaying((p) => !p);
              }}
              title="Phát / Tạm dừng (Phím Space)"
            >
              {isPlaying ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button
              type="button"
              className="ve-tl-btn"
              disabled={!hasAnyContent}
              onClick={() => setPlayhead((p) => Math.min(totalDuration, Number((p + 5).toFixed(2))))}
              title="Tiến 5 giây"
            >
              <SkipForward size={15} />
            </button>
            <span className="ve-timecode muted">{formatEditorTime(totalDuration)}</span>
          </div>

          {/* Right: Timeline Zoom Slider + Fit Button (Exact Screenshot Match) */}
          <div className="ve-tl-zoom">
            <button
              type="button"
              className="ve-tl-btn"
              onClick={() => setPxPerSec((z) => Math.max(12, z - 12))}
              title="Thu nhỏ Timeline"
            >
              <ZoomOut size={15} />
            </button>
            <input
              type="range"
              min="12"
              max="120"
              value={pxPerSec}
              onChange={(e) => setPxPerSec(Number(e.target.value))}
              className="ve-zoom-slider"
              aria-label="Phóng to thu nhỏ Timeline"
            />
            <button
              type="button"
              className="ve-tl-btn"
              onClick={() => setPxPerSec((z) => Math.min(120, z + 12))}
              title="Phóng to Timeline"
            >
              <ZoomIn size={15} />
            </button>
            <button
              type="button"
              className="ve-tl-btn"
              onClick={handleFitTimelineZoom}
              title="Vừa khít toàn bộ chiều dài video"
            >
              <Maximize size={14} />
            </button>
          </div>
        </div>

        {/* Scrollable Multi-Track Area (Time Ruler + T1 + V1 + A1) */}
        <div
          ref={timelineScrollRef}
          className="ve-tl-scroll"
        >
          <div
            className="ve-tl-surface"
            style={{ width: `${Math.max(900, timelineVisualSec * pxPerSec + 100)}px` }}
          >
            {/* Time Ruler Row */}
            <div className="ve-tl-row ruler-row">
              <div className="ve-track-gutter">TIME</div>
              <div
                className="ve-ruler-lane"
                onMouseDown={(e) => {
                  const scroller = timelineScrollRef.current;
                  if (!scroller) return;
                  const rect = scroller.getBoundingClientRect();
                  const x = Math.max(0, e.clientX - rect.left + scroller.scrollLeft - 68);
                  setPlayhead(Number((x / pxPerSec).toFixed(2)));
                  dragOpRef.current = { type: 'scrub' };
                }}
              >
                {rulerTicks.map((s) => (
                  <span
                    key={s}
                    className="ve-ruler-mark"
                    style={{ left: `${s * pxPerSec}px` }}
                  >
                    {formatRulerTick(s)}
                  </span>
                ))}
              </div>
            </div>

            {/* Track T1: Text & Subtitles */}
            <div className="ve-tl-row">
              <div className="ve-track-gutter t-track">T1</div>
              <div className="ve-track-lane">
                {textClips.map((clip) => {
                  const isSel = selectedRef?.track === 't1' && selectedRef?.id === clip.id;
                  return (
                    <div
                      key={clip.id}
                      className={`ve-clip ve-clip-t1 ${isSel ? 'selected' : ''}`}
                      style={{
                        left: `${clip.start * pxPerSec}px`,
                        width: `${Math.max(24, clip.duration * pxPerSec)}px`
                      }}
                      onMouseDown={(e) => startClipDrag(e, 'move', 't1', clip)}
                    >
                      <div
                        className="ve-trim-handle left"
                        onMouseDown={(e) => startClipDrag(e, 'trim-left', 't1', clip)}
                      />
                      <span className="ve-clip-name">T • {clip.text}</span>
                      <div
                        className="ve-trim-handle right"
                        onMouseDown={(e) => startClipDrag(e, 'trim-right', 't1', clip)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Track V1: Main Video & Image Splicing Track */}
            <div className="ve-tl-row v1-row">
              <div className="ve-track-gutter v-track">V1</div>
              <div className="ve-track-lane">
                {v1Clips.map((clip) => {
                  const isSel = selectedRef?.track === 'v1' && selectedRef?.id === clip.id;
                  return (
                    <div
                      key={clip.id}
                      className={`ve-clip ve-clip-v1 ${isSel ? 'selected' : ''}`}
                      style={{
                        left: `${clip.start * pxPerSec}px`,
                        width: `${Math.max(28, clip.duration * pxPerSec)}px`
                      }}
                      onMouseDown={(e) => startClipDrag(e, 'move', 'v1', clip)}
                      onDoubleClick={() => {
                        setSelectedRef({ track: 'v1', id: clip.id });
                        setActiveRail('effects');
                        setDrawerOpen(true);
                      }}
                    >
                      <div
                        className="ve-trim-handle left"
                        title="Kéo để cắt điểm đầu (Trim In)"
                        onMouseDown={(e) => startClipDrag(e, 'trim-left', 'v1', clip)}
                      />
                      <span className="ve-clip-name">
                        {clip.kind === 'image' ? '🖼 ' : '🎬 '}
                        {clip.name}
                      </span>
                      <span className="ve-clip-meta">
                        {clip.duration.toFixed(1)}s{clip.speed && clip.speed !== 1 ? ` • ${clip.speed}x` : ''}
                        {clip.muted ? ' 🔇' : ''}
                      </span>
                      <div
                        className="ve-trim-handle right"
                        title="Kéo để cắt điểm cuối (Trim Out)"
                        onMouseDown={(e) => startClipDrag(e, 'trim-right', 'v1', clip)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Track A1: Background Music / Audio Track */}
            <div className="ve-tl-row">
              <div className="ve-track-gutter a-track">A1</div>
              <div className="ve-track-lane">
                {audioClips.map((clip) => {
                  const isSel = selectedRef?.track === 'a1' && selectedRef?.id === clip.id;
                  return (
                    <div
                      key={clip.id}
                      className={`ve-clip ve-clip-a1 ${isSel ? 'selected' : ''}`}
                      style={{
                        left: `${clip.start * pxPerSec}px`,
                        width: `${Math.max(28, clip.duration * pxPerSec)}px`
                      }}
                      onMouseDown={(e) => startClipDrag(e, 'move', 'a1', clip)}
                    >
                      <div
                        className="ve-trim-handle left"
                        onMouseDown={(e) => startClipDrag(e, 'trim-left', 'a1', clip)}
                      />
                      <span className="ve-clip-name">🎵 {clip.name}</span>
                      <span className="ve-clip-meta">{clip.duration.toFixed(1)}s</span>
                      <div
                        className="ve-trim-handle right"
                        onMouseDown={(e) => startClipDrag(e, 'trim-right', 'a1', clip)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Playhead Needle spanning Ruler + T1 + V1 + A1 */}
            <div
              className="ve-playhead"
              style={{ left: `${68 + playhead * pxPerSec}px` }}
            >
              <div className="ve-playhead-head" />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
