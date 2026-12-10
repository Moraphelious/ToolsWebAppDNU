import { useEffect, useRef, useState } from 'react';
import { Download, Upload, RotateCw, FlipHorizontal, FlipVertical, RefreshCw, ClipboardPaste } from 'lucide-react';
import { JkTabs } from './DevJellyStudio';

/* Image Studio — Photo Editor (bộ lọc, xoay/lật, resize, crop tỉ lệ),
   Screenshot Studio (khung nền gradient, padding, bo góc, đổ bóng, thanh cửa sổ),
   Image Compressor (so sánh trước/sau, WebP/JPEG/PNG, chất lượng, kích thước). */

const fmt = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(2)} MB` : `${(b / 1024).toFixed(1)} KB`);
const loadImg = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
const canvasBlob = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); };

function ImagePicker({ onPick, label = 'Thả ảnh vào đây, bấm để chọn, hoặc Ctrl+V để dán' }) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const onPaste = (e) => { const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (f) onPick(f); };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [onPick]);
  return (
    <label className={`jk-drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f?.type.startsWith('image/')) onPick(f); }}>
      <input type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && onPick(e.target.files[0])} />
      <Upload size={26} />
      <strong>{label}</strong>
      <span className="jk-muted"><ClipboardPaste size={12} /> PNG, JPG, WebP, GIF, SVG · xử lý cục bộ</span>
    </label>
  );
}

/* ---------------- Photo Editor ---------------- */
const PRESETS = {
  'Gốc': {}, 'Sống động': { saturate: 140, contrast: 110 }, 'Đen trắng': { grayscale: 100, contrast: 115 },
  'Cổ điển': { sepia: 60, contrast: 95, brightness: 105 }, 'Lạnh': { hue: 190, saturate: 90 }, 'Phim': { contrast: 120, saturate: 80, brightness: 95 }
};
const DEF = { brightness: 100, contrast: 100, saturate: 100, grayscale: 0, sepia: 0, blur: 0, hue: 0, invert: 0 };
function PhotoEditor({ initialFile }) {
  const [img, setImg] = useState(null);
  const [name, setName] = useState('image');
  const [f, setF] = useState(DEF);
  const [rot, setRot] = useState(0);
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  const [scale, setScale] = useState(100);
  const [ratio, setRatio] = useState('free');
  const [fmtOut, setFmtOut] = useState('image/png');
  const canvasRef = useRef(null);

  const pick = async (file) => { setName(file.name.replace(/\.\w+$/, '')); setImg(await loadImg(URL.createObjectURL(file))); setF(DEF); setRot(0); setFlipX(false); setFlipY(false); setScale(100); setRatio('free'); };
  useEffect(() => { if (initialFile) pick(initialFile); }, [initialFile]);

  const filterStr = `brightness(${f.brightness}%) contrast(${f.contrast}%) saturate(${f.saturate}%) grayscale(${f.grayscale}%) sepia(${f.sepia}%) blur(${f.blur}px) hue-rotate(${f.hue}deg) invert(${f.invert}%)`;
  useEffect(() => {
    if (!img || !canvasRef.current) return;
    let sw = img.naturalWidth; let sh = img.naturalHeight; let sx = 0; let sy = 0;
    if (ratio !== 'free') { const [a, b] = ratio.split(':').map(Number); const target = a / b; if (sw / sh > target) { const nw = sh * target; sx = (sw - nw) / 2; sw = nw; } else { const nh = sw / target; sy = (sh - nh) / 2; sh = nh; } }
    const k = scale / 100; const w = Math.round(sw * k); const h = Math.round(sh * k);
    const c = canvasRef.current; const swap = rot % 180 !== 0;
    c.width = swap ? h : w; c.height = swap ? w : h;
    const ctx = c.getContext('2d');
    ctx.save(); ctx.filter = filterStr; ctx.translate(c.width / 2, c.height / 2); ctx.rotate((rot * Math.PI) / 180); ctx.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    ctx.drawImage(img, sx, sy, sw, sh, -w / 2, -h / 2, w, h); ctx.restore();
  }, [img, filterStr, rot, flipX, flipY, scale, ratio]);

  if (!img) return <ImagePicker onPick={pick} />;
  const sliders = [['brightness', 'Độ sáng', 0, 200], ['contrast', 'Tương phản', 0, 200], ['saturate', 'Bão hoà', 0, 300], ['hue', 'Tông màu', 0, 360], ['grayscale', 'Trắng đen', 0, 100], ['sepia', 'Sepia', 0, 100], ['blur', 'Làm mờ', 0, 20], ['invert', 'Âm bản', 0, 100]];
  return (
    <div className="jk-grid-2 wide-right">
      <div className="jk-panel">
        <div className="jk-row wrap">{Object.entries(PRESETS).map(([k, v]) => <button key={k} type="button" className="jk-chip" onClick={() => setF({ ...DEF, ...v })}>{k}</button>)}</div>
        {sliders.map(([k, label, mn, mx]) => <label key={k} className="jk-range">{label}: {f[k]}<input type="range" min={mn} max={mx} value={f[k]} onChange={(e) => setF({ ...f, [k]: +e.target.value })} /></label>)}
        <div className="jk-row wrap">
          <button type="button" className="btn-secondary btn-sm" onClick={() => setRot((rot + 90) % 360)}><RotateCw size={13} /> Xoay</button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setFlipX(!flipX)}><FlipHorizontal size={13} /> Lật ngang</button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setFlipY(!flipY)}><FlipVertical size={13} /> Lật dọc</button>
        </div>
        <div className="jk-row wrap">{['free', '1:1', '4:3', '16:9', '9:16', '3:2'].map((r) => <button key={r} type="button" className={`jk-chip ${ratio === r ? 'active' : ''}`} onClick={() => setRatio(r)}>{r === 'free' ? 'Gốc' : r}</button>)}</div>
        <label className="jk-range">Kích thước: {scale}%<input type="range" min={5} max={200} value={scale} onChange={(e) => setScale(+e.target.value)} /></label>
        <div className="jk-row wrap">
          <select className="jk-input sm" value={fmtOut} onChange={(e) => setFmtOut(e.target.value)}><option value="image/png">PNG</option><option value="image/jpeg">JPG</option><option value="image/webp">WebP</option></select>
          <button type="button" className="btn-primary btn-sm" onClick={async () => save(await canvasBlob(canvasRef.current, fmtOut, 0.92), `${name}-edited.${fmtOut.split('/')[1].replace('jpeg', 'jpg')}`)}><Download size={13} /> Tải ảnh</button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setImg(null)}><RefreshCw size={13} /> Ảnh khác</button>
        </div>
      </div>
      <div className="jk-panel jk-canvas-stage checker">
        <canvas ref={canvasRef} />
        <span className="jk-muted small">{canvasRef.current?.width} × {canvasRef.current?.height}px</span>
      </div>
    </div>
  );
}

/* ---------------- Screenshot Studio ---------------- */
const BG_PRESETS = ['linear-gradient(135deg,#0ea5e9,#22c55e)', 'linear-gradient(135deg,#f97316,#facc15)', 'linear-gradient(135deg,#0f172a,#334155)', 'linear-gradient(135deg,#f43f5e,#fb923c)', 'linear-gradient(135deg,#e2e8f0,#f8fafc)', '#ffffff'];
const parseBg = (ctx, bg, w, h) => {
  if (bg.startsWith('#')) return bg;
  const cols = bg.match(/#[0-9a-f]{6}/gi) || ['#ffffff', '#ffffff'];
  const g = ctx.createLinearGradient(0, 0, w, h); g.addColorStop(0, cols[0]); g.addColorStop(1, cols[1]); return g;
};
function ScreenshotStudio({ initialFile }) {
  const [img, setImg] = useState(null);
  const [bg, setBg] = useState(BG_PRESETS[0]);
  const [pad, setPad] = useState(64);
  const [radius, setRadius] = useState(14);
  const [shadow, setShadow] = useState(40);
  const [chrome, setChrome] = useState('mac');
  const canvasRef = useRef(null);
  const pick = async (file) => setImg(await loadImg(URL.createObjectURL(file)));
  useEffect(() => { if (initialFile) pick(initialFile); }, [initialFile]);

  useEffect(() => {
    if (!img || !canvasRef.current) return;
    const bar = chrome === 'none' ? 0 : 34;
    const w = img.naturalWidth + pad * 2; const h = img.naturalHeight + bar + pad * 2;
    const c = canvasRef.current; c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = parseBg(ctx, bg, w, h); ctx.fillRect(0, 0, w, h);
    const x = pad; const y = pad; const iw = img.naturalWidth; const ih = img.naturalHeight + bar;
    ctx.save(); ctx.shadowColor = `rgba(15,23,42,${shadow / 100})`; ctx.shadowBlur = shadow * 1.2; ctx.shadowOffsetY = shadow / 3;
    ctx.beginPath(); ctx.roundRect(x, y, iw, ih, radius); ctx.fillStyle = chrome === 'dark' ? '#1e293b' : '#f1f5f9'; ctx.fill(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, iw, ih, radius); ctx.clip();
    if (bar) {
      ctx.fillStyle = chrome === 'dark' ? '#1e293b' : '#e2e8f0'; ctx.fillRect(x, y, iw, bar);
      ['#ef4444', '#f59e0b', '#22c55e'].forEach((col, i) => { ctx.beginPath(); ctx.arc(x + 18 + i * 18, y + bar / 2, 5.5, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); });
    }
    ctx.drawImage(img, x, y + bar); ctx.restore();
  }, [img, bg, pad, radius, shadow, chrome]);

  if (!img) return <ImagePicker onPick={pick} label="Thả ảnh chụp màn hình (hoặc Ctrl+V) để đóng khung đẹp" />;
  return (
    <div className="jk-grid-2 wide-right">
      <div className="jk-panel">
        <div className="jk-panel-head"><h4>Nền</h4></div>
        <div className="jk-swatches big">{BG_PRESETS.map((b) => <button key={b} type="button" className={bg === b ? 'active' : ''} style={{ background: b }} onClick={() => setBg(b)} aria-label="Nền" />)}</div>
        <label className="jk-range">Lề: {pad}px<input type="range" min={0} max={200} value={pad} onChange={(e) => setPad(+e.target.value)} /></label>
        <label className="jk-range">Bo góc: {radius}px<input type="range" min={0} max={48} value={radius} onChange={(e) => setRadius(+e.target.value)} /></label>
        <label className="jk-range">Đổ bóng: {shadow}<input type="range" min={0} max={100} value={shadow} onChange={(e) => setShadow(+e.target.value)} /></label>
        <div className="jk-row">{[['mac', 'Cửa sổ sáng'], ['dark', 'Cửa sổ tối'], ['none', 'Không khung']].map(([k, l]) => <button key={k} type="button" className={`jk-chip ${chrome === k ? 'active' : ''}`} onClick={() => setChrome(k)}>{l}</button>)}</div>
        <div className="jk-row wrap">
          <button type="button" className="btn-primary btn-sm" onClick={async () => save(await canvasBlob(canvasRef.current, 'image/png'), 'screenshot-framed.png')}><Download size={13} /> Tải PNG</button>
          <button type="button" className="btn-secondary btn-sm" onClick={async () => { const b = await canvasBlob(canvasRef.current, 'image/png'); await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': b })]); }}>Copy ảnh</button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setImg(null)}>Ảnh khác</button>
        </div>
      </div>
      <div className="jk-panel jk-canvas-stage"><canvas ref={canvasRef} /></div>
    </div>
  );
}

/* ---------------- Compressor ---------------- */
function Compressor({ initialFile }) {
  const [file, setFile] = useState(null);
  const [img, setImg] = useState(null);
  const [q, setQ] = useState(75);
  const [type, setType] = useState('image/webp');
  const [maxW, setMaxW] = useState(0);
  const [out, setOut] = useState(null);
  const [split, setSplit] = useState(50);
  const pick = async (f) => { setFile(f); setImg(await loadImg(URL.createObjectURL(f))); setMaxW(0); };
  useEffect(() => { if (initialFile) pick(initialFile); }, [initialFile]);

  useEffect(() => {
    if (!img) return undefined;
    let cancelled = false;
    const t = setTimeout(async () => {
      const k = maxW && img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const ctx = c.getContext('2d'); if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const blob = await canvasBlob(c, type, q / 100);
      if (!cancelled && blob) setOut((prev) => { if (prev) URL.revokeObjectURL(prev.url); return { blob, url: URL.createObjectURL(blob), w: c.width, h: c.height }; });
    }, 180);
    return () => { cancelled = true; clearTimeout(t); };
  }, [img, q, type, maxW]);

  if (!img) return <ImagePicker onPick={pick} label="Thả ảnh để nén — xem trước/sau trực tiếp" />;
  const saved = out ? 1 - out.blob.size / file.size : 0;
  return (
    <div className="jk-grid-2 wide-right">
      <div className="jk-panel">
        <div className="jk-row">{[['image/webp', 'WebP'], ['image/jpeg', 'JPG'], ['image/png', 'PNG']].map(([k, l]) => <button key={k} type="button" className={`jk-chip ${type === k ? 'active' : ''}`} onClick={() => setType(k)}>{l}</button>)}</div>
        {type !== 'image/png' && <label className="jk-range">Chất lượng: {q}%<input type="range" min={5} max={100} value={q} onChange={(e) => setQ(+e.target.value)} /></label>}
        <label className="jk-range">Chiều rộng tối đa: {maxW || 'Gốc'}{maxW ? 'px' : ''}<input type="range" min={0} max={img.naturalWidth} step={10} value={maxW} onChange={(e) => setMaxW(+e.target.value)} /></label>
        <div className="jk-stat-row two">
          <div className="jk-stat"><span>Gốc</span><strong>{fmt(file.size)}</strong></div>
          <div className="jk-stat"><span>Sau nén</span><strong>{out ? fmt(out.blob.size) : '…'}</strong></div>
          <div className="jk-stat"><span>Tiết kiệm</span><strong className={saved > 0 ? 'ok' : 'bad'}>{(saved * 100).toFixed(1)}%</strong></div>
          <div className="jk-stat"><span>Kích thước</span><strong>{out ? `${out.w}×${out.h}` : ''}</strong></div>
        </div>
        <div className="jk-row wrap">
          <button type="button" className="btn-primary btn-sm" disabled={!out} onClick={() => save(out.blob, `${file.name.replace(/\.\w+$/, '')}-min.${type.split('/')[1].replace('jpeg', 'jpg')}`)}><Download size={13} /> Tải ảnh nén</button>
          <button type="button" className="btn-secondary btn-sm" onClick={() => { setImg(null); setOut(null); }}>Ảnh khác</button>
        </div>
      </div>
      <div className="jk-panel">
        <div className="jk-compare" style={{ aspectRatio: `${img.naturalWidth}/${img.naturalHeight}` }}>
          <img src={img.src} alt="Gốc" />
          {out && <img src={out.url} alt="Đã nén" style={{ clipPath: `inset(0 0 0 ${split}%)` }} />}
          <div className="jk-compare-line" style={{ left: `${split}%` }} />
          <span className="jk-compare-tag l">Gốc</span><span className="jk-compare-tag r">Đã nén</span>
          <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(+e.target.value)} aria-label="Kéo so sánh" />
        </div>
      </div>
    </div>
  );
}

const TABS = [
  { id: 'photo', label: 'Photo Editor', C: PhotoEditor },
  { id: 'screenshot', label: 'Screenshot Studio', C: ScreenshotStudio },
  { id: 'compress', label: 'Nén ảnh', C: Compressor }
];

export function ImageJellyStudio({ tool, initialFile }) {
  const [tab, setTab] = useState(TABS.find((t) => t.id === tool?.mode) ? tool.mode : 'photo');
  const A = TABS.find((t) => t.id === tab).C;
  return <div className="jk-studio"><JkTabs tabs={TABS} value={tab} onChange={setTab} /><A key={tab} initialFile={initialFile} /></div>;
}
