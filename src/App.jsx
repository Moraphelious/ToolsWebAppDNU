import { useState, useEffect, useMemo } from 'react';
import {
  Search, Sun, Moon, ArrowLeft, Link2, Copy, Check, ExternalLink,
  ShieldCheck, Zap, Layers, Sparkles, CheckCircle2, Radio
} from 'lucide-react';
import { CATEGORIES, TOOLS } from './data/toolsData';
import { DynamicIcon } from './components/DynamicIcon';
import { ShortlinkStudio, loadShortlinks, saveShortlinks } from './components/tools/ShortlinkStudio';
import { VideoEditorPage } from './components/tools/VideoEditorPage';
import { VMixStudio } from './components/tools/VMixStudio';
import { AudioStudio } from './components/tools/AudioStudio';
import { RecorderStudio, TextToSpeechStudio } from './components/tools/RecorderStudio';
import { PdfStudio } from './components/tools/PdfStudio';
import { ConverterStudio, ArchiveStudio } from './components/tools/ConverterStudio';

export default function App() {
  const [theme, setTheme] = useState('light');
  const [activeCategory, setActiveCategory] = useState('all');
  const [activeToolId, setActiveToolId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  // Quick Hero Shortlink widget state
  const [quickUrl, setQuickUrl] = useState('');
  const [quickCreated, setQuickCreated] = useState(null);
  const [quickCopied, setQuickCopied] = useState(false);

  // Redirect modal state when visiting /#/s/:slug or /#/r/:base64
  const [redirectInfo, setRedirectInfo] = useState(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev));
    }, 3200);
  };

  // Handle Hash Routing:
  // - /#/editor or /#/editor/:toolId -> Standalone Full-Viewport Video Editor Page (no homepage chrome!)
  // - /#/s/:slug or /#/r/:encoded -> Shortlink redirector
  // - /#/tool/:id -> Tool studio
  useEffect(() => {
    const checkHash = () => {
      const hash = window.location.hash || '';
      if (hash === '#/editor' || hash === '#/editor/') {
        setActiveToolId('video-editor');
      } else if (hash.startsWith('#/editor/')) {
        const subId = hash.replace('#/editor/', '').trim();
        const exists = TOOLS.find((t) => t.id === subId && t.engine === 'video');
        setActiveToolId(exists ? exists.id : 'video-editor');
      } else if (hash.startsWith('#/s/')) {
        const slug = hash.replace('#/s/', '').trim();
        const allLinks = loadShortlinks();
        const found = allLinks.find((item) => item.slug === slug);
        if (found) {
          const updated = allLinks.map((l) =>
            l.id === found.id ? { ...l, clicks: (l.clicks || 0) + 1 } : l
          );
          saveShortlinks(updated);
          setRedirectInfo({
            slug,
            targetUrl: found.originalUrl,
            title: found.title
          });
        } else {
          showToast(`Không tìm thấy shortlink có mã "${slug}"!`);
        }
      } else if (hash.startsWith('#/r/')) {
        const encoded = hash.replace('#/r/', '').trim();
        try {
          const decodedUrl = decodeURIComponent(atob(encoded));
          setRedirectInfo({
            slug: 'portable-link',
            targetUrl: decodedUrl,
            title: 'Liên Kết Tự Chứa (Portable Shortlink)'
          });
        } catch {
          showToast('Liên kết rút gọn tự chứa không hợp lệ.');
        }
      } else if (hash.startsWith('#/tool/')) {
        const tId = hash.replace('#/tool/', '').trim();
        const exists = TOOLS.find((t) => t.id === tId);
        if (exists) setActiveToolId(exists.id);
      } else if (hash === '' || hash === '#' || hash === '#/') {
        setActiveToolId(null);
      }
    };

    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  const activeTool = useMemo(
    () => TOOLS.find((t) => t.id === activeToolId) || null,
    [activeToolId]
  );

  const openTool = (tool) => {
    setActiveToolId(tool.id);
    if (tool.engine === 'video') {
      window.location.hash = tool.id === 'video-editor' ? '/editor' : `/editor/${tool.id}`;
    } else {
      window.location.hash = `/tool/${tool.id}`;
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeTool = () => {
    setActiveToolId(null);
    window.location.hash = '';
  };

  const handleQuickShorten = (e) => {
    e.preventDefault();
    let trimmed = quickUrl.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      trimmed = 'https://' + trimmed;
    }
    try {
      const parsed = new URL(trimmed);
      const slug = 'dnu-' + Math.random().toString(36).substring(2, 6);
      const list = loadShortlinks();
      const newEntry = {
        id: 'sl-' + Date.now(),
        slug,
        originalUrl: parsed.toString(),
        title: parsed.hostname,
        clicks: 0,
        createdAt: new Date().toISOString(),
        utm: null
      };
      saveShortlinks([newEntry, ...list]);
      setQuickCreated(newEntry);
      setQuickUrl('');
      showToast(`Đã rút gọn link thành /#/s/${slug}!`);
    } catch {
      showToast('Vui lòng nhập URL hợp lệ (VD: https://123apps.com)');
    }
  };

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TOOLS.filter((tool) => {
      const matchesCat = activeCategory === 'all' || tool.category === activeCategory;
      const matchesQuery =
        !q ||
        tool.name.toLowerCase().includes(q) ||
        tool.nameEn.toLowerCase().includes(q) ||
        tool.desc.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [activeCategory, searchQuery]);

  const getCategoryMeta = (catId) =>
    CATEGORIES.find((c) => c.id === catId) || CATEGORIES[0];

  const renderToolEngine = (tool) => {
    switch (tool.engine) {
      case 'shortlink':
        return <ShortlinkStudio tool={tool} onNotify={showToast} />;
      case 'vmix':
        return <VMixStudio tool={tool} onNotify={showToast} />;
      case 'audio':
        return <AudioStudio tool={tool} onNotify={showToast} />;
      case 'recorder':
        return <RecorderStudio tool={tool} onNotify={showToast} />;
      case 'tts':
        return <TextToSpeechStudio tool={tool} onNotify={showToast} />;
      case 'pdf':
        return <PdfStudio tool={tool} onNotify={showToast} />;
      case 'converter':
        return <ConverterStudio tool={tool} onNotify={showToast} />;
      case 'archive':
        return <ArchiveStudio tool={tool} onNotify={showToast} />;
      default:
        return <ShortlinkStudio tool={tool} onNotify={showToast} />;
    }
  };

  const baseOrigin =
    typeof window !== 'undefined'
      ? window.location.origin + window.location.pathname
      : 'https://dnu.tools/';

  // DEDICATED STANDALONE FULL-VIEWPORT VIDEO EDITOR SUB-PAGE (NO HOMEPAGE NAVBAR OR FOOTER!)
  if (activeTool?.engine === 'video') {
    return (
      <>
        <VideoEditorPage
          tool={activeTool}
          onBackHome={closeTool}
          onNotify={showToast}
        />
        {toastMsg && (
          <div className="toast-notification" role="status">
            <CheckCircle2 size={18} style={{ color: '#eab308' }} />
            <span>{toastMsg}</span>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="app-wrapper">
      {/* Top Sticky Navbar */}
      <header className="top-navbar">
        <div className="navbar-inner">
          <div
            className="brand-logo"
            onClick={closeTool}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === 'Enter' && closeTool()}
          >
            <div className="brand-mark">123</div>
            <div className="brand-text-col">
              <span className="brand-title">DNU 123Tools</span>
              <span className="brand-subtitle">Edit • Convert • Create • Shortlink • vMix</span>
            </div>
          </div>

          <nav className="nav-category-pills" aria-label="Danh mục công cụ">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                id={`nav-cat-${cat.id}`}
                type="button"
                className={`nav-pill ${
                  !activeTool && activeCategory === cat.id ? 'active' : ''
                }`}
                onClick={() => {
                  setActiveCategory(cat.id);
                  if (activeTool) closeTool();
                }}
              >
                <span>{cat.name}</span>
                {cat.badge && <span className="pill-badge">{cat.badge}</span>}
              </button>
            ))}
          </nav>

          <div className="navbar-actions">
            <button
              id="btn-open-vmix-quick"
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                const vmTool = TOOLS.find((t) => t.id === 'vmix-live-studio');
                if (vmTool) openTool(vmTool);
              }}
            >
              <Radio size={15} style={{ color: '#ef4444' }} />
              <span>vMix Live</span>
            </button>

            <button
              id="btn-open-shortlink-quick"
              type="button"
              className="btn-primary btn-sm"
              onClick={() => {
                const slTool = TOOLS.find((t) => t.id === 'shortlink-creator');
                if (slTool) openTool(slTool);
              }}
            >
              <Link2 size={15} />
              <span>Tạo Shortlink</span>
            </button>

            <button
              id="btn-theme-toggle"
              type="button"
              className="btn-icon-subtle"
              title="Đổi giao diện Sáng / Tối"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            >
              {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
            </button>
          </div>
        </div>
      </header>

      {/* Shortlink Redirect Interstitial Modal when accessing /#/s/:slug */}
      {redirectInfo && (
        <div className="main-container" style={{ paddingBottom: 0 }}>
          <div className="studio-panel" style={{ borderColor: 'var(--brand-primary)' }}>
            <div className="panel-header-flex">
              <div>
                <h3>Đang Chuyển Hướng Shortlink (/{redirectInfo.slug})</h3>
                <p>
                  Đích đến: <strong>{redirectInfo.targetUrl}</strong>
                </p>
              </div>
              <div className="btn-group-row">
                <a
                  href={redirectInfo.targetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-primary btn-sm"
                >
                  <ExternalLink size={15} />
                  <span>Mở Trang Đích Ngay</span>
                </a>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => {
                    setRedirectInfo(null);
                    window.location.hash = '';
                  }}
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="main-container">
        {!activeTool ? (
          <>
            {/* Hero Section with Instant Shortlink Bar */}
            <section className="hero-header">
              <div className="hero-top-grid">
                <div className="hero-headline">
                  <h1>
                    Bộ Công Cụ Trực Tuyến Cho Video, Audio, PDF, Chuyển Đổi File & Shortlink
                  </h1>
                  <p>
                    Lấy cảm hứng từ sự tiện lợi của <strong>123apps.com</strong> — Toàn bộ 35+ công cụ xử lý trực tiếp trên trình duyệt của bạn, bảo mật tuyệt đối và tích hợp thêm Studio Tạo Shortlink & Mã QR chuyên nghiệp.
                  </p>
                  <div className="hero-stats-row">
                    <span className="stat-chip">
                      <Zap size={14} /> Xử lý tức thì Client-Side
                    </span>
                    <span className="stat-chip">
                      <ShieldCheck size={14} /> Không giới hạn dung lượng & Không quảng cáo
                    </span>
                    <span className="stat-chip">
                      <Layers size={14} /> 5 Nhóm Công Cụ Đa Năng
                    </span>
                  </div>
                </div>

                {/* Quick Shortlink Generator right in Hero */}
                <div className="quick-shortlink-card">
                  <div className="quick-card-head">
                    <span className="quick-card-title">
                      <Link2 size={16} /> Rút Gọn Link Nhanh (Instant Shortlink)
                    </span>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => {
                        const slTool = TOOLS.find((t) => t.id === 'shortlink-creator');
                        if (slTool) openTool(slTool);
                      }}
                    >
                      Mở Studio Đầy Đủ →
                    </button>
                  </div>

                  <form className="quick-form-row" onSubmit={handleQuickShorten}>
                    <input
                      id="hero-quick-shortlink-input"
                      type="text"
                      placeholder="Dán link dài cần rút gọn (VD: https://...)"
                      value={quickUrl}
                      onChange={(e) => setQuickUrl(e.target.value)}
                    />
                    <button type="submit" className="btn-primary">
                      Rút Gọn
                    </button>
                  </form>

                  {quickCreated && (
                    <div className="quick-result-strip">
                      <span className="mono-text">
                        /#/s/<strong>{quickCreated.slug}</strong>
                      </span>
                      <div className="btn-group-row">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => {
                            const full = `${baseOrigin.replace(/\/$/, '')}/#/s/${quickCreated.slug}`;
                            navigator.clipboard.writeText(full);
                            setQuickCopied(true);
                            showToast('Đã sao chép Shortlink!');
                            setTimeout(() => setQuickCopied(false), 2000);
                          }}
                        >
                          {quickCopied ? <Check size={13} /> : <Copy size={13} />}
                          <span>{quickCopied ? 'Đã chép' : 'Copy'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => {
                            const slTool = TOOLS.find((t) => t.id === 'shortlink-creator');
                            if (slTool) openTool(slTool);
                          }}
                        >
                          Mã QR
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Search and Quick Filter Bar */}
              <div className="catalog-toolbar">
                <div className="search-box-wrap">
                  <Search size={17} className="search-box-icon" />
                  <input
                    id="tool-search-input"
                    type="text"
                    className="search-input"
                    placeholder="Tìm công cụ: Cắt video, Gộp PDF, Tạo shortlink, QR code, Ghi âm..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                <div className="nav-category-pills">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      className={`nav-pill ${activeCategory === cat.id ? 'active' : ''}`}
                      onClick={() => setActiveCategory(cat.id)}
                    >
                      <span>{cat.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Categorized 123apps Tool Grid */}
            {CATEGORIES.filter(
              (c) => c.id !== 'all' && (activeCategory === 'all' || activeCategory === c.id)
            ).map((category) => {
              const catTools = filteredTools.filter((t) => t.category === category.id);
              if (catTools.length === 0) return null;

              return (
                <section key={category.id} className="category-section">
                  <div className="category-header">
                    <div className="category-title-wrap">
                      <span
                        className="category-dot"
                        style={{ backgroundColor: category.color }}
                      />
                      <h2>
                        {category.name} ({catTools.length})
                      </h2>
                      {category.badge && <span className="pill-badge">{category.badge}</span>}
                    </div>
                    <p>{category.description}</p>
                  </div>

                  <div className="tools-grid">
                    {catTools.map((tool) => (
                      <button
                        key={tool.id}
                        id={`tool-card-${tool.id}`}
                        type="button"
                        className="tool-card"
                        onClick={() => openTool(tool)}
                      >
                        <div
                          className="tool-icon-box"
                          style={{
                            backgroundColor: category.bgLight,
                            color: category.color
                          }}
                        >
                          <DynamicIcon name={tool.icon} size={21} />
                        </div>
                        <div className="tool-card-body">
                          <div className="tool-card-title-row">
                            <span className="tool-card-title">{tool.name}</span>
                            {tool.badge && <span className="hot-badge">{tool.badge}</span>}
                          </div>
                          <span className="tool-card-sub">{tool.nameEn}</span>
                          <p className="tool-card-desc">{tool.desc}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              );
            })}
          </>
        ) : (
          /* Active Tool Studio Workspace */
          <section className="workspace-shell">
            <div className="workspace-topbar">
              <div className="workspace-title-group">
                <button
                  id="btn-back-catalog"
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={closeTool}
                >
                  <ArrowLeft size={16} />
                  <span>Tất cả công cụ</span>
                </button>

                <div
                  className="tool-icon-box"
                  style={{
                    backgroundColor: getCategoryMeta(activeTool.category).bgLight,
                    color: getCategoryMeta(activeTool.category).color
                  }}
                >
                  <DynamicIcon name={activeTool.icon} size={22} />
                </div>

                <div>
                  <h1>
                    {activeTool.name} — <span style={{ fontWeight: 400 }}>{activeTool.nameEn}</span>
                  </h1>
                  <p>{activeTool.desc}</p>
                </div>
              </div>

              {/* Sibling tools quick switcher within same category */}
              <div>
                <select
                  aria-label="Chuyển nhanh công cụ cùng nhóm"
                  value={activeTool.id}
                  onChange={(e) => {
                    const found = TOOLS.find((t) => t.id === e.target.value);
                    if (found) openTool(found);
                  }}
                  style={{
                    padding: '0.45rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-strong)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-primary)'
                  }}
                >
                  {TOOLS.filter((t) => t.category === activeTool.category).map((sibling) => (
                    <option key={sibling.id} value={sibling.id}>
                      Chuyển sang: {sibling.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {renderToolEngine(activeTool)}
          </section>
        )}
      </main>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="toast-notification" role="status">
          <CheckCircle2 size={18} style={{ color: '#38bdf8' }} />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Footer */}
      <footer className="site-footer">
        <div className="footer-inner">
          <div>
            <strong>DNU 123Tools WebApp</strong> — Bộ công cụ Video, Audio, PDF, Chuyển đổi File & Shortlink trực tuyến.
          </div>
          <div>
            Xây dựng với React 19 + Vite • Xử lý 100% Client-Side (Web Audio, Canvas, pdf-lib, JSZip & QRCode)
          </div>
        </div>
      </footer>
    </div>
  );
}
