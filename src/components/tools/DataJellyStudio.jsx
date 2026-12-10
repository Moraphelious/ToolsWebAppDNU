import { useEffect, useMemo, useState } from 'react';
import { Download, Upload, Wand2 } from 'lucide-react';
import { CopyBtn, JkTabs } from './DevJellyStudio';

/* Data Studio — CSV Studio (bảng, thống kê cột, lọc trùng, biểu đồ, CSV⇄JSON)
   và JSON Studio (format, minify, validate, xem dạng cây, JSON → CSV). */

export function parseCSV(text, delim) {
  const d = delim || ([',', ';', '\t', '|'].map((c) => [c, (text.split('\n')[0] || '').split(c).length]).sort((a, b) => b[1] - a[1])[0][0]);
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === d) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return { rows: rows.filter((r) => r.some((c) => c !== '')), delim: d };
}
const toCSV = (rows) => rows.map((r) => r.map((c) => (/[",\n;]/.test(String(c ?? '')) ? `"${String(c).replace(/"/g, '""')}"` : c ?? '')).join(',')).join('\n');
const download = (content, name, type) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

const SAMPLE = `Họ tên,Thành phố,Tuổi,Doanh số
Nguyễn An,Hà Nội,28,1200
Trần Bình,TP.HCM,34,980
Lê Chi,Đà Nẵng,,1500
Phạm Dũng,Hà Nội,41,760
Nguyễn An,Hà Nội,28,1200
Võ Hà,TP.HCM,25,2100`;

function CsvStudio({ onNotify, initialFile }) {
  const [raw, setRaw] = useState(SAMPLE);
  useEffect(() => { if (initialFile) initialFile.text().then(setRaw).catch(() => {}); }, [initialFile]);
  const [sortCol, setSortCol] = useState(null);
  const [sortDir, setSortDir] = useState(1);
  const [filter, setFilter] = useState('');
  const [chartCol, setChartCol] = useState(null);
  const { rows } = useMemo(() => parseCSV(raw), [raw]);
  const header = rows[0] || [];
  const body = rows.slice(1);

  const stats = useMemo(() => header.map((h, ci) => {
    const vals = body.map((r) => r[ci] ?? '');
    const missing = vals.filter((v) => v.trim() === '').length;
    const nums = vals.filter((v) => v.trim() !== '' && !isNaN(Number(v))).map(Number);
    const numeric = nums.length && nums.length >= (vals.length - missing) * 0.8;
    return {
      name: h, missing, unique: new Set(vals).size, numeric,
      min: numeric ? Math.min(...nums) : null, max: numeric ? Math.max(...nums) : null,
      mean: numeric ? nums.reduce((a, b) => a + b, 0) / nums.length : null
    };
  }), [header, body]);

  const dupCount = body.length - new Set(body.map((r) => r.join('\u0001'))).size;
  const view = useMemo(() => {
    let v = body;
    if (filter) v = v.filter((r) => r.some((c) => c.toLowerCase().includes(filter.toLowerCase())));
    if (sortCol !== null) {
      v = [...v].sort((a, b) => {
        const x = a[sortCol] ?? ''; const y = b[sortCol] ?? '';
        const nx = Number(x); const ny = Number(y);
        return (!isNaN(nx) && !isNaN(ny) && x !== '' && y !== '' ? nx - ny : x.localeCompare(y, 'vi')) * sortDir;
      });
    }
    return v;
  }, [body, filter, sortCol, sortDir]);

  const numericCols = stats.map((s, i) => (s.numeric ? i : -1)).filter((i) => i >= 0);
  const cc = chartCol ?? numericCols[numericCols.length - 1];
  const chartData = cc !== undefined ? view.slice(0, 20).map((r) => ({ label: r[0], v: Number(r[cc]) || 0 })) : [];
  const maxV = Math.max(1, ...chartData.map((d) => d.v));

  const dedupe = () => {
    const seen = new Set();
    const out = [header, ...body.filter((r) => { const k = r.join('\u0001'); if (seen.has(k)) return false; seen.add(k); return true; })];
    setRaw(toCSV(out)); onNotify?.(`Đã xoá ${dupCount} dòng trùng`);
  };
  const trimAll = () => { setRaw(toCSV(rows.map((r) => r.map((c) => c.trim())))); onNotify?.('Đã cắt khoảng trắng mọi ô'); };
  const dropEmpty = () => { setRaw(toCSV([header, ...body.filter((r) => r.every((c) => c.trim() !== ''))])); onNotify?.('Đã xoá các dòng thiếu dữ liệu'); };
  const asJSON = () => JSON.stringify(body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] !== undefined && r[i] !== '' && !isNaN(Number(r[i])) ? Number(r[i]) : r[i] ?? '']))), null, 2);

  return (
    <>
      <div className="jk-row wrap">
        <label className="btn-secondary btn-sm"><Upload size={13} /> Mở CSV<input type="file" accept=".csv,.tsv,.txt" hidden onChange={async (e) => { const f = e.target.files[0]; if (f) setRaw(await f.text()); }} /></label>
        <button type="button" className="btn-secondary btn-sm" onClick={dedupe} disabled={!dupCount}><Wand2 size={13} /> Xoá {dupCount} dòng trùng</button>
        <button type="button" className="btn-secondary btn-sm" onClick={trimAll}>Trim khoảng trắng</button>
        <button type="button" className="btn-secondary btn-sm" onClick={dropEmpty}>Bỏ dòng thiếu</button>
        <span className="jk-sep" />
        <button type="button" className="btn-secondary btn-sm" onClick={() => download(toCSV(rows), 'data.csv', 'text/csv')}><Download size={13} /> CSV</button>
        <button type="button" className="btn-primary btn-sm" onClick={() => download(asJSON(), 'data.json', 'application/json')}><Download size={13} /> JSON</button>
      </div>

      <div className="jk-stat-row">
        <div className="jk-stat"><span>Dòng</span><strong>{body.length}</strong></div>
        <div className="jk-stat"><span>Cột</span><strong>{header.length}</strong></div>
        <div className="jk-stat"><span>Ô trống</span><strong>{stats.reduce((a, s) => a + s.missing, 0)}</strong></div>
        <div className="jk-stat"><span>Dòng trùng</span><strong>{dupCount}</strong></div>
      </div>

      <div className="jk-grid-2 wide-left">
        <div className="jk-panel">
          <div className="jk-panel-head"><h4>Bảng dữ liệu</h4><input className="jk-input sm" style={{ width: 200 }} placeholder="Lọc nhanh…" value={filter} onChange={(e) => setFilter(e.target.value)} /></div>
          <div className="jk-table-wrap">
            <table className="jk-table">
              <thead><tr><th>#</th>{header.map((h, i) => <th key={i} className="sortable" onClick={() => { if (sortCol === i) setSortDir(-sortDir); else { setSortCol(i); setSortDir(1); } }}>{h}{sortCol === i ? (sortDir > 0 ? ' ▲' : ' ▼') : ''}</th>)}</tr></thead>
              <tbody>{view.slice(0, 500).map((r, ri) => <tr key={ri}><td className="jk-muted">{ri + 1}</td>{header.map((_, ci) => <td key={ci} className={(r[ci] ?? '').trim() === '' ? 'empty' : ''}>{r[ci]}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </div>
        <div className="jk-panel">
          <div className="jk-panel-head"><h4>Thống kê cột</h4></div>
          <table className="jk-table compact">
            <thead><tr><th>Cột</th><th>Kiểu</th><th>Trống</th><th>Duy nhất</th><th>Min / TB / Max</th></tr></thead>
            <tbody>{stats.map((s, i) => <tr key={i}><td>{s.name}</td><td><span className={`jk-badge ${s.numeric ? 'add' : ''}`}>{s.numeric ? 'số' : 'chữ'}</span></td><td>{s.missing}</td><td>{s.unique}</td><td className="mono-text">{s.numeric ? `${s.min} / ${s.mean.toFixed(1)} / ${s.max}` : '—'}</td></tr>)}</tbody>
          </table>
          {numericCols.length > 0 && (
            <>
              <div className="jk-panel-head" style={{ marginTop: 12 }}>
                <h4>Biểu đồ</h4>
                <select className="jk-input sm" value={cc} onChange={(e) => setChartCol(+e.target.value)}>{numericCols.map((i) => <option key={i} value={i}>{header[i]}</option>)}</select>
              </div>
              <div className="jk-bars">
                {chartData.map((d, i) => (
                  <div key={i} className="jk-bar-row"><span title={d.label}>{d.label}</span><div><i style={{ width: `${(d.v / maxV) * 100}%` }} /></div><b className="mono-text">{d.v}</b></div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="jk-field"><label>CSV thô (sửa trực tiếp)</label><textarea className="jk-textarea" rows={6} value={raw} onChange={(e) => setRaw(e.target.value)} /></div>
    </>
  );
}

function JsonTree({ data, name, depth = 0 }) {
  const [open, setOpen] = useState(depth < 2);
  const isObj = data && typeof data === 'object';
  if (!isObj) return <div className="jt-leaf">{name !== undefined && <span className="jt-key">{name}: </span>}<span className={`jt-${data === null ? 'null' : typeof data}`}>{JSON.stringify(data)}</span></div>;
  const entries = Array.isArray(data) ? data.map((v, i) => [i, v]) : Object.entries(data);
  return (
    <div className="jt-node">
      <button type="button" className="jt-toggle" onClick={() => setOpen(!open)}>{open ? '▾' : '▸'} {name !== undefined && <span className="jt-key">{name}</span>} <span className="jk-muted">{Array.isArray(data) ? `[${entries.length}]` : `{${entries.length}}`}</span></button>
      {open && <div className="jt-children">{entries.map(([k, v]) => <JsonTree key={k} name={k} data={v} depth={depth + 1} />)}</div>}
    </div>
  );
}

function JsonStudio({ initialFile }) {
  const [raw, setRaw] = useState('{"app":"DNUTools","version":2,"engine":"React + Webpack","tools":["FileDrop","vMix 26","Video Editor"],"local":true,"owner":"Đại học Đại Nam"}');
  useEffect(() => { if (initialFile) initialFile.text().then(setRaw).catch(() => {}); }, [initialFile]);
  const [indent, setIndent] = useState(2);
  const parsed = useMemo(() => { try { return { v: JSON.parse(raw), err: null }; } catch (e) { return { v: null, err: e.message }; } }, [raw]);
  const toCsv = () => {
    const arr = Array.isArray(parsed.v) ? parsed.v : [parsed.v];
    const keys = [...new Set(arr.flatMap((o) => (o && typeof o === 'object' ? Object.keys(o) : [])))];
    return toCSV([keys, ...arr.map((o) => keys.map((k) => (typeof o?.[k] === 'object' ? JSON.stringify(o[k]) : o?.[k])))]);
  };
  return (
    <>
      <div className="jk-row wrap">
        <button type="button" className="btn-primary btn-sm" disabled={!!parsed.err} onClick={() => setRaw(JSON.stringify(parsed.v, null, indent))}>Format</button>
        <select className="jk-input sm" value={indent} onChange={(e) => setIndent(+e.target.value)}><option value={2}>2 spaces</option><option value={4}>4 spaces</option></select>
        <button type="button" className="btn-secondary btn-sm" disabled={!!parsed.err} onClick={() => setRaw(JSON.stringify(parsed.v))}>Minify</button>
        <button type="button" className="btn-secondary btn-sm" disabled={!!parsed.err} onClick={() => download(toCsv(), 'data.csv', 'text/csv')}><Download size={13} /> JSON → CSV</button>
        <CopyBtn text={raw} />
        <span className={`jk-badge ${parsed.err ? 'del' : 'add'}`}>{parsed.err ? 'JSON lỗi' : `JSON hợp lệ · ${new Blob([raw]).size} bytes`}</span>
      </div>
      <div className="jk-grid-2">
        <div className="jk-field"><label>JSON</label><textarea className="jk-textarea" rows={18} value={raw} onChange={(e) => setRaw(e.target.value)} spellCheck={false} /></div>
        <div className="jk-panel">
          <div className="jk-panel-head"><h4>Cây dữ liệu</h4></div>
          {parsed.err ? <p className="jk-error">{parsed.err}</p> : <div className="jt-root"><JsonTree data={parsed.v} /></div>}
        </div>
      </div>
    </>
  );
}

const TABS = [
  { id: 'csv', label: 'CSV Studio' },
  { id: 'json', label: 'JSON Studio' }
];

export function DataJellyStudio({ tool, onNotify, initialFile }) {
  const [tab, setTab] = useState(tool?.mode === 'json' ? 'json' : 'csv');
  return (
    <div className="jk-studio">
      <JkTabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'csv' ? <CsvStudio onNotify={onNotify} initialFile={initialFile} /> : <JsonStudio initialFile={initialFile} />}
    </div>
  );
}
