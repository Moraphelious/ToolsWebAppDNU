import { useState, useRef, useEffect } from 'react';
import {
  Film, Upload, Play, Pause, RotateCw, FlipHorizontal, FlipVertical,
  Type, Eraser, Camera, Download, Sparkles, Volume2, Gauge, Scissors, RefreshCw
} from 'lucide-react';

export function VideoStudio({ tool, onNotify }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const animRef = useRef(null);

  const [videoSrc, setVideoSrc] = useState('');
  const [videoName, setVideoName] = useState('demo-canvas-animation.mp4');
  const [isDemoMode, setIsDemoMode] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);

  // Video transformation parameters
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [volume, setVolume] = useState(100);
  const [overlayText, setOverlayText] = useState('DNU 123Tools Studio');
  const [textColor, setTextColor] = useState('#ffffff');
  const [textSize, setTextSize] = useState(32);
  const [showDelogo, setShowDelogo] = useState(tool?.mode === 'delogo');
  const [delogoBox, setDelogoBox] = useState({ x: 40, y: 40, w: 140, h: 55 });
  const [cropRatio, setCropRatio] = useState('original');
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(15);
  const [duration, setDuration] = useState(15);
  const [currentTime, setCurrentTime] = useState(0);
  const [snapshotUrl, setSnapshotUrl] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (tool?.mode === 'rotate') setRotation(90);
    if (tool?.mode === 'flip') setFlipH(true);
    if (tool?.mode === 'speed') setSpeed(1.5);
    if (tool?.mode === 'volume') setVolume(150);
    if (tool?.mode === 'delogo') setShowDelogo(true);
  }, [tool?.mode]);

  // Render loop for Canvas preview (supports both uploaded video and interactive procedural demo video)
  useEffect(() => {
    let t = 0;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.save();
      ctx.clearRect(0, 0, w, h);

      // Move to center for rotation & flip
      ctx.translate(w / 2, h / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);

      if (!isDemoMode && videoRef.current && videoRef.current.readyState >= 2) {
        ctx.drawImage(videoRef.current, -w / 2, -h / 2, w, h);
      } else {
        // Procedural living studio canvas so user can test all filters immediately without uploading
        t += 0.02 * speed;
        const grad = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.5, '#1e293b');
        grad.addColorStop(1, '#0369a1');
        ctx.fillStyle = grad;
        ctx.fillRect(-w / 2, -h / 2, w, h);

        // Animated waves
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 3;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          for (let x = -w / 2; x <= w / 2; x += 15) {
            const y = Math.sin(x * 0.015 + t + i) * (35 + i * 12);
            if (x === -w / 2) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }

        // Animated timecode badge
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(-w / 2 + 24, -h / 2 + 24, 150, 44);
        ctx.fillStyle = '#38bdf8';
        ctx.font = '600 15px "JetBrains Mono", monospace';
        ctx.fillText(`REC • ${(t % 60).toFixed(1)}s`, -w / 2 + 40, -h / 2 + 51);
      }

      // Delogo blur box
      if (showDelogo) {
        const bx = -w / 2 + delogoBox.x;
        const by = -h / 2 + delogoBox.y;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(bx, by, delogoBox.w, delogoBox.h);
        ctx.strokeStyle = '#38bdf8';
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(bx, by, delogoBox.w, delogoBox.h);
        ctx.setLineDash([]);
      }

      // Overlay text
      if (overlayText.trim()) {
        ctx.font = `700 ${textSize}px "Be Vietnam Pro", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        ctx.fillText(overlayText, 2, h / 2 - 48);
        ctx.fillStyle = textColor;
        ctx.fillText(overlayText, 0, h / 2 - 50);
      }

      ctx.restore();
      animRef.current = requestAnimationFrame(render);
    };

    animRef.current = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animRef.current);
  }, [isDemoMode, rotation, flipH, flipV, speed, overlayText, textColor, textSize, showDelogo, delogoBox]);

  const handleFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setVideoSrc(url);
    setVideoName(file.name);
    setIsDemoMode(false);
    onNotify?.(`Đã tải video "${file.name}" vào trình chỉnh sửa!`);
  };

  const togglePlay = () => {
    if (isDemoMode) {
      setIsPlaying(!isPlaying);
      return;
    }
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.playbackRate = speed;
      v.play();
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const handleTakeSnapshot = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    setSnapshotUrl(dataUrl);
    onNotify?.('Đã trích xuất khung hình video ra ảnh PNG sắc nét!');
  };

  const handleExportWebm = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setIsExporting(true);
    onNotify?.('Đang ghi và kết xuất luồng video mới (3 giây)...');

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
        a.download = `dnu-edited-${Date.now()}.webm`;
        a.click();
        setIsExporting(false);
        onNotify?.('Đã xuất file Video WebM thành công!');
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
    <div className="tool-workspace">
      <div className="video-studio-layout">
        {/* Left: Canvas Stage */}
        <div className="studio-panel video-stage-panel">
          <div className="panel-header-flex">
            <div>
              <h3>Khung Xem Trước Thời Gian Thực (Real-time Canvas)</h3>
              <p>
                {isDemoMode
                  ? 'Đang chạy luồng Video Mẫu trực tiếp — Bạn có thể thử nghiệm ngay hoặc tải video từ máy lên'
                  : `Đang chỉnh sửa: ${videoName}`}
              </p>
            </div>
            <label className="btn-secondary btn-sm cursor-pointer">
              <Upload size={15} />
              <span>Tải Video Lên (MP4/WebM)</span>
              <input type="file" accept="video/*" hidden onChange={handleFileUpload} />
            </label>
          </div>

          <div className={`video-canvas-wrapper ratio-${cropRatio}`}>
            <canvas ref={canvasRef} width={720} height={405} className="video-stage-canvas" />
            {videoSrc && (
              <video
                ref={videoRef}
                src={videoSrc}
                className="hidden-source-video"
                onLoadedMetadata={(e) => {
                  setDuration(Math.round(e.currentTarget.duration || 15));
                  setTrimEnd(Math.round(e.currentTarget.duration || 15));
                }}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                loop
                playsInline
              />
            )}
          </div>

          {/* Timeline & Transport Bar */}
          <div className="video-transport-bar">
            <button type="button" className="btn-primary btn-sm" onClick={togglePlay}>
              {isPlaying ? <Pause size={16} /> : <Play size={16} />}
              <span>{isPlaying ? 'Tạm dừng' : 'Phát Video'}</span>
            </button>

            <div className="trim-range-display">
              <Scissors size={15} />
              <span>
                Đoạn cắt: <strong>{trimStart}s</strong> → <strong>{trimEnd}s</strong>
              </span>
            </div>

            <div className="transport-right">
              <button type="button" className="btn-secondary btn-sm" onClick={handleTakeSnapshot}>
                <Camera size={15} />
                <span>Chụp Frame PNG</span>
              </button>
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={handleExportWebm}
                disabled={isExporting}
              >
                <Download size={15} />
                <span>{isExporting ? 'Đang kết xuất...' : 'Xuất Video (WebM)'}</span>
              </button>
            </div>
          </div>

          {snapshotUrl && (
            <div className="snapshot-result-bar">
              <img src={snapshotUrl} alt="Video Snapshot" className="snapshot-thumb" />
              <div className="snapshot-meta">
                <strong>Ảnh chụp khung hình (720×405 PNG)</strong>
                <span>Đã áp dụng đầy đủ hiệu ứng xoay, lật và chữ chèn trên video</span>
              </div>
              <a href={snapshotUrl} download="video-frame-dnu.png" className="btn-secondary btn-sm">
                <Download size={14} />
                <span>Tải Ảnh</span>
              </a>
            </div>
          )}
        </div>

        {/* Right: Inspector Controls */}
        <div className="studio-panel video-inspector-panel">
          <div className="panel-header">
            <h3>Bảng Điều Khiển & Hiệu Ứng</h3>
            <p>Mọi thay đổi được áp dụng tức thì lên khung hình</p>
          </div>

          {/* Rotate & Flip */}
          <div className="inspector-section">
            <label className="inspector-label">Xoay & Lật Khung Hình (Rotate / Flip)</label>
            <div className="btn-group-row">
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => setRotation((r) => (r + 90) % 360)}
              >
                <RotateCw size={15} />
                <span>Xoay ({rotation}°)</span>
              </button>
              <button
                type="button"
                className={`btn-secondary btn-sm ${flipH ? 'active-toggle' : ''}`}
                onClick={() => setFlipH(!flipH)}
              >
                <FlipHorizontal size={15} />
                <span>Lật Ngang</span>
              </button>
              <button
                type="button"
                className={`btn-secondary btn-sm ${flipV ? 'active-toggle' : ''}`}
                onClick={() => setFlipV(!flipV)}
              >
                <FlipVertical size={15} />
                <span>Lật Dọc</span>
              </button>
            </div>
          </div>

          {/* Speed & Volume */}
          <div className="inspector-section">
            <div className="slider-header">
              <label className="inspector-label">
                <Gauge size={14} /> Tốc độ phát (Speed)
              </label>
              <span className="mono-badge">{speed}x</span>
            </div>
            <input
              type="range"
              min="0.25"
              max="3"
              step="0.25"
              value={speed}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setSpeed(val);
                if (videoRef.current) videoRef.current.playbackRate = val;
              }}
            />
          </div>

          <div className="inspector-section">
            <div className="slider-header">
              <label className="inspector-label">
                <Volume2 size={14} /> Âm lượng (Volume Boost)
              </label>
              <span className="mono-badge">{volume}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="200"
              step="10"
              value={volume}
              onChange={(e) => {
                const val = parseInt(e.target.value, 10);
                setVolume(val);
                if (videoRef.current) videoRef.current.volume = Math.min(1, val / 100);
              }}
            />
          </div>

          {/* Trim Range */}
          <div className="inspector-section">
            <label className="inspector-label">Cắt Đoạn Video (Trim Start / End)</label>
            <div className="form-row-2">
              <div className="form-group">
                <label>Bắt đầu (giây)</label>
                <input
                  type="number"
                  min={0}
                  max={trimEnd}
                  value={trimStart}
                  onChange={(e) => setTrimStart(Number(e.target.value))}
                />
              </div>
              <div className="form-group">
                <label>Kết thúc (giây)</label>
                <input
                  type="number"
                  min={trimStart}
                  max={duration}
                  value={trimEnd}
                  onChange={(e) => setTrimEnd(Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          {/* Add Text Overlay */}
          <div className="inspector-section">
            <label className="inspector-label">
              <Type size={14} /> Chèn Chữ / Phụ Đề Lên Video
            </label>
            <input
              type="text"
              value={overlayText}
              onChange={(e) => setOverlayText(e.target.value)}
              placeholder="Nhập tiêu đề hiển thị trên video..."
            />
            <div className="form-row-2 mt-2">
              <div className="form-group">
                <label>Màu chữ</label>
                <input
                  type="color"
                  value={textColor}
                  onChange={(e) => setTextColor(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label>Cỡ chữ ({textSize}px)</label>
                <input
                  type="range"
                  min="16"
                  max="64"
                  value={textSize}
                  onChange={(e) => setTextSize(Number(e.target.value))}
                />
              </div>
            </div>
          </div>

          {/* Remove Logo / Blur Region */}
          <div className="inspector-section">
            <div className="checkbox-row">
              <input
                id="chk-delogo"
                type="checkbox"
                checked={showDelogo}
                onChange={(e) => setShowDelogo(e.target.checked)}
              />
              <label htmlFor="chk-delogo">
                <strong>Che / Làm mờ Logo (Remove Logo Box)</strong>
              </label>
            </div>
            {showDelogo && (
              <div className="form-row-2 mt-2">
                <div className="form-group">
                  <label>Vị trí X ({delogoBox.x}px)</label>
                  <input
                    type="range"
                    min="0"
                    max="550"
                    value={delogoBox.x}
                    onChange={(e) => setDelogoBox({ ...delogoBox, x: Number(e.target.value) })}
                  />
                </div>
                <div className="form-group">
                  <label>Vị trí Y ({delogoBox.y}px)</label>
                  <input
                    type="range"
                    min="0"
                    max="340"
                    value={delogoBox.y}
                    onChange={(e) => setDelogoBox({ ...delogoBox, y: Number(e.target.value) })}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
