import { useEffect, useMemo, useState } from 'react';
import { Copy, Check, RefreshCw } from 'lucide-react';

/* Developer Studio — Regex Tester, Diff Checker, JWT Decoder, Encoder/Decoder,
   Hash Generator (Web Crypto), UUID / NanoID, Unix Timestamp. 100% client-side. */

export function CopyBtn({ text, label = 'Copy' }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary btn-sm"
      onClick={() => { navigator.clipboard.writeText(text ?? ''); setOk(true); setTimeout(() => setOk(false), 1500); }}
    >
      {ok ? <Check size={13} /> : <Copy size={13} />}<span>{ok ? 'Đã chép' : label}</span>
    </button>
  );
}

export function JkTabs({ tabs, value, onChange }) {
  return (
    <div className="jk-tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} className={`jk-tab ${value === t.id ? 'active' : ''}`} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/* ---------------- Regex ---------------- */
function RegexTester() {
  const [pattern, setPattern] = useState('(\\w+)@(\\w+)\\.com');
  const [flags, setFlags] = useState('g');
  const [text, setText] = useState('Liên hệ: an@dnu.com, binh@gmail.com hoặc support@tools.com');
  const result = useMemo(() => {
    try {
      const f = flags.includes('g') ? flags : flags + 'g';
      const re = new RegExp(pattern, f);
      const matches = [...text.matchAll(re)];
      let html = '';
      let last = 0;
      matches.forEach((m) => {
        html += escapeHtml(text.slice(last, m.index)) + `<mark>${escapeHtml(m[0])}</mark>`;
        last = m.index + m[0].length;
        if (m[0].length === 0) last = m.index + 1;
      });
      html += escapeHtml(text.slice(last));
      return { matches, html, error: null };
    } catch (e) {
      return { matches: [], html: escapeHtml(text), error: e.message };
    }
  }, [pattern, flags, text]);
  return (
    <div className="jk-grid-2">
      <div className="jk-panel">
        <div className="jk-row">
          <div className="jk-field" style={{ flex: 1 }}>
            <label>Biểu thức (pattern)</label>
            <input className="jk-input mono-text" value={pattern} onChange={(e) => setPattern(e.target.value)} />
          </div>
          <div className="jk-field" style={{ width: 90 }}>
            <label>Flags</label>
            <input className="jk-input mono-text" value={flags} onChange={(e) => setFlags(e.target.value.replace(/[^gimsuy]/g, ''))} />
          </div>
        </div>
        <div className="jk-field">
          <label>Văn bản kiểm tra</label>
          <textarea className="jk-textarea" rows={8} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        {result.error && <p className="jk-error">{result.error}</p>}
      </div>
      <div className="jk-panel">
        <div className="jk-panel-head"><h4>Kết quả · {result.matches.length} khớp</h4></div>
        <div className="jk-highlight" dangerouslySetInnerHTML={{ __html: result.html }} />
        <table className="jk-table">
          <thead><tr><th>#</th><th>Khớp</th><th>Vị trí</th><th>Nhóm</th></tr></thead>
          <tbody>
            {result.matches.slice(0, 100).map((m, i) => (
              <tr key={i}><td>{i + 1}</td><td className="mono-text">{m[0]}</td><td>{m.index}</td><td className="mono-text">{m.slice(1).map((g, j) => `$${j + 1}=${g ?? ''}`).join('  ')}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- Diff (LCS by line) ---------------- */
function diffLines(a, b) {
  const A = a.split('\n');
  const B = b.split('\n');
  const n = A.length;
  const m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { out.push({ t: '=', s: A[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { out.push({ t: '-', s: A[i++] }); }
    else out.push({ t: '+', s: B[j++] });
  }
  while (i < n) out.push({ t: '-', s: A[i++] });
  while (j < m) out.push({ t: '+', s: B[j++] });
  return out;
}
function DiffChecker() {
  const [a, setA] = useState('Xin chào\nDNU Tools\nphiên bản 1\nVite');
  const [b, setB] = useState('Xin chào\nDNU Tools\nphiên bản 2\nReact + Webpack');
  const d = useMemo(() => (a.length + b.length < 400000 ? diffLines(a, b) : []), [a, b]);
  const add = d.filter((x) => x.t === '+').length;
  const del = d.filter((x) => x.t === '-').length;
  return (
    <>
      <div className="jk-grid-2">
        <div className="jk-field"><label>Bản gốc</label><textarea className="jk-textarea" rows={9} value={a} onChange={(e) => setA(e.target.value)} /></div>
        <div className="jk-field"><label>Bản mới</label><textarea className="jk-textarea" rows={9} value={b} onChange={(e) => setB(e.target.value)} /></div>
      </div>
      <div className="jk-panel">
        <div className="jk-panel-head"><h4>Khác biệt</h4><span className="jk-badge add">+{add}</span><span className="jk-badge del">−{del}</span></div>
        <pre className="jk-diff">{d.map((x, i) => <div key={i} className={`dl ${x.t === '+' ? 'add' : x.t === '-' ? 'del' : ''}`}><span>{x.t === '=' ? ' ' : x.t}</span>{x.s || ' '}</div>)}</pre>
      </div>
    </>
  );
}

/* ---------------- JWT ---------------- */
const b64urlDecode = (s) => {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=');
  return decodeURIComponent(Array.from(atob(pad)).map((c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''));
};
function JwtDecoder() {
  const [token, setToken] = useState('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0IiwibmFtZSI6IkROVSBUb29scyIsImlhdCI6MTc2NTI4MDAwMCwiZXhwIjoxOTAwMDAwMDAwfQ.signature');
  const parsed = useMemo(() => {
    try {
      const [h, p, s] = token.trim().split('.');
      const header = JSON.parse(b64urlDecode(h));
      const payload = JSON.parse(b64urlDecode(p));
      return { header, payload, sig: s, error: null };
    } catch {
      return { error: 'Token không hợp lệ (cần dạng header.payload.signature)' };
    }
  }, [token]);
  const exp = parsed.payload?.exp;
  return (
    <div className="jk-grid-2">
      <div className="jk-field"><label>JWT</label><textarea className="jk-textarea" rows={10} value={token} onChange={(e) => setToken(e.target.value)} /></div>
      <div className="jk-panel">
        {parsed.error ? <p className="jk-error">{parsed.error}</p> : (
          <>
            <div className="jk-panel-head"><h4>Header</h4></div>
            <pre className="jk-output">{JSON.stringify(parsed.header, null, 2)}</pre>
            <div className="jk-panel-head"><h4>Payload</h4>{exp && <span className={`jk-badge ${exp * 1000 < Date.now() ? 'del' : 'add'}`}>{exp * 1000 < Date.now() ? 'Đã hết hạn' : 'Còn hạn'} · {new Date(exp * 1000).toLocaleString('vi-VN')}</span>}</div>
            <pre className="jk-output">{JSON.stringify(parsed.payload, null, 2)}</pre>
            <p className="jk-muted">Chữ ký không được xác minh (cần secret). Token không rời khỏi trình duyệt.</p>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------- Encoder ---------------- */
const utf8ToB64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64ToUtf8 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.trim()), (c) => c.charCodeAt(0)));
const ENCODERS = {
  base64: { label: 'Base64', enc: utf8ToB64, dec: b64ToUtf8 },
  url: { label: 'URL', enc: encodeURIComponent, dec: decodeURIComponent },
  html: { label: 'HTML Entities', enc: (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), dec: (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; } },
  hex: { label: 'Hex', enc: (s) => Array.from(new TextEncoder().encode(s)).map((b) => b.toString(16).padStart(2, '0')).join(' '), dec: (s) => new TextDecoder().decode(new Uint8Array((s.replace(/[^0-9a-f]/gi, '').match(/../g) || []).map((h) => parseInt(h, 16)))) },
  binary: { label: 'Binary', enc: (s) => Array.from(new TextEncoder().encode(s)).map((b) => b.toString(2).padStart(8, '0')).join(' '), dec: (s) => new TextDecoder().decode(new Uint8Array((s.match(/[01]{8}/g) || []).map((b) => parseInt(b, 2)))) }
};
function EncoderDecoder() {
  const [kind, setKind] = useState('base64');
  const [mode, setMode] = useState('enc');
  const [input, setInput] = useState('Xin chào DNU Tools ✓');
  let out = '';
  let err = '';
  try { out = ENCODERS[kind][mode](input); } catch { err = 'Dữ liệu đầu vào không hợp lệ cho chế độ giải mã'; }
  return (
    <>
      <div className="jk-row wrap">
        {Object.entries(ENCODERS).map(([k, v]) => <button key={k} type="button" className={`jk-chip ${kind === k ? 'active' : ''}`} onClick={() => setKind(k)}>{v.label}</button>)}
        <span className="jk-sep" />
        <button type="button" className={`jk-chip ${mode === 'enc' ? 'active' : ''}`} onClick={() => setMode('enc')}>Mã hoá</button>
        <button type="button" className={`jk-chip ${mode === 'dec' ? 'active' : ''}`} onClick={() => setMode('dec')}>Giải mã</button>
      </div>
      <div className="jk-grid-2">
        <div className="jk-field"><label>Đầu vào</label><textarea className="jk-textarea" rows={10} value={input} onChange={(e) => setInput(e.target.value)} /></div>
        <div className="jk-field">
          <label>Kết quả <CopyBtn text={out} /> <button type="button" className="btn-secondary btn-sm" onClick={() => { setInput(out); setMode(mode === 'enc' ? 'dec' : 'enc'); }}>⇄ Đảo</button></label>
          {err ? <p className="jk-error">{err}</p> : <textarea className="jk-textarea" rows={10} readOnly value={out} />}
        </div>
      </div>
    </>
  );
}

/* ---------------- Hash ---------------- */
function HashGenerator() {
  const [text, setText] = useState('DNU Tools');
  const [hashes, setHashes] = useState({});
  const [fileName, setFileName] = useState('');
  const run = async (buf) => {
    const out = {};
    for (const alg of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) {
      const h = await crypto.subtle.digest(alg, buf);
      out[alg] = Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    setHashes(out);
  };
  useEffect(() => { if (!fileName) run(new TextEncoder().encode(text)); }, [text, fileName]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="jk-grid-2">
      <div className="jk-panel">
        <div className="jk-field"><label>Văn bản</label><textarea className="jk-textarea" rows={6} value={text} onChange={(e) => { setFileName(''); setText(e.target.value); }} /></div>
        <label className="jk-drop small">
          <input type="file" hidden onChange={async (e) => { const f = e.target.files[0]; if (!f) return; setFileName(f.name); run(await f.arrayBuffer()); }} />
          {fileName ? `Đang băm file: ${fileName}` : 'Hoặc chọn file để tính checksum'}
        </label>
      </div>
      <div className="jk-panel">
        {Object.entries(hashes).map(([k, v]) => (
          <div key={k} className="jk-kv">
            <div className="jk-kv-head"><strong>{k}</strong><CopyBtn text={v} /></div>
            <code className="jk-code-break">{v}</code>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- UUID / NanoID ---------------- */
const NANO = 'useandom-26T198340PX75pxJACKVERYMINDBUSHWOLF_GQZbfghjklqvwyzrict';
const nanoid = (n = 21) => Array.from(crypto.getRandomValues(new Uint8Array(n))).map((b) => NANO[b & 63]).join('');
function IdGenerator() {
  const [kind, setKind] = useState('uuid');
  const [count, setCount] = useState(5);
  const [len, setLen] = useState(21);
  const [seed, setSeed] = useState(0);
  const list = useMemo(() => Array.from({ length: Math.min(500, Math.max(1, count)) }, () => (kind === 'uuid' ? crypto.randomUUID() : nanoid(len))), [kind, count, len, seed]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="jk-panel">
      <div className="jk-row wrap">
        <button type="button" className={`jk-chip ${kind === 'uuid' ? 'active' : ''}`} onClick={() => setKind('uuid')}>UUID v4</button>
        <button type="button" className={`jk-chip ${kind === 'nano' ? 'active' : ''}`} onClick={() => setKind('nano')}>NanoID</button>
        <label className="jk-inline">Số lượng <input className="jk-input sm" type="number" min={1} max={500} value={count} onChange={(e) => setCount(+e.target.value)} /></label>
        {kind === 'nano' && <label className="jk-inline">Độ dài <input className="jk-input sm" type="number" min={4} max={64} value={len} onChange={(e) => setLen(+e.target.value)} /></label>}
        <button type="button" className="btn-primary btn-sm" onClick={() => setSeed(seed + 1)}><RefreshCw size={13} /> Tạo lại</button>
        <CopyBtn text={list.join('\n')} label="Copy tất cả" />
      </div>
      <pre className="jk-output tall">{list.join('\n')}</pre>
    </div>
  );
}

/* ---------------- Timestamp ---------------- */
function TimestampConverter() {
  const [ts, setTs] = useState(String(Math.floor(Date.now() / 1000)));
  const [iso, setIso] = useState(new Date().toISOString().slice(0, 16));
  const num = Number(ts);
  const d = Number.isFinite(num) ? new Date(ts.length > 11 ? num : num * 1000) : null;
  const valid = d && !isNaN(d);
  const rel = valid ? (() => { const s = Math.round((d - Date.now()) / 1000); const r = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' }); const a = Math.abs(s); if (a < 60) return r.format(s, 'second'); if (a < 3600) return r.format(Math.round(s / 60), 'minute'); if (a < 86400) return r.format(Math.round(s / 3600), 'hour'); return r.format(Math.round(s / 86400), 'day'); })() : '';
  const fromIso = new Date(iso);
  return (
    <div className="jk-grid-2">
      <div className="jk-panel">
        <div className="jk-panel-head"><h4>Unix → Ngày giờ</h4><button type="button" className="btn-secondary btn-sm" onClick={() => setTs(String(Math.floor(Date.now() / 1000)))}>Bây giờ</button></div>
        <input className="jk-input mono-text" value={ts} onChange={(e) => setTs(e.target.value.trim())} />
        {valid ? (
          <div className="jk-kv-list">
            <div><span>Giờ địa phương</span><strong>{d.toLocaleString('vi-VN')}</strong></div>
            <div><span>UTC</span><strong>{d.toUTCString()}</strong></div>
            <div><span>ISO 8601</span><strong className="mono-text">{d.toISOString()}</strong></div>
            <div><span>Tương đối</span><strong>{rel}</strong></div>
          </div>
        ) : <p className="jk-error">Timestamp không hợp lệ</p>}
      </div>
      <div className="jk-panel">
        <div className="jk-panel-head"><h4>Ngày giờ → Unix</h4></div>
        <input className="jk-input" type="datetime-local" value={iso} onChange={(e) => setIso(e.target.value)} />
        {!isNaN(fromIso) && (
          <div className="jk-kv-list">
            <div><span>Giây</span><strong className="mono-text">{Math.floor(fromIso / 1000)}</strong></div>
            <div><span>Mili giây</span><strong className="mono-text">{fromIso.getTime()}</strong></div>
          </div>
        )}
      </div>
    </div>
  );
}

const TABS = [
  { id: 'regex', label: 'Regex Tester', C: RegexTester },
  { id: 'diff', label: 'Diff Checker', C: DiffChecker },
  { id: 'jwt', label: 'JWT Decoder', C: JwtDecoder },
  { id: 'encode', label: 'Encode / Decode', C: EncoderDecoder },
  { id: 'hash', label: 'Hash SHA', C: HashGenerator },
  { id: 'uuid', label: 'UUID / NanoID', C: IdGenerator },
  { id: 'timestamp', label: 'Unix Timestamp', C: TimestampConverter }
];

export function DevJellyStudio({ tool }) {
  const [tab, setTab] = useState(TABS.find((t) => t.id === tool?.mode) ? tool.mode : 'regex');
  const Active = TABS.find((t) => t.id === tab).C;
  return (
    <div className="jk-studio">
      <JkTabs tabs={TABS} value={tab} onChange={setTab} />
      <Active />
    </div>
  );
}
