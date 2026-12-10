import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Download, Plus, Trash2, Upload } from 'lucide-react';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { CopyBtn, JkTabs } from './DevJellyStudio';

/* Utility Studio — Password Generator (entropy), File Inspector (magic bytes + hex),
   Unit Converter, Invoice / Receipt PDF generator. */

/* ---------------- Password ---------------- */
const SETS = { lower: 'abcdefghijkmnopqrstuvwxyz', upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ', digits: '23456789', symbols: '!@#$%^&*()-_=+[]{};:,.?' };
const WORDS = 'mây gió núi sông biển trăng sao lửa đá rừng hoa lá mưa nắng chim cá cây đèn sách bút trà cà phê phố làng cầu thuyền'.split(' ');
const rnd = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
function PasswordGen() {
  const [len, setLen] = useState(20);
  const [opt, setOpt] = useState({ lower: true, upper: true, digits: true, symbols: true });
  const [mode, setMode] = useState('random');
  const [words, setWords] = useState(4);
  const [seed, setSeed] = useState(0);
  const { pw, bits } = useMemo(() => {
    if (mode === 'phrase') {
      const list = Array.from({ length: words }, () => WORDS[rnd(WORDS.length)].normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/\s/g, ''));
      return { pw: list.map((w, i) => (i === 0 ? w[0].toUpperCase() + w.slice(1) : w)).join('-') + rnd(100), bits: words * Math.log2(WORDS.length) + Math.log2(100) };
    }
    const pool = Object.entries(opt).filter(([, v]) => v).map(([k]) => SETS[k]).join('') || SETS.lower;
    return { pw: Array.from({ length: len }, () => pool[rnd(pool.length)]).join(''), bits: len * Math.log2(pool.length) };
  }, [len, opt, mode, words, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  const level = bits < 40 ? ['Yếu', 'bad', 25] : bits < 64 ? ['Trung bình', 'warn', 50] : bits < 90 ? ['Mạnh', 'ok', 75] : ['Rất mạnh', 'ok', 100];
  const crack = (() => { const secs = 2 ** bits / 1e10 / 2; if (secs < 60) return 'tức thì'; const y = secs / 31557600; if (y < 1) return `${Math.round(secs / 86400)} ngày`; if (y > 1e9) return 'hơn tỉ năm'; return `${Math.round(y).toLocaleString('vi-VN')} năm`; })();
  return (
    <div className="jk-grid-2">
      <div className="jk-panel">
        <div className="jk-row"><button type="button" className={`jk-chip ${mode === 'random' ? 'active' : ''}`} onClick={() => setMode('random')}>Ngẫu nhiên</button><button type="button" className={`jk-chip ${mode === 'phrase' ? 'active' : ''}`} onClick={() => setMode('phrase')}>Cụm từ dễ nhớ</button></div>
        {mode === 'random' ? (
          <>
            <label className="jk-range">Độ dài: {len}<input type="range" min={6} max={64} value={len} onChange={(e) => setLen(+e.target.value)} /></label>
            {[['lower', 'Chữ thường a-z'], ['upper', 'Chữ HOA A-Z'], ['digits', 'Số 0-9'], ['symbols', 'Ký tự đặc biệt']].map(([k, l]) => (
              <label key={k} className="jk-check"><input type="checkbox" checked={opt[k]} onChange={(e) => setOpt({ ...opt, [k]: e.target.checked })} /> {l}</label>
            ))}
          </>
        ) : <label className="jk-range">Số từ: {words}<input type="range" min={3} max={8} value={words} onChange={(e) => setWords(+e.target.value)} /></label>}
        <p className="jk-muted small">Dùng crypto.getRandomValues — an toàn mật mã, không gửi đi đâu.</p>
      </div>
      <div className="jk-panel">
        <div className="jk-password">{pw}</div>
        <div className="jk-strength"><i className={level[1]} style={{ width: `${level[2]}%` }} /></div>
        <div className="jk-stat-row two">
          <div className="jk-stat"><span>Độ mạnh</span><strong className={level[1]}>{level[0]}</strong></div>
          <div className="jk-stat"><span>Entropy</span><strong>{bits.toFixed(0)} bit</strong></div>
          <div className="jk-stat"><span>Thời gian bẻ khoá*</span><strong>{crack}</strong></div>
        </div>
        <div className="jk-row"><button type="button" className="btn-primary btn-sm" onClick={() => setSeed(seed + 1)}><RefreshCw size={13} /> Tạo mới</button><CopyBtn text={pw} /></div>
        <p className="jk-muted small">*Ước tính 10 tỉ lần thử/giây.</p>
      </div>
    </div>
  );
}

/* ---------------- File Inspector ---------------- */
const SIGS = [
  ['89504E47', 'PNG image', 'image/png'], ['FFD8FF', 'JPEG image', 'image/jpeg'], ['47494638', 'GIF image', 'image/gif'],
  ['52494646????????57454250', 'WebP image', 'image/webp'], ['25504446', 'PDF document', 'application/pdf'],
  ['504B0304', 'ZIP / DOCX / XLSX / APK', 'application/zip'], ['1F8B', 'GZIP archive', 'application/gzip'],
  ['377ABCAF271C', '7-Zip archive', 'application/x-7z-compressed'], ['526172211A07', 'RAR archive', 'application/vnd.rar'],
  ['494433', 'MP3 audio (ID3)', 'audio/mpeg'], ['FFFB', 'MP3 audio', 'audio/mpeg'], ['4F676753', 'OGG media', 'audio/ogg'],
  ['664C6143', 'FLAC audio', 'audio/flac'], ['52494646????????57415645', 'WAV audio', 'audio/wav'],
  ['????????66747970', 'MP4 / MOV / M4A', 'video/mp4'], ['1A45DFA3', 'WebM / MKV video', 'video/webm'],
  ['7F454C46', 'ELF executable', 'application/x-elf'], ['4D5A', 'Windows EXE/DLL', 'application/x-msdownload'],
  ['D0CF11E0A1B11AE1', 'MS Office cũ (DOC/XLS/PPT)', 'application/msword'], ['3C3F786D6C', 'XML document', 'application/xml'],
  ['3C737667', 'SVG image', 'image/svg+xml'], ['000001000', 'ICO icon', 'image/x-icon'], ['424D', 'BMP image', 'image/bmp'],
  ['53514C69746520666F726D6174', 'SQLite database', 'application/x-sqlite3'], ['7B', 'JSON / văn bản', 'application/json']
];
export function detectMagic(bytes) {
  const hex = Array.from(bytes.slice(0, 16)).map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join('');
  for (const [sig, name, mime] of SIGS) {
    let ok = true;
    for (let i = 0; i < sig.length; i++) if (sig[i] !== '?' && sig[i] !== hex[i]) { ok = false; break; }
    if (ok) return { name, mime };
  }
  return null;
}
function FileInspector({ initialFile }) {
  const [info, setInfo] = useState(null);
  const inspect = async (f) => {
    const head = new Uint8Array(await f.slice(0, 512).arrayBuffer());
    const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))).map((b) => b.toString(16).padStart(2, '0')).join('');
    let ent = 0; const cnt = new Array(256).fill(0); head.forEach((b) => cnt[b]++); cnt.forEach((c) => { if (c) { const p = c / head.length; ent -= p * Math.log2(p); } });
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    setInfo({ f, head, magic: detectMagic(head), sha, ent, ext });
  };
  useEffect(() => { if (initialFile) inspect(initialFile); }, [initialFile]);
  const rows = [];
  if (info) for (let i = 0; i < info.head.length; i += 16) rows.push([i, info.head.slice(i, i + 16)]);
  const mismatch = info?.magic && info.ext && !info.magic.name.toLowerCase().includes(info.ext) && !(info.magic.mime || '').includes(info.ext);
  return (
    <>
      <label className="jk-drop small" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.dataTransfer.files[0] && inspect(e.dataTransfer.files[0]); }}>
        <input type="file" hidden onChange={(e) => e.target.files[0] && inspect(e.target.files[0])} />
        <Upload size={18} /> <strong>Thả bất kỳ file nào để xem chữ ký nhị phân (magic bytes), hex & checksum</strong>
      </label>
      {info && (
        <div className="jk-grid-2">
          <div className="jk-panel">
            <div className="jk-kv-list">
              <div><span>Tên</span><strong>{info.f.name}</strong></div>
              <div><span>Kích thước</span><strong>{info.f.size.toLocaleString('vi-VN')} bytes</strong></div>
              <div><span>MIME (trình duyệt)</span><strong className="mono-text">{info.f.type || 'không rõ'}</strong></div>
              <div><span>Loại thật (magic)</span><strong>{info.magic ? info.magic.name : 'Không nhận diện'}</strong></div>
              <div><span>Sửa đổi</span><strong>{new Date(info.f.lastModified).toLocaleString('vi-VN')}</strong></div>
              <div><span>Entropy 512B đầu</span><strong>{info.ent.toFixed(2)} / 8 {info.ent > 7.5 ? '(nén/mã hoá)' : ''}</strong></div>
            </div>
            {mismatch && <p className="jk-error">Cảnh báo: đuôi “.{info.ext}” có thể không khớp với nội dung thật ({info.magic.name}).</p>}
            <div className="jk-kv"><div className="jk-kv-head"><strong>SHA-256</strong><CopyBtn text={info.sha} /></div><code className="jk-code-break">{info.sha}</code></div>
          </div>
          <div className="jk-panel">
            <div className="jk-panel-head"><h4>Hex dump (512 byte đầu)</h4></div>
            <pre className="jk-hex">{rows.map(([off, r]) => `${off.toString(16).padStart(8, '0')}  ${Array.from(r).map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(47)}  ${Array.from(r).map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('')}`).join('\n')}</pre>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------------- Unit Converter ---------------- */
const UNITS = {
  'Độ dài': { m: 1, km: 1000, cm: 0.01, mm: 0.001, mile: 1609.344, yard: 0.9144, foot: 0.3048, inch: 0.0254, 'hải lý': 1852 },
  'Khối lượng': { kg: 1, g: 0.001, mg: 1e-6, tấn: 1000, lb: 0.45359237, oz: 0.0283495, lạng: 0.1 },
  'Diện tích': { 'm²': 1, 'km²': 1e6, 'cm²': 1e-4, ha: 1e4, 'sào (BB)': 360, 'sào (NB)': 1000, acre: 4046.856, 'ft²': 0.092903 },
  'Thể tích': { L: 1, mL: 0.001, 'm³': 1000, gallon: 3.78541, cup: 0.24, 'fl oz': 0.0295735 },
  'Tốc độ': { 'km/h': 1, 'm/s': 3.6, mph: 1.609344, knot: 1.852 },
  'Dữ liệu': { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4, bit: 0.125 },
  'Thời gian': { giây: 1, phút: 60, giờ: 3600, ngày: 86400, tuần: 604800, năm: 31557600 },
  'Nhiệt độ': { '°C': 'c', '°F': 'f', K: 'k' }
};
const toC = (v, u) => (u === 'c' ? v : u === 'f' ? ((v - 32) * 5) / 9 : v - 273.15);
const fromC = (v, u) => (u === 'c' ? v : u === 'f' ? (v * 9) / 5 + 32 : v + 273.15);
function UnitConverter() {
  const [cat, setCat] = useState('Độ dài');
  const [val, setVal] = useState(1);
  const units = UNITS[cat];
  const [from, setFrom] = useState(Object.keys(units)[0]);
  const f = units[from] !== undefined ? from : Object.keys(units)[0];
  const conv = (to) => (cat === 'Nhiệt độ' ? fromC(toC(val, units[f]), units[to]) : (val * units[f]) / units[to]);
  const show = (n) => (Math.abs(n) >= 1e9 || (Math.abs(n) < 1e-4 && n !== 0) ? n.toExponential(4) : (+n.toFixed(6)).toLocaleString('vi-VN'));
  return (
    <div className="jk-panel">
      <div className="jk-row wrap">{Object.keys(UNITS).map((c) => <button key={c} type="button" className={`jk-chip ${cat === c ? 'active' : ''}`} onClick={() => { setCat(c); setFrom(Object.keys(UNITS[c])[0]); }}>{c}</button>)}</div>
      <div className="jk-row">
        <input className="jk-input" type="number" value={val} onChange={(e) => setVal(+e.target.value)} style={{ maxWidth: 220 }} />
        <select className="jk-input" value={f} onChange={(e) => setFrom(e.target.value)} style={{ maxWidth: 160 }}>{Object.keys(units).map((u) => <option key={u}>{u}</option>)}</select>
      </div>
      <div className="jk-unit-grid">{Object.keys(units).filter((u) => u !== f).map((u) => <div key={u} className="jk-stat"><span>{u}</span><strong className="mono-text">{show(conv(u))}</strong></div>)}</div>
    </div>
  );
}

/* ---------------- Invoice ---------------- */
const strip = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^\x20-\x7E]/g, '');
function InvoiceGen({ onNotify }) {
  const [inv, setInv] = useState(() => JSON.parse(localStorage.getItem('jk-invoice') || 'null') || {
    no: 'HD-0001', date: new Date().toISOString().slice(0, 10), from: 'Dai hoc Dai Nam - DNUTools\nHa Noi, Viet Nam', to: 'Khach hang ABC\nTP.HCM', currency: 'VND', tax: 10, discount: 0, note: 'Cam on quy khach!',
    items: [{ d: 'Thiet ke website', q: 1, p: 15000000 }, { d: 'Hosting 12 thang', q: 1, p: 2400000 }]
  });
  useEffect(() => { localStorage.setItem('jk-invoice', JSON.stringify(inv)); }, [inv]);
  const sub = inv.items.reduce((a, i) => a + i.q * i.p, 0);
  const disc = (sub * inv.discount) / 100;
  const tax = ((sub - disc) * inv.tax) / 100;
  const total = sub - disc + tax;
  const money = (n) => `${Math.round(n).toLocaleString('en-US')} ${inv.currency}`;
  const setItem = (i, k, v) => setInv({ ...inv, items: inv.items.map((it, j) => (j === i ? { ...it, [k]: v } : it)) });

  const exportPdf = async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const ink = rgb(0.06, 0.09, 0.16); const muted = rgb(0.4, 0.45, 0.53); const accent = rgb(0.05, 0.53, 0.78);
    const t = (s, x, y, o = {}) => page.drawText(strip(s), { x, y, size: o.size || 10, font: o.bold ? bold : font, color: o.color || ink });
    page.drawRectangle({ x: 0, y: 792, width: 595, height: 50, color: accent });
    t('HOA DON / INVOICE', 40, 810, { size: 18, bold: true, color: rgb(1, 1, 1) });
    t(`So: ${inv.no}`, 400, 818, { color: rgb(1, 1, 1), bold: true }); t(`Ngay: ${inv.date}`, 400, 803, { color: rgb(1, 1, 1) });
    t('Tu', 40, 760, { bold: true, color: muted }); inv.from.split('\n').forEach((l, i) => t(l, 40, 744 - i * 14));
    t('Gui den', 320, 760, { bold: true, color: muted }); inv.to.split('\n').forEach((l, i) => t(l, 320, 744 - i * 14));
    let y = 670;
    page.drawRectangle({ x: 40, y: y - 6, width: 515, height: 22, color: rgb(0.94, 0.96, 0.98) });
    t('Mo ta', 48, y, { bold: true }); t('SL', 330, y, { bold: true }); t('Don gia', 380, y, { bold: true }); t('Thanh tien', 470, y, { bold: true });
    inv.items.forEach((it) => { y -= 24; t(it.d, 48, y); t(String(it.q), 330, y); t(Math.round(it.p).toLocaleString('en-US'), 380, y); t(Math.round(it.q * it.p).toLocaleString('en-US'), 470, y); page.drawLine({ start: { x: 40, y: y - 8 }, end: { x: 555, y: y - 8 }, thickness: 0.5, color: rgb(0.88, 0.9, 0.93) }); });
    y -= 36;
    [['Tam tinh', sub], [`Giam gia (${inv.discount}%)`, -disc], [`Thue (${inv.tax}%)`, tax]].forEach(([k, v]) => { t(k, 380, y, { color: muted }); t(money(v), 470, y); y -= 18; });
    page.drawRectangle({ x: 370, y: y - 8, width: 185, height: 26, color: accent });
    t('TONG CONG', 380, y, { bold: true, color: rgb(1, 1, 1) }); t(money(total), 470, y, { bold: true, color: rgb(1, 1, 1) });
    t(inv.note, 40, 80, { color: muted });
    const bytes = await doc.save();
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); a.download = `${inv.no}.pdf`; a.click();
    onNotify?.('Đã xuất hoá đơn PDF');
  };

  return (
    <div className="jk-grid-2">
      <div className="jk-panel">
        <div className="jk-row"><div className="jk-field" style={{ flex: 1 }}><label>Số hoá đơn</label><input className="jk-input" value={inv.no} onChange={(e) => setInv({ ...inv, no: e.target.value })} /></div><div className="jk-field" style={{ flex: 1 }}><label>Ngày</label><input className="jk-input" type="date" value={inv.date} onChange={(e) => setInv({ ...inv, date: e.target.value })} /></div></div>
        <div className="jk-row"><div className="jk-field" style={{ flex: 1 }}><label>Bên bán</label><textarea className="jk-textarea" rows={3} value={inv.from} onChange={(e) => setInv({ ...inv, from: e.target.value })} /></div><div className="jk-field" style={{ flex: 1 }}><label>Khách hàng</label><textarea className="jk-textarea" rows={3} value={inv.to} onChange={(e) => setInv({ ...inv, to: e.target.value })} /></div></div>
        <table className="jk-table compact">
          <thead><tr><th>Mô tả</th><th style={{ width: 60 }}>SL</th><th style={{ width: 120 }}>Đơn giá</th><th /></tr></thead>
          <tbody>{inv.items.map((it, i) => (
            <tr key={i}>
              <td><input className="jk-input sm" value={it.d} onChange={(e) => setItem(i, 'd', e.target.value)} /></td>
              <td><input className="jk-input sm" type="number" value={it.q} onChange={(e) => setItem(i, 'q', +e.target.value)} /></td>
              <td><input className="jk-input sm" type="number" value={it.p} onChange={(e) => setItem(i, 'p', +e.target.value)} /></td>
              <td><button type="button" className="btn-icon-subtle" onClick={() => setInv({ ...inv, items: inv.items.filter((_, j) => j !== i) })} aria-label="Xoá"><Trash2 size={14} /></button></td>
            </tr>
          ))}</tbody>
        </table>
        <button type="button" className="btn-secondary btn-sm" onClick={() => setInv({ ...inv, items: [...inv.items, { d: 'Hang muc moi', q: 1, p: 0 }] })}><Plus size={13} /> Thêm dòng</button>
        <div className="jk-row">
          <label className="jk-inline">Thuế % <input className="jk-input sm" type="number" value={inv.tax} onChange={(e) => setInv({ ...inv, tax: +e.target.value })} /></label>
          <label className="jk-inline">Giảm % <input className="jk-input sm" type="number" value={inv.discount} onChange={(e) => setInv({ ...inv, discount: +e.target.value })} /></label>
          <label className="jk-inline">Tiền tệ <input className="jk-input sm" value={inv.currency} onChange={(e) => setInv({ ...inv, currency: e.target.value })} /></label>
        </div>
        <div className="jk-field"><label>Ghi chú</label><input className="jk-input" value={inv.note} onChange={(e) => setInv({ ...inv, note: e.target.value })} /></div>
      </div>
      <div className="jk-panel jk-invoice-preview">
        <div className="inv-head"><strong>HOÁ ĐƠN</strong><span>{inv.no} · {inv.date}</span></div>
        <div className="inv-parties"><div><small>Từ</small><pre>{inv.from}</pre></div><div><small>Gửi đến</small><pre>{inv.to}</pre></div></div>
        <table className="jk-table compact"><tbody>{inv.items.map((it, i) => <tr key={i}><td>{it.d}</td><td>{it.q}</td><td className="mono-text">{money(it.q * it.p)}</td></tr>)}</tbody></table>
        <div className="inv-total">
          <div><span>Tạm tính</span><b>{money(sub)}</b></div>
          {inv.discount > 0 && <div><span>Giảm giá</span><b>−{money(disc)}</b></div>}
          <div><span>Thuế {inv.tax}%</span><b>{money(tax)}</b></div>
          <div className="grand"><span>Tổng cộng</span><b>{money(total)}</b></div>
        </div>
        <button type="button" className="btn-primary" onClick={exportPdf}><Download size={15} /> Xuất PDF</button>
        <p className="jk-muted small">PDF dùng font chuẩn nên dấu tiếng Việt sẽ được chuyển thành không dấu.</p>
      </div>
    </div>
  );
}

const TABS = [
  { id: 'password', label: 'Tạo mật khẩu', C: PasswordGen },
  { id: 'inspector', label: 'Soi file (Magic bytes)', C: FileInspector },
  { id: 'units', label: 'Đổi đơn vị', C: UnitConverter },
  { id: 'invoice', label: 'Hoá đơn PDF', C: InvoiceGen }
];

export function UtilityJellyStudio({ tool, onNotify, initialFile }) {
  const [tab, setTab] = useState(TABS.find((t) => t.id === tool?.mode) ? tool.mode : 'password');
  const A = TABS.find((t) => t.id === tab).C;
  return <div className="jk-studio"><JkTabs tabs={TABS} value={tab} onChange={setTab} /><A onNotify={onNotify} initialFile={initialFile} /></div>;
}
