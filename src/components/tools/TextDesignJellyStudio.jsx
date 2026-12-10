import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { CopyBtn, JkTabs } from './DevJellyStudio';

/* Text & Design Studio — Markdown live editor, Text Analyzer, Line Cleaner,
   Extractor, Case Converter; Color Picker/Harmonies/WCAG Contrast,
   CSS Gradient, Box-Shadow & Border-Radius generator. */

/* ---------- Mini Markdown renderer (safe: escapes HTML first) ---------- */
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/!\[([^\]]*)\]\((https?:[^)\s]+)\)/g, '<img alt="$1" src="$2"/>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
export function renderMarkdown(md) {
  const lines = md.split('\n');
  let html = '';
  let list = null;
  let code = null;
  const closeList = () => { if (list) { html += `</${list}>`; list = null; } };
  for (const line of lines) {
    if (code !== null) {
      if (line.startsWith('```')) { html += `<pre><code>${esc(code)}</code></pre>`; code = null; } else code += line + '\n';
      continue;
    }
    if (line.startsWith('```')) { closeList(); code = ''; continue; }
    const h = line.match(/^(#{1,6})\s+(.*)/);
    if (h) { closeList(); html += `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`; continue; }
    if (/^\s*[-*]\s+\[( |x)\]\s+/.test(line)) { if (list !== 'ul') { closeList(); html += '<ul class="task">'; list = 'ul'; } const done = /\[x\]/.test(line); html += `<li><input type="checkbox" disabled ${done ? 'checked' : ''}/> ${inline(line.replace(/^\s*[-*]\s+\[( |x)\]\s+/, ''))}</li>`; continue; }
    if (/^\s*[-*]\s+/.test(line)) { if (list !== 'ul') { closeList(); html += '<ul>'; list = 'ul'; } html += `<li>${inline(line.replace(/^\s*[-*]\s+/, ''))}</li>`; continue; }
    if (/^\s*\d+\.\s+/.test(line)) { if (list !== 'ol') { closeList(); html += '<ol>'; list = 'ol'; } html += `<li>${inline(line.replace(/^\s*\d+\.\s+/, ''))}</li>`; continue; }
    closeList();
    if (/^>\s?/.test(line)) { html += `<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`; continue; }
    if (/^(-{3,}|\*{3,})$/.test(line.trim())) { html += '<hr/>'; continue; }
    if (/^\|.*\|$/.test(line.trim())) {
      if (/^\|[\s:-|]+\|$/.test(line.trim())) continue;
      const cells = line.trim().slice(1, -1).split('|').map((c) => `<td>${inline(c.trim())}</td>`).join('');
      html += `<table><tr>${cells}</tr></table>`;
      continue;
    }
    if (line.trim()) html += `<p>${inline(line)}</p>`;
  }
  closeList();
  if (code !== null) html += `<pre><code>${esc(code)}</code></pre>`;
  return html.replace(/<\/table><table>/g, '');
}

const MD_SAMPLE = `# DNU Tools ✦ Markdown

Soạn thảo **Markdown** và xem trước *ngay lập tức*.

- [x] Chạy 100% trên trình duyệt
- [ ] Xuất HTML / .md
- Hỗ trợ \`code\`, [link](https://jellykit.site) và ~~gạch~~

> Ghi chú: dữ liệu không rời khỏi máy bạn.

| Công cụ | Nhóm |
|---|---|
| FileDrop | Files |
| vMix 26 | Video |

\`\`\`js
console.log('Xin chào');
\`\`\``;

function MarkdownEditor({ initialFile }) {
  const [md, setMd] = useState(MD_SAMPLE);
  useEffect(() => { if (initialFile) initialFile.text().then(setMd).catch(() => {}); }, [initialFile]);
  const html = useMemo(() => renderMarkdown(md), [md]);
  const dl = (content, name, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click(); };
  return (
    <>
      <div className="jk-row wrap">
        <button type="button" className="btn-secondary btn-sm" onClick={() => dl(md, 'note.md', 'text/markdown')}><Download size={13} /> .md</button>
        <button type="button" className="btn-secondary btn-sm" onClick={() => dl(`<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;max-width:760px;margin:2rem auto">${html}</body>`, 'note.html', 'text/html')}><Download size={13} /> .html</button>
        <CopyBtn text={html} label="Copy HTML" />
      </div>
      <div className="jk-grid-2">
        <textarea className="jk-textarea" rows={22} value={md} onChange={(e) => setMd(e.target.value)} spellCheck={false} aria-label="Markdown" />
        <div className="jk-panel jk-md" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </>
  );
}

function TextAnalyzer() {
  const [t, setT] = useState('Dán văn bản của bạn vào đây để đếm số từ, ký tự, câu và thời gian đọc. DNU Tools chạy hoàn toàn trên trình duyệt.');
  const words = t.trim() ? t.trim().split(/\s+/) : [];
  const freq = useMemo(() => {
    const m = {};
    words.forEach((w) => { const k = w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); if (k.length > 2) m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 10);
  }, [t]); // eslint-disable-line react-hooks/exhaustive-deps
  const stats = [
    ['Từ', words.length], ['Ký tự', t.length], ['Không khoảng trắng', t.replace(/\s/g, '').length],
    ['Câu', (t.match(/[^.!?…]+[.!?…]+/g) || []).length || (t.trim() ? 1 : 0)], ['Đoạn', t.split(/\n\s*\n/).filter((p) => p.trim()).length],
    ['Thời gian đọc', `${Math.max(1, Math.ceil(words.length / 220))} phút`], ['Thời gian nói', `${Math.max(1, Math.ceil(words.length / 140))} phút`]
  ];
  return (
    <div className="jk-grid-2 wide-left">
      <textarea className="jk-textarea" rows={16} value={t} onChange={(e) => setT(e.target.value)} />
      <div className="jk-panel">
        <div className="jk-stat-row two">{stats.map(([k, v]) => <div key={k} className="jk-stat"><span>{k}</span><strong>{v}</strong></div>)}</div>
        <div className="jk-panel-head"><h4>Từ xuất hiện nhiều nhất</h4></div>
        <div className="jk-bars">{freq.map(([w, c]) => <div key={w} className="jk-bar-row"><span>{w}</span><div><i style={{ width: `${(c / freq[0][1]) * 100}%` }} /></div><b>{c}</b></div>)}</div>
      </div>
    </div>
  );
}

const CLEAN_OPS = {
  dedupe: ['Xoá dòng trùng', (l) => [...new Set(l)]],
  empty: ['Xoá dòng trống', (l) => l.filter((x) => x.trim())],
  trim: ['Trim mỗi dòng', (l) => l.map((x) => x.trim())],
  sortAZ: ['Sắp xếp A→Z', (l) => [...l].sort((a, b) => a.localeCompare(b, 'vi'))],
  sortZA: ['Sắp xếp Z→A', (l) => [...l].sort((a, b) => b.localeCompare(a, 'vi'))],
  reverse: ['Đảo thứ tự', (l) => [...l].reverse()],
  shuffle: ['Xáo trộn', (l) => [...l].sort(() => Math.random() - 0.5)],
  number: ['Đánh số dòng', (l) => l.map((x, i) => `${i + 1}. ${x}`)]
};
const CASES = {
  upper: ['HOA', (s) => s.toUpperCase()],
  lower: ['thường', (s) => s.toLowerCase()],
  title: ['Viết Hoa Đầu', (s) => s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase())],
  sentence: ['Câu thường', (s) => s.toLowerCase().replace(/(^\s*\p{L}|[.!?]\s+\p{L})/gu, (m) => m.toUpperCase())],
  slug: ['slug-url', (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')],
  camel: ['camelCase', (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+(.)/g, (m, c) => c.toUpperCase())],
  snake: ['snake_case', (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')],
  noaccent: ['Bỏ dấu', (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')]
};
function TextCleaner() {
  const [t, setT] = useState('chuối\ntáo\n\n  cam  \ntáo\nxoài\nchuối');
  const apply = (fn) => setT(fn(t.split('\n')).join('\n'));
  return (
    <div className="jk-panel">
      <div className="jk-row wrap">{Object.entries(CLEAN_OPS).map(([k, [label, fn]]) => <button key={k} type="button" className="jk-chip" onClick={() => apply(fn)}>{label}</button>)}</div>
      <div className="jk-row wrap">{Object.entries(CASES).map(([k, [label, fn]]) => <button key={k} type="button" className="jk-chip" onClick={() => setT(fn(t))}>{label}</button>)}</div>
      <textarea className="jk-textarea" rows={14} value={t} onChange={(e) => setT(e.target.value)} />
      <div className="jk-row"><span className="jk-muted">{t.split('\n').length} dòng</span><CopyBtn text={t} /></div>
    </div>
  );
}

function Extractor() {
  const [t, setT] = useState('Liên hệ an@dnu.com hoặc 0912 345 678. Xem https://jellykit.site và https://github.com/Moraphelious #react #webpack @dnu_tools');
  const groups = [
    ['Email', /[\w.+-]+@[\w-]+\.[\w.-]+/g],
    ['URL', /https?:\/\/[^\s"'<>]+/g],
    ['Số điện thoại', /(?:\+?84|0)(?:[\s.-]?\d){9,10}/g],
    ['#Hashtag', /#[\p{L}\p{N}_]+/gu],
    ['@Mention', /(?<![\w.])@[\w.]+/g],
    ['Số', /-?\d+(?:[.,]\d+)?/g]
  ];
  return (
    <div className="jk-grid-2">
      <textarea className="jk-textarea" rows={16} value={t} onChange={(e) => setT(e.target.value)} />
      <div className="jk-panel">
        {groups.map(([name, re]) => {
          const found = [...new Set(t.match(re) || [])];
          return (
            <div key={name} className="jk-kv">
              <div className="jk-kv-head"><strong>{name} ({found.length})</strong>{found.length > 0 && <CopyBtn text={found.join('\n')} />}</div>
              <div className="jk-tags">{found.map((f) => <span key={f} className="jk-tag">{f}</span>)}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------- Color ---------------- */
const hexToRgb = (h) => { const m = h.replace('#', ''); const n = parseInt(m.length === 3 ? m.split('').map((c) => c + c).join('') : m, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbToHex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const rgbToHsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); let h = 0; let s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [Math.round(h), Math.round(s * 100), Math.round(l * 100)]; };
const hslToHex = (h, s, l) => { s /= 100; l /= 100; const k = (n) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l); const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)); return rgbToHex(f(0) * 255, f(8) * 255, f(4) * 255); };
const lum = (hex) => { const [r, g, b] = hexToRgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

function ColorStudio() {
  const [hex, setHex] = useState('#0ea5e9');
  const [fg, setFg] = useState('#0f172a');
  const valid = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex);
  const [r, g, b] = valid ? hexToRgb(hex) : [0, 0, 0];
  const [h, s, l] = rgbToHsl(r, g, b);
  const harmonies = {
    'Bổ sung': [h, (h + 180) % 360],
    'Tương đồng': [(h + 330) % 360, h, (h + 30) % 360],
    'Bộ ba': [h, (h + 120) % 360, (h + 240) % 360],
    'Tách bổ sung': [h, (h + 150) % 360, (h + 210) % 360]
  };
  const shades = [95, 85, 70, 55, 45, 35, 25, 15].map((L) => hslToHex(h, s, L));
  const ratio = valid ? contrast(hex, fg) : 1;
  const pickScreen = async () => { if (!window.EyeDropper) return; const r2 = await new window.EyeDropper().open(); setHex(r2.sRGBHex); };
  return (
    <div className="jk-grid-2">
      <div className="jk-panel">
        <div className="jk-row">
          <input type="color" className="jk-color" value={valid ? (hex.length === 4 ? rgbToHex(r, g, b) : hex) : '#000000'} onChange={(e) => setHex(e.target.value)} aria-label="Chọn màu" />
          <input className="jk-input mono-text" value={hex} onChange={(e) => setHex(e.target.value)} />
          {window.EyeDropper && <button type="button" className="btn-secondary btn-sm" onClick={pickScreen}>Hút màu màn hình</button>}
        </div>
        <div className="jk-kv-list">
          <div><span>HEX</span><strong className="mono-text">{hex}</strong><CopyBtn text={hex} /></div>
          <div><span>RGB</span><strong className="mono-text">rgb({r}, {g}, {b})</strong><CopyBtn text={`rgb(${r}, ${g}, ${b})`} /></div>
          <div><span>HSL</span><strong className="mono-text">hsl({h}, {s}%, {l}%)</strong><CopyBtn text={`hsl(${h}, ${s}%, ${l}%)`} /></div>
        </div>
        <div className="jk-panel-head"><h4>Dải sắc độ</h4></div>
        <div className="jk-swatches">{shades.map((c) => <button key={c} type="button" title={c} style={{ background: c }} onClick={() => setHex(c)} />)}</div>
        {Object.entries(harmonies).map(([name, hues]) => (
          <div key={name}><div className="jk-muted small">{name}</div><div className="jk-swatches">{hues.map((hu) => { const c = hslToHex(hu, s, l); return <button key={name + hu} type="button" title={c} style={{ background: c }} onClick={() => setHex(c)} />; })}</div></div>
        ))}
      </div>
      <div className="jk-panel">
        <div className="jk-panel-head"><h4>Kiểm tra tương phản WCAG</h4></div>
        <div className="jk-row"><label className="jk-inline">Màu chữ <input type="color" className="jk-color sm" value={fg} onChange={(e) => setFg(e.target.value)} /></label><span className="mono-text">{fg}</span></div>
        <div className="jk-contrast-demo" style={{ background: hex, color: fg }}><strong>Aa Tiêu đề lớn</strong><p>Văn bản thường minh hoạ khả năng đọc trên nền đã chọn.</p></div>
        <div className="jk-stat-row two">
          <div className="jk-stat"><span>Tỉ lệ</span><strong>{ratio.toFixed(2)}:1</strong></div>
          <div className="jk-stat"><span>AA thường</span><strong className={ratio >= 4.5 ? 'ok' : 'bad'}>{ratio >= 4.5 ? 'Đạt' : 'Không'}</strong></div>
          <div className="jk-stat"><span>AA chữ lớn</span><strong className={ratio >= 3 ? 'ok' : 'bad'}>{ratio >= 3 ? 'Đạt' : 'Không'}</strong></div>
          <div className="jk-stat"><span>AAA</span><strong className={ratio >= 7 ? 'ok' : 'bad'}>{ratio >= 7 ? 'Đạt' : 'Không'}</strong></div>
        </div>
      </div>
    </div>
  );
}

function GradientStudio() {
  const [type, setType] = useState('linear');
  const [angle, setAngle] = useState(135);
  const [stops, setStops] = useState([{ c: '#0ea5e9', p: 0 }, { c: '#22c55e', p: 100 }]);
  const css = `${type}-gradient(${type === 'linear' ? `${angle}deg` : 'circle'}, ${stops.map((s) => `${s.c} ${s.p}%`).join(', ')})`;
  return (
    <div className="jk-grid-2">
      <div className="jk-panel">
        <div className="jk-row"><button type="button" className={`jk-chip ${type === 'linear' ? 'active' : ''}`} onClick={() => setType('linear')}>Linear</button><button type="button" className={`jk-chip ${type === 'radial' ? 'active' : ''}`} onClick={() => setType('radial')}>Radial</button></div>
        {type === 'linear' && <label className="jk-range">Góc {angle}°<input type="range" min={0} max={360} value={angle} onChange={(e) => setAngle(+e.target.value)} /></label>}
        {stops.map((s, i) => (
          <div key={i} className="jk-row">
            <input type="color" className="jk-color sm" value={s.c} onChange={(e) => setStops(stops.map((x, j) => (j === i ? { ...x, c: e.target.value } : x)))} />
            <input type="range" min={0} max={100} value={s.p} onChange={(e) => setStops(stops.map((x, j) => (j === i ? { ...x, p: +e.target.value } : x)))} style={{ flex: 1 }} />
            <span className="mono-text">{s.p}%</span>
            {stops.length > 2 && <button type="button" className="btn-icon-subtle" onClick={() => setStops(stops.filter((_, j) => j !== i))}>×</button>}
          </div>
        ))}
        <button type="button" className="btn-secondary btn-sm" onClick={() => setStops([...stops, { c: '#f59e0b', p: 50 }].sort((a, b) => a.p - b.p))}>+ Thêm điểm màu</button>
      </div>
      <div className="jk-panel">
        <div className="jk-preview-box" style={{ background: css }} />
        <pre className="jk-output">background: {css};</pre>
        <CopyBtn text={`background: ${css};`} label="Copy CSS" />
      </div>
    </div>
  );
}

function ShadowStudio() {
  const [v, setV] = useState({ x: 0, y: 12, blur: 28, spread: -6, alpha: 18, color: '#0f172a', radius: 16, inset: false });
  const [r, g, b] = hexToRgb(v.color);
  const shadow = `${v.inset ? 'inset ' : ''}${v.x}px ${v.y}px ${v.blur}px ${v.spread}px rgba(${r}, ${g}, ${b}, ${(v.alpha / 100).toFixed(2)})`;
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'color' ? e.target.value : +e.target.value });
  const ranges = [['x', 'Lệch X', -60, 60], ['y', 'Lệch Y', -60, 60], ['blur', 'Độ mờ', 0, 120], ['spread', 'Lan', -40, 40], ['alpha', 'Độ đậm %', 0, 100], ['radius', 'Bo góc', 0, 80]];
  return (
    <div className="jk-grid-2">
      <div className="jk-panel">
        {ranges.map(([k, label, mn, mx]) => <label key={k} className="jk-range">{label}: {v[k]}<input type="range" min={mn} max={mx} value={v[k]} onChange={set(k)} /></label>)}
        <div className="jk-row"><label className="jk-inline">Màu bóng <input type="color" className="jk-color sm" value={v.color} onChange={set('color')} /></label><label className="jk-inline"><input type="checkbox" checked={v.inset} onChange={set('inset')} /> Inset</label></div>
      </div>
      <div className="jk-panel">
        <div className="jk-shadow-stage"><div style={{ boxShadow: shadow, borderRadius: v.radius }} /></div>
        <pre className="jk-output">{`box-shadow: ${shadow};\nborder-radius: ${v.radius}px;`}</pre>
        <CopyBtn text={`box-shadow: ${shadow};\nborder-radius: ${v.radius}px;`} label="Copy CSS" />
      </div>
    </div>
  );
}

const TEXT_TABS = [
  { id: 'markdown', label: 'Markdown Editor', C: MarkdownEditor },
  { id: 'analyzer', label: 'Đếm từ & Thời gian đọc', C: TextAnalyzer },
  { id: 'cleaner', label: 'Làm sạch & Đổi kiểu chữ', C: TextCleaner },
  { id: 'extractor', label: 'Trích xuất Email/URL', C: Extractor }
];
const DESIGN_TABS = [
  { id: 'color', label: 'Màu & Tương phản', C: ColorStudio },
  { id: 'gradient', label: 'CSS Gradient', C: GradientStudio },
  { id: 'shadow', label: 'Box Shadow', C: ShadowStudio }
];

export function TextJellyStudio({ tool, initialFile }) {
  const [tab, setTab] = useState(TEXT_TABS.find((t) => t.id === tool?.mode) ? tool.mode : 'markdown');
  const A = TEXT_TABS.find((t) => t.id === tab).C;
  return <div className="jk-studio"><JkTabs tabs={TEXT_TABS} value={tab} onChange={setTab} /><A initialFile={initialFile} /></div>;
}

export function DesignJellyStudio({ tool }) {
  const [tab, setTab] = useState(DESIGN_TABS.find((t) => t.id === tool?.mode) ? tool.mode : 'color');
  const A = DESIGN_TABS.find((t) => t.id === tab).C;
  return <div className="jk-studio"><JkTabs tabs={DESIGN_TABS} value={tab} onChange={setTab} /><A /></div>;
}
