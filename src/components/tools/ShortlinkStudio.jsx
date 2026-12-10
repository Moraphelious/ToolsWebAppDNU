import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import {
  Link2, Copy, Check, ExternalLink, QrCode, Trash2, BarChart3,
  Sparkles, Download, Plus, Share2, Globe, ArrowUpRight, Shield, Layers, RefreshCw
} from 'lucide-react';
import { DEFAULT_SHORTLINKS } from '../../data/toolsData';

const STORAGE_KEY = 'dnu_shortlinks_v1';

export function loadShortlinks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_SHORTLINKS));
      return DEFAULT_SHORTLINKS;
    }
    return JSON.parse(raw);
  } catch {
    return DEFAULT_SHORTLINKS;
  }
}

export function saveShortlinks(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    console.error(e);
  }
}

function generateSlug(len = 6) {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function ShortlinkStudio({ tool, onNotify }) {
  const [activeTab, setActiveTab] = useState(tool?.mode || 'shorten');
  const [links, setLinks] = useState(() => loadShortlinks());
  const [urlInput, setUrlInput] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedId, setCopiedId] = useState(null);

  // UTM state
  const [utmSource, setUtmSource] = useState('facebook');
  const [utmMedium, setUtmMedium] = useState('social');
  const [utmCampaign, setUtmCampaign] = useState('autumn_sale');
  const [utmContent, setUtmContent] = useState('');

  // QR generator standalone state
  const [qrText, setQrText] = useState('https://dainam.edu.vn/');
  const [qrFg, setQrFg] = useState('#0f172a');
  const [qrBg, setQrBg] = useState('#ffffff');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [selectedLinkForQr, setSelectedLinkForQr] = useState(null);

  // Bulk state
  const [bulkText, setBulkText] = useState('https://dainam.edu.vn/\nhttps://developer.mozilla.org/\nhttps://react.dev/');

  useEffect(() => {
    if (tool?.mode) {
      setActiveTab(tool.mode);
    }
  }, [tool?.mode]);

  useEffect(() => {
    let target = qrText || 'https://dainam.edu.vn/';
    QRCode.toDataURL(target, {
      width: 320,
      margin: 2,
      color: {
        dark: qrFg,
        light: qrBg
      }
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => {});
  }, [qrText, qrFg, qrBg]);

  const baseOrigin = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : 'https://dnu.tools/';

  const buildLocalShortUrl = (slug) => `${baseOrigin.replace(/\/$/, '')}/#/s/${slug}`;
  const buildPortableShortUrl = (originalUrl) => {
    const encoded = btoa(encodeURIComponent(originalUrl));
    return `${baseOrigin.replace(/\/$/, '')}/#/r/${encoded}`;
  };

  const normalizeUrl = (raw) => {
    let trimmed = raw.trim();
    if (!trimmed) return '';
    if (!/^https?:\/\//i.test(trimmed)) {
      trimmed = 'https://' + trimmed;
    }
    return trimmed;
  };

  const handleCreateShortlink = (e) => {
    e.preventDefault();
    setErrorMsg('');

    let finalUrl = normalizeUrl(urlInput);
    if (!finalUrl) {
      setErrorMsg('Vui lòng nhập đường dẫn URL hợp lệ.');
      return;
    }

    try {
      const parsed = new URL(finalUrl);
      if (activeTab === 'utm') {
        if (utmSource) parsed.searchParams.set('utm_source', utmSource.trim());
        if (utmMedium) parsed.searchParams.set('utm_medium', utmMedium.trim());
        if (utmCampaign) parsed.searchParams.set('utm_campaign', utmCampaign.trim());
        if (utmContent) parsed.searchParams.set('utm_content', utmContent.trim());
        finalUrl = parsed.toString();
      }
    } catch {
      setErrorMsg('Định dạng URL không hợp lệ. Ví dụ: https://example.com');
      return;
    }

    const cleanSlug = (customSlug.trim() || generateSlug(6))
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-');

    if (links.some((item) => item.slug === cleanSlug)) {
      setErrorMsg(`Bí danh "${cleanSlug}" đã tồn tại. Vui lòng chọn bí danh khác!`);
      return;
    }

    const newEntry = {
      id: 'sl-' + Date.now(),
      slug: cleanSlug,
      originalUrl: finalUrl,
      title: titleInput.trim() || new URL(finalUrl).hostname,
      clicks: 0,
      createdAt: new Date().toISOString(),
      utm: activeTab === 'utm' ? { source: utmSource, medium: utmMedium, campaign: utmCampaign } : null
    };

    const updated = [newEntry, ...links];
    setLinks(updated);
    saveShortlinks(updated);
    setUrlInput('');
    setCustomSlug('');
    setTitleInput('');
    setSelectedLinkForQr(newEntry);
    setQrText(buildLocalShortUrl(newEntry.slug));
    onNotify?.(`Đã tạo shortlink /s/${cleanSlug} thành công!`);
  };

  const handleBulkShorten = () => {
    const lines = bulkText
      .split('\n')
      .map((l) => normalizeUrl(l))
      .filter((l) => {
        try {
          new URL(l);
          return true;
        } catch {
          return false;
        }
      });

    if (lines.length === 0) {
      setErrorMsg('Không tìm thấy URL hợp lệ nào trong danh sách.');
      return;
    }

    const created = lines.map((u, idx) => ({
      id: `sl-${Date.now()}-${idx}`,
      slug: generateSlug(6),
      originalUrl: u,
      title: new URL(u).hostname,
      clicks: 0,
      createdAt: new Date().toISOString(),
      utm: null
    }));

    const updated = [...created, ...links];
    setLinks(updated);
    saveShortlinks(updated);
    onNotify?.(`Đã rút gọn hàng loạt ${created.length} đường dẫn!`);
    setActiveTab('analytics');
  };

  const handleCopy = (text, id) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    onNotify?.('Đã sao chép liên kết vào bộ nhớ tạm!');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleSimulateVisit = (item) => {
    const updated = links.map((l) =>
      l.id === item.id ? { ...l, clicks: (l.clicks || 0) + 1 } : l
    );
    setLinks(updated);
    saveShortlinks(updated);
    window.open(item.originalUrl, '_blank', 'noopener,noreferrer');
  };

  const handleDelete = (id) => {
    const updated = links.filter((l) => l.id !== id);
    setLinks(updated);
    saveShortlinks(updated);
    onNotify?.('Đã xóa shortlink.');
  };

  const handleExportCsv = () => {
    const header = 'Slug,ShortURL,OriginalURL,Title,Clicks,CreatedAt\n';
    const rows = links
      .map(
        (l) =>
          `"${l.slug}","${buildLocalShortUrl(l.slug)}","${l.originalUrl}","${l.title}",${l.clicks},"${l.createdAt}"`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dnu-shortlinks-report.csv';
    a.click();
  };

  const totalClicks = links.reduce((acc, item) => acc + (item.clicks || 0), 0);

  return (
    <div className="tool-workspace">
      {/* Sub-navigation Tabs */}
      <div className="studio-tabs">
        <button
          id="tab-shorten"
          className={`studio-tab ${activeTab === 'shorten' ? 'active' : ''}`}
          onClick={() => setActiveTab('shorten')}
        >
          <Link2 size={16} />
          <span>Rút Gọn Link Nhanh</span>
        </button>
        <button
          id="tab-qr"
          className={`studio-tab ${activeTab === 'qr' ? 'active' : ''}`}
          onClick={() => setActiveTab('qr')}
        >
          <QrCode size={16} />
          <span>Tạo Mã QR Code</span>
        </button>
        <button
          id="tab-utm"
          className={`studio-tab ${activeTab === 'utm' ? 'active' : ''}`}
          onClick={() => setActiveTab('utm')}
        >
          <Sparkles size={16} />
          <span>UTM Campaign Builder</span>
        </button>
        <button
          id="tab-bulk"
          className={`studio-tab ${activeTab === 'bulk' ? 'active' : ''}`}
          onClick={() => setActiveTab('bulk')}
        >
          <Layers size={16} />
          <span>Rút Gọn Hàng Loạt</span>
        </button>
        <button
          id="tab-analytics"
          className={`studio-tab ${activeTab === 'analytics' ? 'active' : ''}`}
          onClick={() => setActiveTab('analytics')}
        >
          <BarChart3 size={16} />
          <span>Quản Lý & Thống Kê ({links.length})</span>
        </button>
      </div>

      {/* Main Content Area */}
      {(activeTab === 'shorten' || activeTab === 'utm') && (
        <div className="shortlink-grid">
          <form className="studio-panel" onSubmit={handleCreateShortlink}>
            <div className="panel-header">
              <h3>
                {activeTab === 'utm'
                  ? 'Tạo Shortlink Kèm Tham Số Chiến Dịch UTM'
                  : 'Rút Gọn Đường Dẫn URL Dài'}
              </h3>
              <p>
                Hỗ trợ bí danh (custom alias) dễ nhớ, tự động sinh QR Code và liên kết chuyển hướng trực tiếp.
              </p>
            </div>

            <div className="form-group">
              <label htmlFor="url-dest-input">Đường dẫn gốc (Destination URL) *</label>
              <div className="input-with-icon">
                <Globe size={18} className="input-icon" />
                <input
                  id="url-dest-input"
                  type="text"
                  placeholder="https://example.com/bai-viet-rat-dai-can-rut-gon..."
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="custom-slug-input">Bí danh rút gọn (Tùy chọn)</label>
                <div className="slug-prefix-box">
                  <span className="slug-prefix">/#/s/</span>
                  <input
                    id="custom-slug-input"
                    type="text"
                    placeholder="khuyen-mai-2026"
                    value={customSlug}
                    onChange={(e) => setCustomSlug(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-icon-subtle"
                    title="Tạo mã ngẫu nhiên"
                    onClick={() => setCustomSlug(generateSlug(6))}
                  >
                    <RefreshCw size={15} />
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="link-title-input">Ghi chú / Tiêu đề link</label>
                <input
                  id="link-title-input"
                  type="text"
                  placeholder="VD: Landing Page Sự Kiện DNU"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                />
              </div>
            </div>

            {activeTab === 'utm' && (
              <div className="utm-subpanel">
                <div className="utm-subpanel-title">Tham số theo dõi Marketing (UTM Parameters)</div>
                <div className="form-row-2">
                  <div className="form-group">
                    <label>utm_source (Nguồn)</label>
                    <input
                      type="text"
                      value={utmSource}
                      onChange={(e) => setUtmSource(e.target.value)}
                      placeholder="facebook, google, newsletter"
                    />
                  </div>
                  <div className="form-group">
                    <label>utm_medium (Phương tiện)</label>
                    <input
                      type="text"
                      value={utmMedium}
                      onChange={(e) => setUtmMedium(e.target.value)}
                      placeholder="cpc, social, banner, email"
                    />
                  </div>
                </div>
                <div className="form-row-2">
                  <div className="form-group">
                    <label>utm_campaign (Tên chiến dịch)</label>
                    <input
                      type="text"
                      value={utmCampaign}
                      onChange={(e) => setUtmCampaign(e.target.value)}
                      placeholder="summer_promo"
                    />
                  </div>
                  <div className="form-group">
                    <label>utm_content (Nội dung A/B test)</label>
                    <input
                      type="text"
                      value={utmContent}
                      onChange={(e) => setUtmContent(e.target.value)}
                      placeholder="cta_button_top"
                    />
                  </div>
                </div>
              </div>
            )}

            {errorMsg && <div className="alert-error">{errorMsg}</div>}

            <div className="form-actions">
              <button id="btn-create-shortlink" type="submit" className="btn-primary">
                <Plus size={18} />
                <span>Tạo Shortlink & Mã QR Ngay</span>
              </button>
            </div>
          </form>

          {/* Instant QR & Quick Preview Card */}
          <div className="studio-panel qr-side-preview">
            <div className="panel-header">
              <h3>Mã QR & Link Vừa Tạo</h3>
              <p>Quét mã QR bằng điện thoại hoặc sao chép link ngắn</p>
            </div>

            <div className="qr-canvas-box">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt="QR Code Preview" className="qr-preview-img" />
              ) : (
                <div className="qr-placeholder">Đang tạo QR...</div>
              )}
            </div>

            {selectedLinkForQr ? (
              <div className="created-link-callout">
                <div className="created-slug-line">
                  <span className="mono-badge">/#/s/{selectedLinkForQr.slug}</span>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() =>
                      handleCopy(buildLocalShortUrl(selectedLinkForQr.slug), selectedLinkForQr.id)
                    }
                  >
                    {copiedId === selectedLinkForQr.id ? <Check size={14} /> : <Copy size={14} />}
                    <span>Copy</span>
                  </button>
                </div>
                <p className="truncate-url">{selectedLinkForQr.originalUrl}</p>
              </div>
            ) : (
              <p className="muted-caption">
                Điền URL bên trái và nhấn Tạo Shortlink để nhận link rút gọn kèm mã QR riêng.
              </p>
            )}

            {qrDataUrl && (
              <a
                href={qrDataUrl}
                download={`qrcode-${selectedLinkForQr?.slug || 'dnu'}.png`}
                className="btn-secondary full-width"
              >
                <Download size={16} />
                <span>Tải Ảnh QR Code (PNG)</span>
              </a>
            )}
          </div>
        </div>
      )}

      {activeTab === 'qr' && (
        <div className="shortlink-grid">
          <div className="studio-panel">
            <div className="panel-header">
              <h3>Trình Tạo Mã QR Code Tùy Chỉnh</h3>
              <p>Nhập bất kỳ đường dẫn Website, Shortlink, WiFi hoặc văn bản để xuất mã QR sắc nét.</p>
            </div>

            <div className="form-group">
              <label htmlFor="qr-content-input">Nội dung hoặc URL cần mã hóa vào QR</label>
              <input
                id="qr-content-input"
                type="text"
                value={qrText}
                onChange={(e) => setQrText(e.target.value)}
                placeholder="https://..."
              />
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="qr-fg-color">Màu nét QR (Foreground)</label>
                <div className="color-picker-row">
                  <input
                    id="qr-fg-color"
                    type="color"
                    value={qrFg}
                    onChange={(e) => setQrFg(e.target.value)}
                  />
                  <span className="mono-text">{qrFg}</span>
                </div>
              </div>
              <div className="form-group">
                <label htmlFor="qr-bg-color">Màu nền QR (Background)</label>
                <div className="color-picker-row">
                  <input
                    id="qr-bg-color"
                    type="color"
                    value={qrBg}
                    onChange={(e) => setQrBg(e.target.value)}
                  />
                  <span className="mono-text">{qrBg}</span>
                </div>
              </div>
            </div>

            <div className="preset-colors">
              <span>Bảng màu nhanh:</span>
              <button
                type="button"
                className="color-chip"
                onClick={() => {
                  setQrFg('#0f172a');
                  setQrBg('#ffffff');
                }}
              >
                Cổ điển
              </button>
              <button
                type="button"
                className="color-chip"
                onClick={() => {
                  setQrFg('#0284c7');
                  setQrBg('#f0f9ff');
                }}
              >
                Ocean Blue
              </button>
              <button
                type="button"
                className="color-chip"
                onClick={() => {
                  setQrFg('#047857');
                  setQrBg('#ecfdf5');
                }}
              >
                Emerald
              </button>
              <button
                type="button"
                className="color-chip"
                onClick={() => {
                  setQrFg('#be123c');
                  setQrBg('#fff1f2');
                }}
              >
                Crimson
              </button>
            </div>
          </div>

          <div className="studio-panel qr-side-preview">
            <div className="qr-canvas-box">
              {qrDataUrl && <img src={qrDataUrl} alt="Custom QR" className="qr-preview-img" />}
            </div>
            {qrDataUrl && (
              <a href={qrDataUrl} download="dnu-custom-qrcode.png" className="btn-primary full-width">
                <Download size={16} />
                <span>Tải Mã QR Độ Phân Giải Cao (PNG)</span>
              </a>
            )}
          </div>
        </div>
      )}

      {activeTab === 'bulk' && (
        <div className="studio-panel">
          <div className="panel-header">
            <h3>Rút Gọn Hàng Loạt (Bulk URL Shortener)</h3>
            <p>Dán danh sách các đường dẫn (mỗi dòng 1 URL) để hệ thống tự động tạo shortlink hàng loạt.</p>
          </div>
          <div className="form-group">
            <label htmlFor="bulk-urls-textarea">Danh sách URL (Mỗi dòng 1 link)</label>
            <textarea
              id="bulk-urls-textarea"
              rows={6}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder="https://example.com/page-1&#10;https://example.com/page-2"
            />
          </div>
          <div className="form-actions">
            <button type="button" className="btn-primary" onClick={handleBulkShorten}>
              <Layers size={18} />
              <span>Tạo Shortlink Cho Tất Cả Các Dòng</span>
            </button>
          </div>
        </div>
      )}

      {/* Always show Link Table below or inside Analytics */}
      <div className="studio-panel mt-panel">
        <div className="panel-header-flex">
          <div>
            <h3>Danh Sách Shortlink & Thống Kê Lượt Click</h3>
            <p>
              Tổng cộng <strong>{links.length}</strong> liên kết đang hoạt động •{' '}
              <strong>{totalClicks}</strong> lượt truy cập
            </p>
          </div>
          <div className="header-actions">
            <button type="button" className="btn-secondary btn-sm" onClick={handleExportCsv}>
              <Download size={15} />
              <span>Xuất Báo Cáo CSV</span>
            </button>
          </div>
        </div>

        <div className="shortlink-list">
          {links.map((item) => {
            const localShort = buildLocalShortUrl(item.slug);
            const portableShort = buildPortableShortUrl(item.originalUrl);

            return (
              <div key={item.id} className="shortlink-row">
                <div className="shortlink-main">
                  <div className="shortlink-title-line">
                    <span className="shortlink-title">{item.title}</span>
                    {item.utm && (
                      <span className="utm-pill">
                        UTM: {item.utm.source}/{item.utm.medium}
                      </span>
                    )}
                  </div>

                  <div className="shortlink-urls">
                    <a
                      href={`#/s/${item.slug}`}
                      onClick={(e) => {
                        e.preventDefault();
                        handleSimulateVisit(item);
                      }}
                      className="short-url-anchor"
                    >
                      <span>/#/s/{item.slug}</span>
                      <ArrowUpRight size={14} />
                    </a>
                    <span className="url-arrow">→</span>
                    <span className="original-url-text" title={item.originalUrl}>
                      {item.originalUrl}
                    </span>
                  </div>
                </div>

                <div className="shortlink-stats-actions">
                  <div className="click-counter" title="Tổng số lượt click chuyển hướng">
                    <BarChart3 size={15} />
                    <span>{item.clicks || 0} clicks</span>
                  </div>

                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => handleCopy(localShort, item.id)}
                    title="Sao chép Shortlink"
                  >
                    {copiedId === item.id ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedId === item.id ? 'Đã chép' : 'Copy Link'}</span>
                  </button>

                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => handleCopy(portableShort, item.id + '-p')}
                    title="Link tự chứa (Portable Redirect Link) hoạt động trên mọi thiết bị không cần Database"
                  >
                    {copiedId === item.id + '-p' ? <Check size={14} /> : <Share2 size={14} />}
                    <span>Link Tự Chứa</span>
                  </button>

                  <button
                    type="button"
                    className="btn-icon-subtle"
                    title="Hiển thị Mã QR của link này"
                    onClick={() => {
                      setSelectedLinkForQr(item);
                      setQrText(localShort);
                      setActiveTab('qr');
                    }}
                  >
                    <QrCode size={16} />
                  </button>

                  <button
                    type="button"
                    className="btn-icon-subtle"
                    title="Mở & Kiểm tra chuyển hướng"
                    onClick={() => handleSimulateVisit(item)}
                  >
                    <ExternalLink size={16} />
                  </button>

                  <button
                    type="button"
                    className="btn-icon-subtle danger"
                    title="Xóa Shortlink"
                    onClick={() => handleDelete(item.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
