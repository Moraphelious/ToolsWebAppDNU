import { useEffect, useRef, useState, useCallback } from 'react';
import Peer from 'peerjs';
import QRCode from 'qrcode';
import {
  Wifi, WifiOff, Send, Copy, Check, Download, Laptop, Smartphone, X, Upload,
  MessageSquare, RefreshCw, Link2, ShieldCheck
} from 'lucide-react';

/* ==========================================================================
   FileDrop Studio — clone tính năng cốt lõi của filedrop.io
   - Gửi/nhận file mọi kích thước trực tiếp giữa 2 trình duyệt bằng WebRTC
     (PeerJS public broker chỉ dùng để "bắt tay", dữ liệu đi P2P, không qua server).
   - Mỗi thiết bị có tên thân thiện + mã 6 ký tự; chia sẻ bằng link / QR.
   - Kéo thả file lên thẻ thiết bị để gửi, có thanh tiến độ & tốc độ, người nhận
     tải về ngay. Hỗ trợ gửi tin nhắn văn bản / link nhanh.
   ========================================================================== */

const PREFIX = 'dnu-filedrop-v1-';
const CHUNK = 64 * 1024;
const ADJ = ['Xanh', 'Nhanh', 'Vui', 'Mèo', 'Hổ', 'Gấu', 'Cáo', 'Cú', 'Rồng', 'Sóc'];
const NOUN = ['Lam', 'Cam', 'Ngọc', 'Bạc', 'Vàng', 'Đỏ', 'Lục', 'Tím', 'Hồng', 'Xám'];

const randCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  const arr = crypto.getRandomValues(new Uint8Array(6));
  arr.forEach((n) => (s += chars[n % chars.length]));
  return s;
};
const deviceKind = () => (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'mobile' : 'desktop');
const fmtBytes = (b) => {
  if (!b && b !== 0) return '';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = b;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i ? 1 : 0)} ${u[i]}`;
};

export function getFileDropJoinCode() {
  const m = (window.location.hash || '').match(/[?&]join=([A-Z0-9]{6})/i);
  return m ? m[1].toUpperCase() : '';
}

export function FileDropStudio({ onNotify }) {
  const [myCode] = useState(() => sessionStorage.getItem('fd-code') || (() => { const c = randCode(); sessionStorage.setItem('fd-code', c); return c; })());
  const [myName] = useState(() => `${ADJ[Math.floor(Math.random() * ADJ.length)]} ${NOUN[Math.floor(Math.random() * NOUN.length)]}`);
  const [status, setStatus] = useState('connecting'); // connecting | online | error
  const [peers, setPeers] = useState([]); // {id, code, name, kind}
  const [joinInput, setJoinInput] = useState('');
  const [transfers, setTransfers] = useState([]); // {id, dir, name, size, done, peerName, url, speed}
  const [messages, setMessages] = useState([]);
  const [msgInput, setMsgInput] = useState('');
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const [dragOver, setDragOver] = useState(null);

  const peerRef = useRef(null);
  const connsRef = useRef({}); // peerId -> DataConnection
  const incomingRef = useRef({}); // transferId -> {meta, chunks, received, start}

  const shareLink = `${window.location.origin}${window.location.pathname}#/tool/filedrop-share?join=${myCode}`;

  useEffect(() => {
    QRCode.toDataURL(shareLink, { margin: 1, width: 220, color: { dark: '#0f172a', light: '#ffffff' } }).then(setQr).catch(() => {});
  }, [shareLink]);

  const patchTransfer = (id, patch) =>
    setTransfers((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  const handleData = useCallback((conn, data) => {
    if (data && typeof data === 'object' && data.type) {
      if (data.type === 'hello') {
        setPeers((list) => {
          const others = list.filter((p) => p.id !== conn.peer);
          return [...others, { id: conn.peer, code: conn.peer.replace(PREFIX, ''), name: data.name, kind: data.kind }];
        });
      } else if (data.type === 'msg') {
        setMessages((m) => [...m, { from: data.name, text: data.text, at: Date.now(), mine: false }]);
        onNotify?.(`Tin nhắn mới từ ${data.name}`);
      } else if (data.type === 'file-meta') {
        incomingRef.current[data.id] = { meta: data, chunks: [], received: 0, start: performance.now() };
        setTransfers((t) => [{ id: data.id, dir: 'in', name: data.name, size: data.size, done: 0, peerName: data.from, url: null, speed: 0 }, ...t]);
      } else if (data.type === 'file-chunk') {
        const entry = incomingRef.current[data.id];
        if (!entry) return;
        entry.chunks.push(data.chunk);
        entry.received += data.chunk.byteLength;
        const secs = (performance.now() - entry.start) / 1000;
        patchTransfer(data.id, { done: entry.received, speed: secs > 0 ? entry.received / secs : 0 });
      } else if (data.type === 'file-end') {
        const entry = incomingRef.current[data.id];
        if (!entry) return;
        const blob = new Blob(entry.chunks, { type: entry.meta.mime || 'application/octet-stream' });
        patchTransfer(data.id, { done: entry.meta.size, url: URL.createObjectURL(blob) });
        delete incomingRef.current[data.id];
        onNotify?.(`Đã nhận "${entry.meta.name}"`);
      }
    }
  }, [onNotify]);

  const wireConn = useCallback((conn) => {
    conn.on('open', () => {
      connsRef.current[conn.peer] = conn;
      conn.send({ type: 'hello', name: myName, kind: deviceKind() });
    });
    conn.on('data', (d) => handleData(conn, d));
    const drop = () => {
      delete connsRef.current[conn.peer];
      setPeers((list) => list.filter((p) => p.id !== conn.peer));
    };
    conn.on('close', drop);
    conn.on('error', drop);
  }, [handleData, myName]);

  const connectTo = useCallback((code) => {
    const clean = code.trim().toUpperCase();
    if (!peerRef.current || !/^[A-Z0-9]{6}$/.test(clean)) {
      onNotify?.('Mã thiết bị gồm 6 ký tự (VD: K7Q2MX)');
      return;
    }
    if (clean === myCode) { onNotify?.('Đây là mã của chính bạn'); return; }
    const id = PREFIX + clean;
    if (connsRef.current[id]) return;
    const conn = peerRef.current.connect(id, { reliable: true });
    wireConn(conn);
    setTimeout(() => {
      if (!connsRef.current[id]) onNotify?.(`Không kết nối được tới ${clean}. Kiểm tra thiết bị kia đang mở FileDrop.`);
    }, 9000);
  }, [myCode, onNotify, wireConn]);

  useEffect(() => {
    const peer = new Peer(PREFIX + myCode, { debug: 0 });
    peerRef.current = peer;
    peer.on('open', () => {
      setStatus('online');
      const join = getFileDropJoinCode();
      if (join && join !== myCode) setTimeout(() => connectTo(join), 300);
    });
    peer.on('connection', (conn) => wireConn(conn));
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') onNotify?.('Thiết bị đó không trực tuyến.');
      else if (err.type === 'unavailable-id') setStatus('error');
      else if (['network', 'server-error', 'socket-error'].includes(err.type)) setStatus('error');
    });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch { /* noop */ } });
    return () => peer.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendFiles = async (peerId, fileList) => {
    const conn = connsRef.current[peerId];
    if (!conn) return;
    for (const file of Array.from(fileList)) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const peerName = peers.find((p) => p.id === peerId)?.name || 'Thiết bị';
      setTransfers((t) => [{ id, dir: 'out', name: file.name, size: file.size, done: 0, peerName, url: null, speed: 0 }, ...t]);
      conn.send({ type: 'file-meta', id, name: file.name, size: file.size, mime: file.type, from: myName });
      const start = performance.now();
      let offset = 0;
      while (offset < file.size) {
        const dc = conn.dataChannel;
        while (dc && dc.bufferedAmount > 8 * CHUNK * 16) {
          await new Promise((r) => setTimeout(r, 25));
        }
        const buf = await file.slice(offset, offset + CHUNK).arrayBuffer();
        conn.send({ type: 'file-chunk', id, chunk: buf });
        offset += buf.byteLength;
        const secs = (performance.now() - start) / 1000;
        patchTransfer(id, { done: offset, speed: secs > 0 ? offset / secs : 0 });
      }
      conn.send({ type: 'file-end', id });
    }
  };

  const sendMessage = (e) => {
    e.preventDefault();
    const text = msgInput.trim();
    if (!text) return;
    const open = Object.values(connsRef.current);
    if (!open.length) { onNotify?.('Chưa có thiết bị nào kết nối'); return; }
    open.forEach((c) => c.send({ type: 'msg', text, name: myName }));
    setMessages((m) => [...m, { from: 'Bạn', text, at: Date.now(), mine: true }]);
    setMsgInput('');
  };

  return (
    <div className="fd-shell">
      <div className="fd-stage">
        <div className="fd-me">
          <div className={`fd-status fd-${status}`}>
            {status === 'online' ? <Wifi size={14} /> : <WifiOff size={14} />}
            <span>{status === 'online' ? 'Đang trực tuyến' : status === 'error' ? 'Lỗi kết nối máy chủ bắt tay' : 'Đang kết nối...'}</span>
          </div>
          <div className="fd-me-avatar">{deviceKind() === 'mobile' ? <Smartphone size={30} /> : <Laptop size={30} />}</div>
          <div className="fd-me-name">Bạn · {myName}</div>
          <div className="fd-code" aria-label="Mã thiết bị của bạn">{myCode.split('').map((c, i) => <span key={i}>{c}</span>)}</div>
          <div className="fd-share-row">
            <button type="button" className="btn-secondary btn-sm" onClick={() => { navigator.clipboard.writeText(shareLink); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
              {copied ? <Check size={14} /> : <Link2 size={14} />}<span>{copied ? 'Đã chép link' : 'Chép link mời'}</span>
            </button>
          </div>
          {qr && <img className="fd-qr" src={qr} alt="QR mời kết nối" width={150} height={150} />}
          <p className="fd-hint">Quét QR bằng điện thoại hoặc mở link trên máy khác để kết nối.</p>
        </div>

        <div className="fd-peers">
          <div className="fd-peers-head">
            <h3>Thiết bị đã kết nối ({peers.length})</h3>
            <form className="fd-join" onSubmit={(e) => { e.preventDefault(); connectTo(joinInput); setJoinInput(''); }}>
              <input value={joinInput} maxLength={6} onChange={(e) => setJoinInput(e.target.value.toUpperCase())} placeholder="Nhập mã 6 ký tự" aria-label="Mã thiết bị cần kết nối" />
              <button type="submit" className="btn-primary btn-sm" disabled={status !== 'online'}>Kết nối</button>
            </form>
          </div>

          {peers.length === 0 ? (
            <div className="fd-empty">
              <div className="fd-radar"><span /><span /><span /></div>
              <p>Đang chờ bạn bè… Mở link mời hoặc nhập mã thiết bị của họ.</p>
            </div>
          ) : (
            <div className="fd-peer-grid">
              {peers.map((p) => (
                <label
                  key={p.id}
                  className={`fd-peer ${dragOver === p.id ? 'over' : ''}`}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(p.id); }}
                  onDragLeave={() => setDragOver(null)}
                  onDrop={(e) => { e.preventDefault(); setDragOver(null); sendFiles(p.id, e.dataTransfer.files); }}
                >
                  <input type="file" multiple hidden onChange={(e) => { sendFiles(p.id, e.target.files); e.target.value = ''; }} />
                  <div className="fd-peer-avatar">{p.kind === 'mobile' ? <Smartphone size={24} /> : <Laptop size={24} />}</div>
                  <strong>{p.name}</strong>
                  <span className="mono-text">{p.code}</span>
                  <span className="fd-peer-cta"><Upload size={13} /> Thả file hoặc bấm để gửi</span>
                </label>
              ))}
            </div>
          )}

          <form className="fd-msg-form" onSubmit={sendMessage}>
            <MessageSquare size={16} />
            <input value={msgInput} onChange={(e) => setMsgInput(e.target.value)} placeholder="Gửi nhanh tin nhắn / link tới mọi thiết bị đã kết nối" />
            <button type="submit" className="btn-primary btn-sm"><Send size={14} /></button>
          </form>
          {messages.length > 0 && (
            <ul className="fd-msgs">
              {messages.slice(-8).map((m, i) => (
                <li key={i} className={m.mine ? 'mine' : ''}>
                  <span className="fd-msg-from">{m.from}</span>
                  <span className="fd-msg-text">{m.text}</span>
                  <button type="button" className="btn-icon-subtle" title="Sao chép" onClick={() => navigator.clipboard.writeText(m.text)}><Copy size={13} /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="fd-transfers">
        <div className="fd-peers-head">
          <h3>Lịch sử truyền file</h3>
          {transfers.length > 0 && <button type="button" className="btn-secondary btn-sm" onClick={() => setTransfers([])}><RefreshCw size={13} /> Xoá</button>}
        </div>
        {transfers.length === 0 ? (
          <p className="fd-hint"><ShieldCheck size={14} /> File được gửi trực tiếp giữa hai trình duyệt (WebRTC, mã hoá DTLS) — không lưu trên máy chủ nào.</p>
        ) : (
          <ul className="fd-transfer-list">
            {transfers.map((t) => {
              const pct = t.size ? Math.min(100, (t.done / t.size) * 100) : 100;
              const finished = pct >= 100;
              return (
                <li key={t.id}>
                  <div className="fd-t-main">
                    <span className={`fd-dir ${t.dir}`}>{t.dir === 'in' ? 'Nhận' : 'Gửi'}</span>
                    <strong title={t.name}>{t.name}</strong>
                    <span className="fd-t-meta">{t.dir === 'in' ? 'từ' : 'tới'} {t.peerName} · {fmtBytes(t.done)} / {fmtBytes(t.size)}{!finished && t.speed ? ` · ${fmtBytes(t.speed)}/s` : ''}</span>
                  </div>
                  <div className="fd-bar"><span style={{ width: `${pct}%` }} /></div>
                  {t.url ? (
                    <a className="btn-primary btn-sm" href={t.url} download={t.name}><Download size={14} /> Tải về</a>
                  ) : finished && t.dir === 'out' ? (
                    <span className="fd-ok"><Check size={14} /> Đã gửi</span>
                  ) : (
                    <span className="fd-t-pct mono-text">{pct.toFixed(0)}%</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {status === 'error' && (
        <div className="fd-error"><X size={14} /> Không kết nối được máy chủ bắt tay PeerJS. Kiểm tra mạng / tường lửa rồi tải lại trang.</div>
      )}
    </div>
  );
}
