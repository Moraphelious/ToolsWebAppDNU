import { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from 'react';
import {
  Search, Sun, Moon, Link2, ExternalLink, CheckCircle2, Radio, Home, Clock, Star,
  Menu, X, Upload, ClipboardPaste, ShieldCheck, ChevronRight, Command, CornerDownLeft, Loader2, Flame,
  Smartphone, Download, Share, Music
} from 'lucide-react';
import { CATEGORIES, TOOLS } from './data/toolsData';
import { DynamicIcon } from './components/DynamicIcon';
import { loadShortlinks, saveShortlinks } from './components/tools/ShortlinkStudio';

/* Các studio được tải lười (code-splitting) để trang chủ mở nhanh */
const named = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));
const ShortlinkStudio = named(() => import('./components/tools/ShortlinkStudio'), 'ShortlinkStudio');
const VideoEditorPage = named(() => import('./components/tools/VideoEditorPage'), 'VideoEditorPage');
const VMixStudio = named(() => import('./components/tools/VMixStudio'), 'VMixStudio');
const AudioStudio = named(() => import('./components/tools/AudioStudio'), 'AudioStudio');
const RecorderStudio = named(() => import('./components/tools/RecorderStudio'), 'RecorderStudio');
const TextToSpeechStudio = named(() => import('./components/tools/RecorderStudio'), 'TextToSpeechStudio');
const PdfStudio = named(() => import('./components/tools/PdfStudio'), 'PdfStudio');
const ConverterStudio = named(() => import('./components/tools/ConverterStudio'), 'ConverterStudio');
const ArchiveStudio = named(() => import('./components/tools/ConverterStudio'), 'ArchiveStudio');
const FileDropStudio = named(() => import('./components/tools/FileDropStudio'), 'FileDropStudio');
const SpeechToSongStudio = named(() => import('./components/tools/SpeechToSongStudio'), 'SpeechToSongStudio');
const DevJellyStudio = named(() => import('./components/tools/DevJellyStudio'), 'DevJellyStudio');
const DataJellyStudio = named(() => import('./components/tools/DataJellyStudio'), 'DataJellyStudio');
const TextJellyStudio = named(() => import('./components/tools/TextDesignJellyStudio'), 'TextJellyStudio');
const DesignJellyStudio = named(() => import('./components/tools/TextDesignJellyStudio'), 'DesignJellyStudio');
const ImageJellyStudio = named(() => import('./components/tools/ImageJellyStudio'), 'ImageJellyStudio');
const UtilityJellyStudio = named(() => import('./components/tools/UtilityJellyStudio'), 'UtilityJellyStudio');

/* Thứ tự nhóm trên sidebar (giống Jellykit) */
const SIDEBAR_ORDER = ['speechsong', 'files', 'shortlink', 'video', 'audio', 'images', 'pdf', 'data', 'developer', 'text', 'design', 'utilities', 'converter'];
const QUICK_ACTIONS = ['speech-to-song', 'filedrop-share', 'filedrop-torrent', 'video-editor', 'vmix-live-studio', 'image-compressor', 'pdf-merge', 'shortlink-creator'];

const readLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const catMeta = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[0];
const toolById = (id) => TOOLS.find((t) => t.id === id);
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');

/* Nhận diện file thả vào → công cụ phù hợp */
async function routeFile(file) {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const hex = Array.from(head).map((b) => b.toString(16).padStart(2, '0')).join('');
  const name = file.name.toLowerCase();
  const type = file.type;
  if (hex.startsWith('25504446') || name.endsWith('.pdf')) return { id: 'pdf-merge', label: 'PDF' };
  if (hex.startsWith('504b0304') && name.endsWith('.zip')) return { id: 'archive-extractor', label: 'ZIP' };
  if (type.startsWith('image/')) return { id: 'photo-editor', label: 'Ảnh', pass: true };
  if (type.startsWith('video/')) return { id: 'video-editor', label: 'Video' };
  if (type.startsWith('audio/')) return { id: 'trim-audio', label: 'Âm thanh' };
  if (name.endsWith('.csv') || name.endsWith('.tsv') || type === 'text/csv') return { id: 'csv-studio', label: 'CSV', pass: true };
  if (name.endsWith('.json') || type === 'application/json') return { id: 'json-studio', label: 'JSON', pass: true };
  if (name.endsWith('.md') || name.endsWith('.markdown')) return { id: 'markdown-editor', label: 'Markdown', pass: true };
  return { id: 'file-inspector', label: 'File', pass: true };
}

function ToolCard({ tool, fav, onOpen, onFav, compact }) {
  const c = catMeta(tool.category);
  return (
    <div className={`jk-card ${compact ? 'compact' : ''}`}>
      <button type="button" className="jk-card-main" onClick={() => onOpen(tool)} id={`tool-card-${tool.id}`}>
        <span className="jk-card-icon" style={{ background: c.bgLight, color: c.color }}><DynamicIcon name={tool.icon} size={compact ? 17 : 20} /></span>
        <span className="jk-card-text">
          <span className="jk-card-title">{tool.name}{tool.badge && <em className="jk-card-badge">{tool.badge}</em>}</span>
          {!compact && <span className="jk-card-desc">{tool.desc}</span>}
          {compact && <span className="jk-card-cat">{c.name}</span>}
        </span>
      </button>
      <button type="button" className={`jk-star ${fav ? 'on' : ''}`} onClick={() => onFav(tool.id)} title={fav ? 'Bỏ ghim' : 'Ghim vào Yêu thích'} aria-label="Yêu thích">
        <Star size={15} fill={fav ? 'currentColor' : 'none'} />
      </button>
    </div>
  );
}

function CommandPalette({ open, onClose, onOpenTool, onNavigate, onToggleTheme, theme }) {
  const [q, setQ] = useState('');
  const [idx, setIdx] = useState(0);
  const inputRef = useRef(null);
  useEffect(() => { if (open) { setQ(''); setIdx(0); setTimeout(() => inputRef.current?.focus(), 20); } }, [open]);
  const items = useMemo(() => {
    const nq = norm(q.trim());
    const tools = TOOLS.filter((t) => !nq || norm(`${t.name} ${t.nameEn} ${t.desc} ${catMeta(t.category).name}`).includes(nq))
      .map((t) => ({ kind: 'tool', id: t.id, label: t.name, sub: catMeta(t.category).name, icon: t.icon, color: catMeta(t.category).color, run: () => onOpenTool(t) }));
    const cats = SIDEBAR_ORDER.map(catMeta).filter((c) => !nq || norm(c.name + c.nameEn).includes(nq))
      .map((c) => ({ kind: 'cat', id: c.id, label: `Nhóm: ${c.name}`, sub: `${TOOLS.filter((t) => t.category === c.id).length} công cụ`, icon: 'LayoutGrid', color: c.color, run: () => onNavigate(`cat/${c.id}`) }));
    const actions = [
      { kind: 'act', id: 'theme', label: theme === 'light' ? 'Chuyển giao diện tối' : 'Chuyển giao diện sáng', sub: 'Hành động', icon: theme === 'light' ? 'Moon' : 'Sun', run: onToggleTheme },
      { kind: 'act', id: 'home', label: 'Về trang chủ', sub: 'Điều hướng', icon: 'Home', run: () => onNavigate('') },
      { kind: 'act', id: 'fav', label: 'Mở Yêu thích', sub: 'Điều hướng', icon: 'Star', run: () => onNavigate('favorites') }
    ].filter((a) => !nq || norm(a.label).includes(nq));
    return [...tools.slice(0, 40), ...cats, ...actions];
  }, [q, onOpenTool, onNavigate, onToggleTheme, theme]);
  if (!open) return null;
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIdx((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIdx((i) => Math.max(0, i - 1)); }
    else if (e.key === 'Enter' && items[idx]) { items[idx].run(); onClose(); }
    else if (e.key === 'Escape') onClose();
  };
  return (
    <div className="jk-palette-backdrop" onMouseDown={onClose}>
      <div className="jk-palette" role="dialog" aria-label="Tìm kiếm mọi thứ" onMouseDown={(e) => e.stopPropagation()}>
        <div className="jk-palette-input">
          <Search size={17} />
          <input ref={inputRef} value={q} onChange={(e) => { setQ(e.target.value); setIdx(0); }} onKeyDown={onKey} placeholder="Tìm công cụ, nhóm, hành động…" />
          <kbd>Esc</kbd>
        </div>
        <ul className="jk-palette-list">
          {items.length === 0 && <li className="jk-palette-empty">Không tìm thấy “{q}”</li>}
          {items.map((it, i) => (
            <li key={`${it.kind}-${it.id}`} className={i === idx ? 'active' : ''} onMouseEnter={() => setIdx(i)} onClick={() => { it.run(); onClose(); }}>
              <span className="jk-palette-icon" style={{ color: it.color }}><DynamicIcon name={it.icon} size={16} /></span>
              <span className="jk-palette-label">{it.label}</span>
              <span className="jk-palette-sub">{it.sub}</span>
              {i === idx && <CornerDownLeft size={13} className="jk-muted" />}
            </li>
          ))}
        </ul>
        <div className="jk-palette-foot"><span><kbd>↑</kbd><kbd>↓</kbd> di chuyển</span><span><kbd>Enter</kbd> mở</span><span><kbd>Ctrl</kbd>+<kbd>K</kbd> bật/tắt</span></div>
      </div>
    </div>
  );
}

function UniversalDrop({ onFile, onText }) {
  const [over, setOver] = useState(false);
  return (
    <label
      className={`jk-universal ${over ? 'over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); else { const t = e.dataTransfer.getData('text'); if (t) onText(t); } }}
    >
      <input type="file" hidden onChange={(e) => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ''; }} />
      <span className="jk-universal-icon"><Upload size={22} /></span>
      <span className="jk-universal-title">Thả bất cứ thứ gì vào đây</span>
      <span className="jk-universal-sub">Chúng tôi tự nhận diện file (ảnh, PDF, video, audio, CSV, JSON, ZIP…) hoặc nội dung dán (link, JSON, JWT) và mở đúng công cụ.</span>
      <span className="jk-universal-actions">
        <span className="btn-primary btn-sm">Chọn file</span>
        <span className="jk-kbd-hint"><ClipboardPaste size={13} /> Dán <kbd>Ctrl</kbd>+<kbd>V</kbd></span>
      </span>
    </label>
  );
}

function InstallPwaModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onEsc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="jk-palette-backdrop" onMouseDown={onClose}>
      <div className="pwa-modal" role="dialog" aria-label="Cài đặt ứng dụng DNUTools" onMouseDown={(e) => e.stopPropagation()}>
        <div className="pwa-modal-head">
          <img src="./dnu-logo.png" alt="Logo Đại học Đại Nam" className="pwa-modal-logo" />
          <div>
            <h3>Cài đặt ứng dụng DNUTools</h3>
            <p>Đưa DNUTools ra màn hình chính để mở nhanh toàn màn hình như ứng dụng gốc trên điện thoại.</p>
          </div>
          <button type="button" className="btn-icon-subtle" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        <div className="pwa-guide-grid">
          <div className="pwa-guide-card">
            <h4><Smartphone size={15} /> iPhone / iPad (Safari)</h4>
            <ol>
              <li>Mở trang web bằng trình duyệt <strong>Safari</strong>.</li>
              <li>Chạm biểu tượng <Share size={13} style={{ verticalAlign: '-2px' }} /> <strong>Chia sẻ</strong> ở thanh dưới cùng.</li>
              <li>Chọn <strong>Thêm vào Màn hình chính</strong> (Add to Home Screen) → <strong>Thêm</strong>.</li>
            </ol>
          </div>
          <div className="pwa-guide-card">
            <h4><Download size={15} /> Android (Chrome / Edge)</h4>
            <ol>
              <li>Chạm nút menu <strong>⋮</strong> ở góc trên bên phải trình duyệt.</li>
              <li>Chọn <strong>Cài đặt ứng dụng</strong> (Install app) hoặc <strong>Thêm vào màn hình chính</strong>.</li>
              <li>Nhấn <strong>Cài đặt</strong> để ghim icon Đại học Đại Nam ra màn hình.</li>
            </ol>
          </div>
        </div>

        <div className="pwa-modal-foot">
          <button type="button" className="btn-primary btn-sm" onClick={onClose}>Đã hiểu</button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [theme, setTheme] = useState(() => readLS('jk-theme', 'light'));
  const [route, setRoute] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [favorites, setFavorites] = useState(() => readLS('jk-favorites', ['filedrop-share', 'vmix-live-studio', 'video-editor']));
  const [recent, setRecent] = useState(() => readLS('jk-recent', []));
  const [usage, setUsage] = useState(() => readLS('jk-usage', {}));
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [redirectInfo, setRedirectInfo] = useState(null);
  const [handoff, setHandoff] = useState(null); // {toolId, file}
  const [filter, setFilter] = useState('');
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [isStandalone, setIsStandalone] = useState(
    () => (typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator?.standalone === true))
  );

  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); localStorage.setItem('jk-theme', JSON.stringify(theme)); }, [theme]);
  useEffect(() => { localStorage.setItem('jk-favorites', JSON.stringify(favorites)); }, [favorites]);
  useEffect(() => { localStorage.setItem('jk-recent', JSON.stringify(recent)); }, [recent]);
  useEffect(() => { localStorage.setItem('jk-usage', JSON.stringify(usage)); }, [usage]);

  const showToast = useCallback((msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((p) => (p === msg ? '' : p)), 3200);
  }, []);

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setInstallModalOpen(false);
      showToast('Đã cài đặt DNUTools thành công!');
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [showToast]);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') setDeferredPrompt(null);
      } catch {
        setInstallModalOpen(true);
      }
      return;
    }
    setInstallModalOpen(true);
  };

  const navigate = useCallback((r) => { window.location.hash = r ? `/${r}` : '/'; setSidebarOpen(false); }, []);

  /* Hash routing: #/ · #/recent · #/favorites · #/cat/:id · #/tool/:id · #/editor · #/s/:slug · #/r/:b64 */
  useEffect(() => {
    const onHash = () => {
      const hash = (window.location.hash || '').replace(/^#\/?/, '');
      if (hash.startsWith('s/')) {
        const slug = hash.slice(2);
        const all = loadShortlinks();
        const found = all.find((i) => i.slug === slug);
        if (found) {
          saveShortlinks(all.map((l) => (l.id === found.id ? { ...l, clicks: (l.clicks || 0) + 1 } : l)));
          setRedirectInfo({ slug, targetUrl: found.originalUrl });
        } else showToast(`Không tìm thấy shortlink "${slug}"`);
        setRoute('');
        return;
      }
      if (hash.startsWith('r/')) {
        try { setRedirectInfo({ slug: 'portable-link', targetUrl: decodeURIComponent(atob(hash.slice(2))) }); } catch { showToast('Liên kết tự chứa không hợp lệ'); }
        setRoute('');
        return;
      }
      if (hash === 'editor' || hash.startsWith('editor/')) {
        const sub = hash.split('/')[1];
        setRoute(`tool/${sub && toolById(sub)?.engine === 'video' ? sub : 'video-editor'}`);
        return;
      }
      setRoute(hash.split('?')[0]);
    };
    onHash();
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [showToast]);

  const activeTool = route.startsWith('tool/') ? toolById(route.slice(5)) : null;

  useEffect(() => {
    if (!activeTool) return;
    setRecent((r) => [activeTool.id, ...r.filter((x) => x !== activeTool.id)].slice(0, 12));
    setUsage((u) => ({ ...u, [activeTool.id]: (u[activeTool.id] || 0) + 1 }));
    window.scrollTo({ top: 0 });
    document.title = `${activeTool.name} — DNUTools`;
    return () => { document.title = 'DNUTools — Bộ công cụ trực tuyến Đại học Đại Nam'; };
  }, [activeTool]);

  const openTool = useCallback((tool) => {
    if (tool.engine === 'video') window.location.hash = tool.id === 'video-editor' ? '/editor' : `/editor/${tool.id}`;
    else navigate(`tool/${tool.id}`);
  }, [navigate]);

  const toggleFav = (id) => setFavorites((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]));

  const handleFile = useCallback(async (file) => {
    const r = await routeFile(file);
    const tool = toolById(r.id);
    setHandoff(r.pass ? { toolId: r.id, file } : null);
    showToast(r.pass ? `Nhận diện: ${r.label} → mở ${tool.name}` : `Nhận diện: ${r.label} → mở ${tool.name} (chọn lại file trong công cụ)`);
    openTool(tool);
  }, [openTool, showToast]);

  const handleText = useCallback((text) => {
    const t = text.trim();
    let id = 'word-counter';
    if (/^https?:\/\/\S+$/i.test(t)) id = 'shortlink-creator';
    else if (/^eyJ[\w-]+\.[\w-]+\.[\w-]*$/.test(t)) id = 'jwt-decoder';
    else if (/^[[{]/.test(t)) { try { JSON.parse(t); id = 'json-studio'; } catch { /* not json */ } }
    else if (/^#?[0-9a-f]{6}$/i.test(t)) id = 'color-picker';
    else if (/^\d{10,13}$/.test(t)) id = 'unix-timestamp';
    navigator.clipboard?.writeText(t).catch(() => {});
    showToast(`Đã nhận diện nội dung dán → ${toolById(id).name} (nội dung đã có trong clipboard)`);
    openTool(toolById(id));
  }, [openTool, showToast]);

  /* Phím tắt toàn cục: Ctrl/⌘+K mở palette, Ctrl+V trên trang chủ = Universal Drop */
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen((o) => !o); }
      else if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement?.tagName) && !activeTool) { e.preventDefault(); setPaletteOpen(true); }
    };
    const onPaste = (e) => {
      if (activeTool || /input|textarea/i.test(document.activeElement?.tagName)) return;
      const f = e.clipboardData?.files?.[0];
      if (f) handleFile(f);
      else { const t = e.clipboardData?.getData('text'); if (t) handleText(t); }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('paste', onPaste); };
  }, [activeTool, handleFile, handleText]);

  const initialFile = handoff && activeTool && handoff.toolId === activeTool.id ? handoff.file : null;

  const renderEngine = (tool) => {
    const p = { tool, onNotify: showToast, key: tool.id };
    switch (tool.engine) {
      case 'shortlink': return <ShortlinkStudio {...p} />;
      case 'vmix': return <VMixStudio {...p} />;
      case 'audio': return <AudioStudio {...p} />;
      case 'recorder': return <RecorderStudio {...p} />;
      case 'tts': return <TextToSpeechStudio {...p} />;
      case 'pdf': return <PdfStudio {...p} />;
      case 'converter': return <ConverterStudio {...p} />;
      case 'archive': return <ArchiveStudio {...p} />;
      case 'filedrop': return <FileDropStudio {...p} />;
      case 'speechsong': return <SpeechToSongStudio {...p} initialFile={initialFile} />;
      case 'dev': return <DevJellyStudio {...p} />;
      case 'data': return <DataJellyStudio {...p} initialFile={initialFile} />;
      case 'text': return <TextJellyStudio {...p} initialFile={initialFile} />;
      case 'design': return <DesignJellyStudio {...p} />;
      case 'image': return <ImageJellyStudio {...p} initialFile={initialFile} />;
      case 'utility': return <UtilityJellyStudio {...p} initialFile={initialFile} />;
      default: return <ShortlinkStudio {...p} />;
    }
  };

  const fallback = <div className="jk-loading"><Loader2 size={20} className="spin" /> Đang tải công cụ…</div>;
  const toast = toastMsg && (
    <div className="toast-notification" role="status"><CheckCircle2 size={18} style={{ color: '#22c55e' }} /><span>{toastMsg}</span></div>
  );

  /* Trang Video Editor độc lập — toàn màn hình, không có khung trang chủ */
  if (activeTool?.engine === 'video') {
    return (
      <>
        <Suspense fallback={fallback}><VideoEditorPage tool={activeTool} onBackHome={() => navigate('')} onNotify={showToast} /></Suspense>
        {toast}
      </>
    );
  }

  const view = activeTool ? 'tool' : route === 'recent' ? 'recent' : route === 'favorites' ? 'favorites' : route.startsWith('cat/') ? 'cat' : 'home';
  const activeCat = view === 'cat' ? route.slice(4) : activeTool?.category;
  const topUsed = Object.entries(usage).sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ t: toolById(id), n })).filter((x) => x.t).slice(0, 6);
  const nf = norm(filter.trim());
  const matchFilter = (t) => !nf || norm(`${t.name} ${t.nameEn} ${t.desc}`).includes(nf);

  const renderGrid = (list, compact) => (
    <div className={`jk-grid ${compact ? 'compact' : ''}`}>
      {list.map((t) => <ToolCard key={t.id} tool={t} compact={compact} fav={favorites.includes(t.id)} onOpen={openTool} onFav={toggleFav} />)}
    </div>
  );

  return (
    <div className={`jk-app ${sidebarOpen ? 'sidebar-open' : ''}`}>
      <aside className="jk-sidebar" aria-label="Điều hướng">
        <div className="jk-brand" onClick={() => navigate('')} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && navigate('')}>
          <span className="jk-brand-mark dnu-logo-mark"><img src="./dnu-logo.png" alt="Logo Đại học Đại Nam" /></span>
          <span className="jk-brand-text"><strong>DNUTools</strong><small>Đại học Đại Nam · {TOOLS.length} công cụ</small></span>
          <button type="button" className="jk-sidebar-close" onClick={(e) => { e.stopPropagation(); setSidebarOpen(false); }} aria-label="Đóng menu"><X size={18} /></button>
        </div>
        <nav className="jk-nav">
          <button type="button" className={`jk-nav-item ${view === 'home' ? 'active' : ''}`} onClick={() => navigate('')}><Home size={16} /><span>Trang chủ</span></button>
          <button type="button" className={`jk-nav-item ${view === 'recent' ? 'active' : ''}`} onClick={() => navigate('recent')}><Clock size={16} /><span>Gần đây</span>{recent.length > 0 && <em>{recent.length}</em>}</button>
          <button type="button" className={`jk-nav-item ${view === 'favorites' ? 'active' : ''}`} onClick={() => navigate('favorites')}><Star size={16} /><span>Yêu thích</span>{favorites.length > 0 && <em>{favorites.length}</em>}</button>
          <div className="jk-nav-label">Danh mục</div>
          {SIDEBAR_ORDER.map((id) => {
            const c = catMeta(id);
            const n = TOOLS.filter((t) => t.category === id).length;
            return (
              <button key={id} type="button" id={`nav-cat-${id}`} className={`jk-nav-item ${activeCat === id ? 'active' : ''}`} onClick={() => navigate(`cat/${id}`)}>
                <span className="jk-nav-dot" style={{ background: c.color }} /><span>{c.name}</span><em>{n}</em>
              </button>
            );
          })}
        </nav>
        {!isStandalone && (
          <button type="button" className="pwa-sidebar-install" onClick={handleInstallClick}>
            <Smartphone size={15} /><span>Cài DNUTools lên điện thoại</span>
          </button>
        )}
        <div className="jk-sidebar-foot"><ShieldCheck size={14} /> File của bạn không bao giờ rời khỏi thiết bị này.</div>
      </aside>
      <div className="jk-scrim" onClick={() => setSidebarOpen(false)} />

      <div className="jk-main">
        <header className="jk-topbar">
          <button type="button" className="jk-menu-btn" onClick={() => setSidebarOpen(true)} aria-label="Mở menu"><Menu size={19} /></button>
          <button type="button" className="jk-search-trigger" onClick={() => setPaletteOpen(true)} id="tool-search-input">
            <Search size={16} /><span>Tìm mọi thứ…</span><kbd><Command size={11} />K</kbd>
          </button>
          <span className="jk-local-badge" title="Mọi xử lý diễn ra ngay trên trình duyệt"><span className="dot" />Local</span>
          <div className="jk-top-actions">
            {!isStandalone && (
              <button type="button" id="btn-install-pwa" className="pwa-install-btn" onClick={handleInstallClick} title="Cài đặt DNUTools làm ứng dụng trên điện thoại / máy tính">
                <Smartphone size={15} /><span>Cài App</span>
              </button>
            )}
            <button type="button" id="btn-open-speechsong-quick" className="btn-secondary btn-sm" onClick={() => openTool(toolById('speech-to-song'))}><Music size={15} style={{ color: '#f37423' }} /><span>Giọng → Nhạc</span></button>
            <button type="button" id="btn-open-vmix-quick" className="btn-secondary btn-sm" onClick={() => openTool(toolById('vmix-live-studio'))}><Radio size={15} style={{ color: '#ef4444' }} /><span>vMix 26</span></button>
            <button type="button" id="btn-open-shortlink-quick" className="btn-secondary btn-sm" onClick={() => openTool(toolById('shortlink-creator'))}><Link2 size={15} /><span>Shortlink</span></button>
            <button type="button" id="btn-theme-toggle" className="btn-icon-subtle" title="Sáng / Tối" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}</button>
          </div>
        </header>

        {redirectInfo && (
          <div className="jk-redirect">
            <div><strong>Shortlink /{redirectInfo.slug}</strong><span>→ {redirectInfo.targetUrl}</span></div>
            <a href={redirectInfo.targetUrl} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm"><ExternalLink size={14} /> Mở trang đích</a>
            <button type="button" className="btn-secondary btn-sm" onClick={() => { setRedirectInfo(null); navigate(''); }}>Đóng</button>
          </div>
        )}

        <main className="jk-content">
          {view === 'home' && (
            <>
              <section className="jk-hero">
                <div className="jk-hero-copy">
                  <h1>Mọi công cụ bạn cần, chạy ngay trên trình duyệt.</h1>
                  <p>Biến giọng nói thành bài hát, Video, vMix, audio, PDF, ảnh, dữ liệu, developer, văn bản, thiết kế, FileDrop P2P và shortlink — không tải lên máy chủ, không đăng ký.</p>
                  <div className="jk-hero-stats">
                    <span><b>{TOOLS.length}</b> công cụ</span><span><b>{SIDEBAR_ORDER.length}</b> danh mục</span><span><b>0</b> byte gửi lên server</span>
                  </div>
                </div>
                <UniversalDrop onFile={handleFile} onText={handleText} />
              </section>

              <section className="jk-section">
                <div className="jk-section-head"><h2>Thao tác nhanh</h2></div>
                <div className="jk-quick">
                  {QUICK_ACTIONS.map(toolById).filter(Boolean).map((t) => {
                    const c = catMeta(t.category);
                    return (
                      <button key={t.id} type="button" className="jk-quick-item" onClick={() => openTool(t)}>
                        <span style={{ background: c.bgLight, color: c.color }}><DynamicIcon name={t.icon} size={18} /></span>{t.nameEn}
                      </button>
                    );
                  })}
                </div>
              </section>

              <div className="jk-two-col">
                <section className="jk-section">
                  <div className="jk-section-head"><h2><Star size={16} /> Yêu thích</h2><button type="button" className="jk-link" onClick={() => navigate('favorites')}>Xem tất cả <ChevronRight size={14} /></button></div>
                  {favorites.length ? renderGrid(favorites.map(toolById).filter(Boolean).slice(0, 6), true) : <p className="jk-empty-note">Bấm ★ trên thẻ công cụ để ghim vào đây.</p>}
                </section>
                <section className="jk-section">
                  <div className="jk-section-head"><h2><Flame size={16} /> Dùng nhiều nhất</h2></div>
                  {topUsed.length ? (
                    <ol className="jk-top-list">
                      {topUsed.map(({ t, n }, i) => (
                        <li key={t.id}><button type="button" onClick={() => openTool(t)}><b>{i + 1}</b><DynamicIcon name={t.icon} size={16} /><span>{t.name}</span><small>{n} lần</small></button></li>
                      ))}
                    </ol>
                  ) : <p className="jk-empty-note">Thống kê sẽ xuất hiện khi bạn dùng công cụ.</p>}
                </section>
              </div>

              {recent.length > 0 && (
                <section className="jk-section">
                  <div className="jk-section-head"><h2><Clock size={16} /> Gần đây</h2><button type="button" className="jk-link" onClick={() => navigate('recent')}>Xem tất cả <ChevronRight size={14} /></button></div>
                  {renderGrid(recent.map(toolById).filter(Boolean).slice(0, 4), true)}
                </section>
              )}

              {SIDEBAR_ORDER.map((id) => {
                const c = catMeta(id);
                const list = TOOLS.filter((t) => t.category === id);
                return (
                  <section key={id} className="jk-section">
                    <div className="jk-section-head">
                      <h2><span className="jk-nav-dot" style={{ background: c.color }} />{c.name} <small>{list.length}</small></h2>
                      <button type="button" className="jk-link" onClick={() => navigate(`cat/${id}`)}>Mở nhóm <ChevronRight size={14} /></button>
                    </div>
                    {renderGrid(list.slice(0, 6))}
                  </section>
                );
              })}
            </>
          )}

          {(view === 'cat' || view === 'recent' || view === 'favorites') && (() => {
            const c = view === 'cat' ? catMeta(activeCat) : null;
            const list = view === 'cat' ? TOOLS.filter((t) => t.category === activeCat) : (view === 'recent' ? recent : favorites).map(toolById).filter(Boolean);
            const title = c ? c.name : view === 'recent' ? 'Gần đây' : 'Yêu thích';
            const desc = c ? c.description : view === 'recent' ? 'Các công cụ bạn mở gần nhất (lưu trên trình duyệt).' : 'Công cụ đã ghim ★ — lưu trên trình duyệt này.';
            return (
              <section className="jk-section">
                <div className="jk-page-head">
                  <div className="jk-crumbs"><button type="button" onClick={() => navigate('')}>Trang chủ</button><ChevronRight size={13} /><span>{title}</span></div>
                  <h1>{title} <small>{list.length}</small></h1>
                  <p>{desc}</p>
                  <input className="jk-input" style={{ maxWidth: 360 }} placeholder="Lọc trong danh sách…" value={filter} onChange={(e) => setFilter(e.target.value)} />
                </div>
                {list.filter(matchFilter).length ? renderGrid(list.filter(matchFilter)) : <p className="jk-empty-note">Chưa có công cụ nào.</p>}
                {view === 'recent' && recent.length > 0 && <button type="button" className="btn-secondary btn-sm" style={{ marginTop: 16 }} onClick={() => setRecent([])}>Xoá lịch sử</button>}
              </section>
            );
          })()}

          {view === 'tool' && activeTool && (() => {
            const siblings = TOOLS.filter((t) => t.category === activeTool.category);
            return (
              <section className="jk-tool">
                <div className="jk-tool-head">
                  <div className="jk-crumbs">
                    <button type="button" onClick={() => navigate('')}>Trang chủ</button><ChevronRight size={13} />
                    <button type="button" onClick={() => navigate(`cat/${activeTool.category}`)}>{catMeta(activeTool.category).name}</button><ChevronRight size={13} />
                    <span>{activeTool.name}</span>
                  </div>
                  <div className="jk-tool-title">
                    <span className="jk-card-icon" style={{ background: catMeta(activeTool.category).bgLight, color: catMeta(activeTool.category).color }}><DynamicIcon name={activeTool.icon} size={22} /></span>
                    <div><h1>{activeTool.name}</h1><p>{activeTool.desc}</p></div>
                    <button type="button" className={`jk-star big ${favorites.includes(activeTool.id) ? 'on' : ''}`} onClick={() => toggleFav(activeTool.id)} title="Yêu thích"><Star size={18} fill={favorites.includes(activeTool.id) ? 'currentColor' : 'none'} /></button>
                  </div>
                  {siblings.length > 1 && (
                    <div className="jk-sibling-row">
                      {siblings.map((t) => (
                        <button key={t.id} type="button" className={`jk-chip ${t.id === activeTool.id ? 'active' : ''}`} onClick={() => openTool(t)}>{t.name}</button>
                      ))}
                    </div>
                  )}
                </div>
                <Suspense fallback={fallback}>{renderEngine(activeTool)}</Suspense>
              </section>
            );
          })()}
        </main>

        <footer className="jk-footer">
          <span><strong>DNUTools</strong> — Đại học Đại Nam · React 19 + Webpack 5 · xử lý 100% phía trình duyệt.</span>
          <span>Nhấn <kbd>Ctrl</kbd>+<kbd>K</kbd> để tìm nhanh</span>
        </footer>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onOpenTool={openTool} onNavigate={navigate} onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))} theme={theme} />
      <InstallPwaModal open={installModalOpen} onClose={() => setInstallModalOpen(false)} />
      {toast}
    </div>
  );
}
