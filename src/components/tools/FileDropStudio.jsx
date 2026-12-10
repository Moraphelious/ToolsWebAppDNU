import { useEffect, useRef, useState, useCallback } from 'react';
import Peer from 'peerjs';
import QRCode from 'qrcode';
import {
  Wifi, WifiOff, Send, Copy, Check, Download, Laptop, Smartphone, X, Upload,
  MessageSquare, RefreshCw, Link2, ShieldCheck, Share2, HardDrive, Pause, Play,
  Trash2, FileJson, QrCode, Users, ArrowDown, ArrowUp, CheckCircle2, FolderUp
} from 'lucide-react';
import {
  SUB_BLOCK,
  PieceStore,
  base64ToBitfield,
  bitfieldToBase64,
  countPieces,
  createBitfield,
  createTorrentMeta,
  fmtBytes,
  fmtEta,
  hasPiece,
  isOpfsSupported,
  loadSavedSwarms,
  removeSavedSwarm,
  saveSwarmProgress,
  selectNextPiece,
  setPiece,
  sha256Hex
} from './torrentSwarmEngine';

/* ==========================================================================
   FileDrop Studio — Direct Drop 1-1 + Torrent Swarm P2P (WebRTC + OPFS)
   - Direct Drop: kéo thả tức thì qua WebRTC; file > 32 MB tự ghi đĩa OPFS.
   - Torrent Swarm P2P: chia mảnh 256 KB–2 MB kèm SHA-256, lưu OPFS không tràn RAM,
     tải Rarest-First song song đa peer, tự động Re-seed & Peer Exchange (PEX),
     Pause/Resume khi rớt mạng hoặc tải lại trang, xuất/nhập .dnu-torrent.json.
   ========================================================================== */

const PREFIX = 'dnu-filedrop-v1-';
const DIRECT_OPFS_THRESHOLD = 32 * 1024 * 1024;
const MAX_TOTAL_INFLIGHT = 6;
const MAX_PEER_INFLIGHT = 2;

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

const extractSixCode = (raw) => {
  const s = (raw || '').trim();
  const mParam = s.match(/[?&](?:join|swarm)=([A-Z0-9]{6})/i);
  if (mParam) return mParam[1].toUpperCase();
  if (/^[A-Z0-9]{6}$/i.test(s)) return s.toUpperCase();
  return '';
};

export function getFileDropJoinCode() {
  const m = (window.location.hash || '').match(/[?&]join=([A-Z0-9]{6})/i);
  return m ? m[1].toUpperCase() : '';
}

export function getFileDropSwarmParam() {
  const h = window.location.hash || '';
  const mCode = h.match(/[?&]swarm=([A-Z0-9]{6})/i);
  const mIh = h.match(/[?&]ih=([a-f0-9]{6,40})/i);
  return {
    code: mCode ? mCode[1].toUpperCase() : '',
    ihPrefix: mIh ? mIh[1].toLowerCase() : ''
  };
}

/* ---------------- HiDPI Visual Piece Map Canvas ---------------- */
function PieceMapCanvas({ pieceCount, haveB64, inFlightList }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !pieceCount) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth || 480;
    const height = 16;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const colMissing = isDark ? '#334155' : '#cbd5e1';
    const colDone = '#22c55e';
    const colActive = '#f59e0b';

    const have = base64ToBitfield(haveB64, pieceCount);
    const activeSet = new Set(inFlightList || []);

    const cols = Math.min(width, pieceCount);
    const segW = width / cols;

    for (let x = 0; x < cols; x++) {
      const startIdx = Math.floor((x * pieceCount) / cols);
      const endIdx = Math.max(startIdx + 1, Math.floor(((x + 1) * pieceCount) / cols));
      let hasActive = false;
      let doneCnt = 0;
      for (let i = startIdx; i < endIdx; i++) {
        if (activeSet.has(i)) hasActive = true;
        if (hasPiece(have, i)) doneCnt++;
      }
      const total = endIdx - startIdx;
      ctx.fillStyle = hasActive
        ? colActive
        : doneCnt === total
        ? colDone
        : doneCnt > 0
        ? '#86efac'
        : colMissing;
      ctx.fillRect(x * segW, 0, Math.max(1, segW - (cols > 60 ? 0 : 1)), height);
    }
  }, [pieceCount, haveB64, inFlightList]);

  return (
    <div className="ts-map-wrap">
      <canvas ref={canvasRef} className="ts-map-canvas" />
      <div className="ts-map-legend">
        <span><i className="done" /> Đã xác thực & Seed</span>
        <span><i className="active" /> Đang tải</span>
        <span><i className="miss" /> Chưa có</span>
      </div>
    </div>
  );
}

/* ---------------- Inline QR Badge ---------------- */
function InlineQR({ url }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: 180, color: { dark: '#0f172a', light: '#ffffff' } })
      .then(setSrc)
      .catch(() => {});
  }, [url]);
  if (!src) return null;
  return <img className="fd-qr" src={src} alt="QR Swarm" width={140} height={140} />;
}

export function FileDropStudio({ tool, onNotify }) {
  const initialSwarm = getFileDropSwarmParam();
  const [tab, setTab] = useState(() => (tool?.mode === 'torrent' || initialSwarm.code ? 'torrent' : 'direct'));

  const [myCode] = useState(
    () => sessionStorage.getItem('fd-code') || (() => { const c = randCode(); sessionStorage.setItem('fd-code', c); return c; })()
  );
  const [myName] = useState(
    () => `${ADJ[Math.floor(Math.random() * ADJ.length)]} ${NOUN[Math.floor(Math.random() * NOUN.length)]}`
  );
  const [status, setStatus] = useState('connecting');
  const [peers, setPeers] = useState([]); // [{id, code, name, kind}]
  const [joinInput, setJoinInput] = useState('');
  const [swarmJoinInput, setSwarmJoinInput] = useState('');
  const [transfers, setTransfers] = useState([]); // Direct drop items
  const [messages, setMessages] = useState([]);
  const [msgInput, setMsgInput] = useState('');
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState('');
  const [dragOver, setDragOver] = useState(null);
  const [directLargeTip, setDirectLargeTip] = useState(false);

  // Torrent Swarm states
  const [opfsAvailable] = useState(() => isOpfsSupported());
  const [hashProgress, setHashProgress] = useState(null); // { name, done, total }
  const [swarms, setSwarms] = useState([]); // UI snapshot array
  const [availableTorrents, setAvailableTorrents] = useState([]); // announced by connected peers
  const [savedResumables, setSavedResumables] = useState(() => loadSavedSwarms());
  const [openQrId, setOpenQrId] = useState(null);
  const [swarmDropOver, setSwarmDropOver] = useState(false);

  // Mutable P2P & Swarm refs (zero high-frequency re-renders)
  const peerRef = useRef(null);
  const connsRef = useRef({}); // peerId -> DataConnection
  const peerMetaRef = useRef({}); // peerId -> {code, name, kind}
  const incomingRef = useRef({}); // Direct drop incoming
  const swarmsRef = useRef(new Map()); // infoHash -> runtime
  const uploadQueuesRef = useRef(new Map()); // peerId -> [{infoHash, index}]
  const drainingPeersRef = useRef(new Set());
  const cancelKeysRef = useRef(new Set()); // `${peerId}|${infoHash}|${index}`
  const autoWantPeersRef = useRef(new Set()); // peerId whose announced swarms auto-start
  const ihFilterRef = useRef(initialSwarm.ihPrefix);
  const dirtyRef = useRef(false);

  const shareLink = `${window.location.origin}${window.location.pathname}#/tool/filedrop-share?join=${myCode}`;

  useEffect(() => {
    QRCode.toDataURL(shareLink, { margin: 1, width: 220, color: { dark: '#0f172a', light: '#ffffff' } })
      .then(setQr)
      .catch(() => {});
  }, [shareLink]);

  const copyText = (key, text, msg = 'Đã sao chép link!') => {
    navigator.clipboard?.writeText?.(text)?.catch?.(() => {});
    setCopied(key);
    onNotify?.(msg);
    setTimeout(() => setCopied((prev) => (prev === key ? '' : prev)), 1800);
  };

  const patchTransfer = (id, patch) =>
    setTransfers((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  /* ---------------- Swarm UI Snapshot Sync (throttled) ---------------- */
  const syncSwarmsUI = useCallback(() => {
    const out = [];
    for (const s of swarmsRef.current.values()) {
      const donePieces = countPieces(s.have, s.meta.pieceCount);
      const isComplete = donePieces >= s.meta.pieceCount;
      const doneBytes = isComplete ? s.meta.size : Math.min(s.meta.size, donePieces * s.meta.pieceSize);
      const remaining = Math.max(0, s.meta.size - doneBytes);
      const peerList = [];
      for (const [peerId, bf] of s.peerBitfields.entries()) {
        const pm = peerMetaRef.current[peerId] || { code: peerId.replace(PREFIX, ''), name: 'Peer' };
        const pDone = countPieces(bf, s.meta.pieceCount);
        peerList.push({
          id: peerId,
          code: pm.code,
          name: pm.name,
          pct: Math.round((pDone / s.meta.pieceCount) * 100),
          isSeeder: pDone >= s.meta.pieceCount
        });
      }
      out.push({
        infoHash: s.meta.infoHash,
        meta: s.meta,
        storageMode: s.store.mode,
        donePieces,
        doneBytes,
        pct: (donePieces / s.meta.pieceCount) * 100,
        isComplete,
        paused: s.paused,
        dlSpeed: s.dlSpeed,
        ulSpeed: s.ulSpeed,
        eta: isComplete ? 0 : fmtEta(s.dlSpeed > 0 ? remaining / s.dlSpeed : 0),
        uploadedTotal: s.uploadedTotal,
        hashFails: s.hashFails,
        haveB64: bitfieldToBase64(s.have),
        inFlightList: Array.from(s.inFlight.keys()),
        peerList,
        savedUrl: s.savedUrl
      });
    }
    setSwarms(out);
    dirtyRef.current = false;
  }, []);

  /* ---------------- Rarest-First Multi-Peer Scheduler ---------------- */
  const scheduleSwarm = useCallback((infoHash) => {
    const s = swarmsRef.current.get(infoHash);
    if (!s || s.paused) return;
    if (countPieces(s.have, s.meta.pieceCount) >= s.meta.pieceCount) return;

    const inFlightSet = new Set(s.inFlight.keys());
    let totalInFlight = s.inFlight.size;
    if (totalInFlight >= MAX_TOTAL_INFLIGHT) return;

    const peerCounts = new Map();
    for (const entry of s.inFlight.values()) {
      peerCounts.set(entry.peerId, (peerCounts.get(entry.peerId) || 0) + 1);
    }

    for (const [peerId, conn] of Object.entries(connsRef.current)) {
      if (!conn?.open || !s.peerBitfields.has(peerId)) continue;
      let pCount = peerCounts.get(peerId) || 0;
      while (totalInFlight < MAX_TOTAL_INFLIGHT && pCount < MAX_PEER_INFLIGHT) {
        const idx = selectNextPiece({
          pieceCount: s.meta.pieceCount,
          have: s.have,
          inFlightSet,
          peerBitfields: s.peerBitfields,
          targetPeerId: peerId
        });
        if (idx === -1) break;
        inFlightSet.add(idx);
        s.inFlight.set(idx, {
          peerId,
          buf: null,
          total: 0,
          received: 0,
          updatedAt: Date.now()
        });
        totalInFlight++;
        pCount++;
        try {
          conn.send({ type: 't-req', infoHash, index: idx });
        } catch {
          s.inFlight.delete(idx);
          break;
        }
      }
      if (totalInFlight >= MAX_TOTAL_INFLIGHT) break;
    }
    dirtyRef.current = true;
  }, []);

  /* ---------------- Upload Queue Drain (with SCTP backpressure) ---------------- */
  const drainUploadQueue = useCallback(async (conn) => {
    const peerId = conn.peer;
    if (drainingPeersRef.current.has(peerId)) return;
    drainingPeersRef.current.add(peerId);

    try {
      const queue = uploadQueuesRef.current.get(peerId) || [];
      while (queue.length > 0 && conn.open) {
        const job = queue.shift();
        const s = swarmsRef.current.get(job.infoHash);
        if (!s || s.paused || !hasPiece(s.have, job.index)) continue;

        const key = `${peerId}|${job.infoHash}|${job.index}`;
        cancelKeysRef.current.delete(key);

        let fullBuf;
        try {
          fullBuf = await s.store.readPiece(job.index, s.meta.size);
        } catch {
          continue;
        }

        const total = fullBuf.byteLength;
        let offset = 0;
        while (offset < total && conn.open && !s.paused && !cancelKeysRef.current.has(key)) {
          const dc = conn.dataChannel;
          while (dc && dc.bufferedAmount > 1024 * 1024 && conn.open) {
            await new Promise((r) => setTimeout(r, 20));
          }
          if (!conn.open) break;
          const end = Math.min(total, offset + SUB_BLOCK);
          const slice = fullBuf.slice(offset, end);
          try {
            conn.send({
              type: 't-block',
              infoHash: job.infoHash,
              index: job.index,
              offset,
              total,
              chunk: slice
            });
          } catch {
            break;
          }
          const len = end - offset;
          offset = end;
          s.ulWindow += len;
          s.uploadedTotal += len;
          dirtyRef.current = true;
        }
      }
    } finally {
      drainingPeersRef.current.delete(peerId);
    }
  }, []);

  /* ---------------- Connect Peer Helper ---------------- */
  const wireConnRef = useRef(null);

  const connectTo = useCallback((rawCode, autoDownloadFromPeer = false) => {
    const clean = extractSixCode(rawCode);
    if (!peerRef.current || !clean) {
      onNotify?.('Mã thiết bị gồm 6 ký tự hoặc dán link FileDrop (VD: K7Q2MX)');
      return;
    }
    if (clean === myCode) {
      onNotify?.('Đây là mã của chính bạn');
      return;
    }
    const id = PREFIX + clean;
    if (autoDownloadFromPeer) autoWantPeersRef.current.add(id);
    if (connsRef.current[id]?.open) {
      if (autoDownloadFromPeer) {
        for (const avail of availableTorrents) {
          if (avail.peerId === id && !swarmsRef.current.has(avail.infoHash)) {
            connsRef.current[id].send({ type: 't-meta-req', infoHash: avail.infoHash });
          }
        }
      }
      return;
    }
    const conn = peerRef.current.connect(id, { reliable: true });
    wireConnRef.current?.(conn);
    setTimeout(() => {
      if (!connsRef.current[id]) {
        onNotify?.(`Không kết nối được tới ${clean}. Kiểm tra thiết bị kia đang mở FileDrop.`);
      }
    }, 9000);
  }, [availableTorrents, myCode, onNotify]);

  /* ---------------- Start / Join Swarm Runtime ---------------- */
  const registerSwarm = useCallback(async (meta, { sourceFile = null, initialHave = null, seeders = [] } = {}) => {
    const existing = swarmsRef.current.get(meta.infoHash);
    if (existing) {
      seeders.forEach((c) => existing.knownSeeders.add(c));
      return existing;
    }
    const store = new PieceStore(meta.infoHash, meta.pieceSize, sourceFile);
    await store.init();
    const have = initialHave || createBitfield(meta.pieceCount, Boolean(sourceFile));
    const runtime = {
      meta,
      store,
      have,
      inFlight: new Map(),
      peerBitfields: new Map(),
      knownSeeders: new Set([myCode, ...seeders]),
      paused: false,
      dlWindow: 0,
      ulWindow: 0,
      dlSpeed: 0,
      ulSpeed: 0,
      uploadedTotal: 0,
      hashFails: 0,
      savedUrl: null
    };
    swarmsRef.current.set(meta.infoHash, runtime);
    setAvailableTorrents((list) => list.filter((a) => a.infoHash !== meta.infoHash));
    saveSwarmProgress(meta, have, Array.from(runtime.knownSeeders));
    setSavedResumables(loadSavedSwarms());

    // Announce & share bitfield with all open peers
    const bfB64 = bitfieldToBase64(have);
    const haveCount = countPieces(have, meta.pieceCount);
    for (const conn of Object.values(connsRef.current)) {
      if (!conn?.open) continue;
      conn.send({
        type: 't-announce',
        infoHash: meta.infoHash,
        name: meta.name,
        size: meta.size,
        pieceSize: meta.pieceSize,
        pieceCount: meta.pieceCount,
        senderCode: myCode,
        senderName: myName,
        haveCount
      });
      if (haveCount > 0) {
        conn.send({
          type: 't-bitfield',
          infoHash: meta.infoHash,
          bitfieldB64: bfB64,
          senderCode: myCode
        });
      }
    }
    syncSwarmsUI();
    scheduleSwarm(meta.infoHash);
    return runtime;
  }, [myCode, myName, scheduleSwarm, syncSwarmsUI]);

  /* ---------------- Incoming Protocol Handler ---------------- */
  const handleData = useCallback(async (conn, data) => {
    if (!data || typeof data !== 'object' || !data.type) return;

    // 1. Direct Drop & Presence messages
    if (data.type === 'hello') {
      const code = conn.peer.replace(PREFIX, '');
      peerMetaRef.current[conn.peer] = { code, name: data.name, kind: data.kind };
      setPeers((list) => [...list.filter((p) => p.id !== conn.peer), { id: conn.peer, code, name: data.name, kind: data.kind }]);
      return;
    }
    if (data.type === 'msg') {
      setMessages((m) => [...m, { from: data.name, text: data.text, at: Date.now(), mine: false }]);
      onNotify?.(`Tin nhắn mới từ ${data.name}`);
      return;
    }
    if (data.type === 'file-meta') {
      let store = null;
      if (data.size > DIRECT_OPFS_THRESHOLD) {
        store = new PieceStore(data.id, SUB_BLOCK);
        await store.init();
      }
      incomingRef.current[data.id] = { meta: data, chunks: [], store, received: 0, start: performance.now() };
      setTransfers((t) => [
        { id: data.id, dir: 'in', name: data.name, mime: data.mime, size: data.size, done: 0, peerName: data.from, url: null, store, speed: 0 },
        ...t
      ]);
      return;
    }
    if (data.type === 'file-chunk') {
      const entry = incomingRef.current[data.id];
      if (!entry) return;
      if (entry.store) {
        await entry.store.writeAt(entry.received, data.chunk);
      } else {
        entry.chunks.push(data.chunk);
      }
      entry.received += data.chunk.byteLength;
      const secs = (performance.now() - entry.start) / 1000;
      patchTransfer(data.id, { done: entry.received, speed: secs > 0 ? entry.received / secs : 0 });
      return;
    }
    if (data.type === 'file-end') {
      const entry = incomingRef.current[data.id];
      if (!entry) return;
      let fileOrBlob;
      if (entry.store) {
        fileOrBlob = await entry.store.exportFile(entry.meta.name, entry.meta.mime || 'application/octet-stream');
      } else {
        fileOrBlob = new Blob(entry.chunks, { type: entry.meta.mime || 'application/octet-stream' });
      }
      patchTransfer(data.id, { done: entry.meta.size, url: URL.createObjectURL(fileOrBlob) });
      delete incomingRef.current[data.id];
      onNotify?.(`Đã nhận "${entry.meta.name}"`);
      return;
    }

    // 2. Torrent Swarm Wire Protocol
    if (data.type === 't-announce') {
      const existing = swarmsRef.current.get(data.infoHash);
      if (existing) {
        existing.knownSeeders.add(data.senderCode);
        const myHaveCount = countPieces(existing.have, existing.meta.pieceCount);
        if (myHaveCount > 0) {
          conn.send({ type: 't-bitfield', infoHash: data.infoHash, bitfieldB64: bitfieldToBase64(existing.have), senderCode: myCode });
        }
        return;
      }
      const saved = loadSavedSwarms().find((x) => x.meta?.infoHash === data.infoHash);
      const matchesFilter = ihFilterRef.current && data.infoHash.startsWith(ihFilterRef.current);
      if (saved || matchesFilter || autoWantPeersRef.current.has(conn.peer)) {
        conn.send({ type: 't-meta-req', infoHash: data.infoHash });
      } else {
        setAvailableTorrents((list) => [
          ...list.filter((a) => a.infoHash !== data.infoHash),
          {
            infoHash: data.infoHash,
            name: data.name,
            size: data.size,
            pieceCount: data.pieceCount,
            senderCode: data.senderCode,
            senderName: data.senderName,
            peerId: conn.peer
          }
        ]);
      }
      return;
    }

    if (data.type === 't-meta-req') {
      const s = swarmsRef.current.get(data.infoHash);
      if (!s) return;
      conn.send({ type: 't-meta-res', meta: s.meta, seeders: Array.from(s.knownSeeders) });
      const haveCnt = countPieces(s.have, s.meta.pieceCount);
      if (haveCnt > 0) {
        conn.send({ type: 't-bitfield', infoHash: s.meta.infoHash, bitfieldB64: bitfieldToBase64(s.have), senderCode: myCode });
      }
      return;
    }

    if (data.type === 't-meta-res' && data.meta?.infoHash) {
      const saved = loadSavedSwarms().find((x) => x.meta?.infoHash === data.meta.infoHash);
      const initHave = saved ? base64ToBitfield(saved.haveB64, data.meta.pieceCount) : null;
      const s = await registerSwarm(data.meta, { initialHave: initHave, seeders: data.seeders || [] });
      // Auto-connect PEX seeders if helpful
      (data.seeders || []).forEach((code) => {
        if (code && code !== myCode && Object.keys(connsRef.current).length < 8 && !connsRef.current[PREFIX + code]) {
          connectTo(code, true);
        }
      });
      if (countPieces(s.have, s.meta.pieceCount) > 0) {
        conn.send({ type: 't-bitfield', infoHash: s.meta.infoHash, bitfieldB64: bitfieldToBase64(s.have), senderCode: myCode });
      }
      return;
    }

    if (data.type === 't-bitfield') {
      const s = swarmsRef.current.get(data.infoHash);
      if (!s) return;
      s.peerBitfields.set(conn.peer, base64ToBitfield(data.bitfieldB64, s.meta.pieceCount));
      if (data.senderCode) s.knownSeeders.add(data.senderCode);
      dirtyRef.current = true;
      scheduleSwarm(data.infoHash);
      return;
    }

    if (data.type === 't-have') {
      const s = swarmsRef.current.get(data.infoHash);
      if (!s) return;
      let bf = s.peerBitfields.get(conn.peer);
      if (!bf) {
        bf = createBitfield(s.meta.pieceCount, false);
        s.peerBitfields.set(conn.peer, bf);
      }
      setPiece(bf, data.index);
      dirtyRef.current = true;
      scheduleSwarm(data.infoHash);
      return;
    }

    if (data.type === 't-pex' && Array.isArray(data.peerCodes)) {
      data.peerCodes.forEach((code) => {
        if (code && code !== myCode && Object.keys(connsRef.current).length < 8 && !connsRef.current[PREFIX + code]) {
          connectTo(code, true);
        }
      });
      return;
    }

    if (data.type === 't-req') {
      const q = uploadQueuesRef.current.get(conn.peer) || [];
      if (!q.some((j) => j.infoHash === data.infoHash && j.index === data.index)) {
        q.push({ infoHash: data.infoHash, index: data.index });
        uploadQueuesRef.current.set(conn.peer, q);
      }
      drainUploadQueue(conn);
      return;
    }

    if (data.type === 't-cancel') {
      const q = uploadQueuesRef.current.get(conn.peer);
      if (q) {
        uploadQueuesRef.current.set(
          conn.peer,
          q.filter((j) => !(j.infoHash === data.infoHash && j.index === data.index))
        );
      }
      cancelKeysRef.current.add(`${conn.peer}|${data.infoHash}|${data.index}`);
      return;
    }

    if (data.type === 't-block') {
      const s = swarmsRef.current.get(data.infoHash);
      if (!s) return;
      const entry = s.inFlight.get(data.index);
      if (!entry) return;
      if (!entry.buf) {
        entry.buf = new Uint8Array(data.total);
        entry.total = data.total;
      }
      const bytes = new Uint8Array(data.chunk);
      entry.buf.set(bytes, data.offset);
      entry.received += bytes.byteLength;
      entry.updatedAt = Date.now();
      s.dlWindow += bytes.byteLength;
      dirtyRef.current = true;

      if (entry.received >= entry.total) {
        const pieceBuf = entry.buf;
        try {
          const digest = await sha256Hex(pieceBuf, 32);
          if (digest === s.meta.pieceHashes[data.index]) {
            s.inFlight.delete(data.index);
            await s.store.writePiece(data.index, pieceBuf);
            setPiece(s.have, data.index);
            const doneNow = countPieces(s.have, s.meta.pieceCount);
            if (doneNow % 8 === 0 || doneNow >= s.meta.pieceCount) {
              saveSwarmProgress(s.meta, s.have, Array.from(s.knownSeeders));
              setSavedResumables(loadSavedSwarms());
            }
            for (const c of Object.values(connsRef.current)) {
              if (c?.open) {
                c.send({ type: 't-have', infoHash: data.infoHash, index: data.index, senderCode: myCode });
              }
            }
            if (doneNow >= s.meta.pieceCount) {
              onNotify?.(`Torrent hoàn tất & đang Seed: "${s.meta.name}"`);
              syncSwarmsUI();
            } else {
              scheduleSwarm(data.infoHash);
            }
          } else {
            s.hashFails += 1;
            s.inFlight.delete(data.index);
            scheduleSwarm(data.infoHash);
          }
        } catch {
          s.inFlight.delete(data.index);
        }
      }
    }
  }, [connectTo, drainUploadQueue, myCode, onNotify, registerSwarm, scheduleSwarm, syncSwarmsUI]);

  const wireConn = useCallback((conn) => {
    conn.on('open', () => {
      connsRef.current[conn.peer] = conn;
      conn.send({ type: 'hello', name: myName, kind: deviceKind() });

      // Share PEX + announce active torrents
      const peerCodes = Object.keys(connsRef.current).map((id) => id.replace(PREFIX, ''));
      if (peerCodes.length > 0) {
        conn.send({ type: 't-pex', peerCodes });
      }
      for (const s of swarmsRef.current.values()) {
        const haveCnt = countPieces(s.have, s.meta.pieceCount);
        conn.send({
          type: 't-announce',
          infoHash: s.meta.infoHash,
          name: s.meta.name,
          size: s.meta.size,
          pieceSize: s.meta.pieceSize,
          pieceCount: s.meta.pieceCount,
          senderCode: myCode,
          senderName: myName,
          haveCount: haveCnt
        });
        if (haveCnt > 0) {
          conn.send({
            type: 't-bitfield',
            infoHash: s.meta.infoHash,
            bitfieldB64: bitfieldToBase64(s.have),
            senderCode: myCode
          });
        }
      }
    });
    conn.on('data', (d) => handleData(conn, d));
    const drop = () => {
      delete connsRef.current[conn.peer];
      delete peerMetaRef.current[conn.peer];
      uploadQueuesRef.current.delete(conn.peer);
      setPeers((list) => list.filter((p) => p.id !== conn.peer));
      setAvailableTorrents((list) => list.filter((a) => a.peerId !== conn.peer));
      for (const s of swarmsRef.current.values()) {
        s.peerBitfields.delete(conn.peer);
        for (const [idx, entry] of s.inFlight.entries()) {
          if (entry.peerId === conn.peer) s.inFlight.delete(idx);
        }
        scheduleSwarm(s.meta.infoHash);
      }
      dirtyRef.current = true;
    };
    conn.on('close', drop);
    conn.on('error', drop);
  }, [handleData, myCode, myName, scheduleSwarm]);

  useEffect(() => {
    wireConnRef.current = wireConn;
  }, [wireConn]);

  /* ---------------- Init PeerJS ---------------- */
  useEffect(() => {
    const peer = new Peer(PREFIX + myCode, { debug: 0 });
    peerRef.current = peer;
    peer.on('open', () => {
      setStatus('online');
      const sw = getFileDropSwarmParam();
      const join = getFileDropJoinCode();
      if (sw.code && sw.code !== myCode) {
        ihFilterRef.current = sw.ihPrefix;
        setTimeout(() => connectTo(sw.code, true), 250);
      } else if (join && join !== myCode) {
        setTimeout(() => connectTo(join, false), 250);
      }
    });
    peer.on('connection', (conn) => wireConnRef.current?.(conn));
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') onNotify?.('Thiết bị đó không trực tuyến.');
      else if (err.type === 'unavailable-id') setStatus('error');
      else if (['network', 'server-error', 'socket-error'].includes(err.type)) setStatus('error');
    });
    peer.on('disconnected', () => {
      try { peer.reconnect(); } catch { /* noop */ }
    });
    return () => {
      peer.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- 1s Speed / Watchdog + 250ms UI Flush ---------------- */
  useEffect(() => {
    const fastTimer = setInterval(() => {
      if (dirtyRef.current) syncSwarmsUI();
    }, 250);

    const slowTimer = setInterval(() => {
      if (swarmsRef.current.size === 0) return;
      const now = Date.now();
      for (const s of swarmsRef.current.values()) {
        s.dlSpeed = s.dlSpeed === 0 ? s.dlWindow : s.dlSpeed * 0.4 + s.dlWindow * 0.6;
        s.ulSpeed = s.ulSpeed === 0 ? s.ulWindow : s.ulSpeed * 0.4 + s.ulWindow * 0.6;
        if (s.dlWindow === 0 && s.dlSpeed < 1024) s.dlSpeed = 0;
        if (s.ulWindow === 0 && s.ulSpeed < 1024) s.ulSpeed = 0;
        s.dlWindow = 0;
        s.ulWindow = 0;

        for (const [idx, entry] of s.inFlight.entries()) {
          if (!connsRef.current[entry.peerId]?.open || now - entry.updatedAt > 12000) {
            s.inFlight.delete(idx);
          }
        }
        if (!s.paused && countPieces(s.have, s.meta.pieceCount) < s.meta.pieceCount) {
          scheduleSwarm(s.meta.infoHash);
        }
      }
      syncSwarmsUI();
    }, 1000);

    return () => {
      clearInterval(fastTimer);
      clearInterval(slowTimer);
    };
  }, [scheduleSwarm, syncSwarmsUI]);

  /* ---------------- Direct Drop Sender ---------------- */
  const sendFiles = async (peerId, fileList) => {
    const conn = connsRef.current[peerId];
    if (!conn) return;
    const files = Array.from(fileList);
    if (files.some((f) => f.size > 50 * 1024 * 1024)) {
      setDirectLargeTip(true);
    }
    for (const file of files) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const peerName = peerMetaRef.current[peerId]?.name || 'Thiết bị';
      setTransfers((t) => [{ id, dir: 'out', name: file.name, size: file.size, done: 0, peerName, url: null, speed: 0 }, ...t]);
      conn.send({ type: 'file-meta', id, name: file.name, size: file.size, mime: file.type, from: myName });
      const start = performance.now();
      let offset = 0;
      while (offset < file.size) {
        const dc = conn.dataChannel;
        while (dc && dc.bufferedAmount > 8 * SUB_BLOCK * 16) {
          await new Promise((r) => setTimeout(r, 25));
        }
        const buf = await file.slice(offset, offset + SUB_BLOCK).arrayBuffer();
        conn.send({ type: 'file-chunk', id, chunk: buf });
        offset += buf.byteLength;
        const secs = (performance.now() - start) / 1000;
        patchTransfer(id, { done: offset, speed: secs > 0 ? offset / secs : 0 });
      }
      conn.send({ type: 'file-end', id });
    }
  };

  /* ---------------- Torrent Swarm Actions ---------------- */
  const seedTorrentFile = async (file) => {
    if (!file) return;
    try {
      setHashProgress({ name: file.name, done: 0, total: 1 });
      const meta = await createTorrentMeta(file, (done, total) => {
        setHashProgress({ name: file.name, done, total });
      });
      setHashProgress(null);
      await registerSwarm(meta, { sourceFile: file });
      onNotify?.(`Đã tạo Torrent "${file.name}" (${meta.pieceCount} mảnh SHA-256)`);
    } catch (err) {
      setHashProgress(null);
      onNotify?.(err?.message || 'Không thể chia mảnh file này.');
    }
  };

  const importDescriptorFile = async (file) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const meta = data.meta || data;
      if (!meta?.infoHash || !Array.isArray(meta.pieceHashes)) {
        onNotify?.('File .dnu-torrent.json không hợp lệ.');
        return;
      }
      const saved = loadSavedSwarms().find((x) => x.meta?.infoHash === meta.infoHash);
      const initHave = saved ? base64ToBitfield(saved.haveB64, meta.pieceCount) : null;
      const seeders = Array.isArray(data.seeders) ? data.seeders : [];
      await registerSwarm(meta, { initialHave: initHave, seeders });
      seeders.forEach((code) => {
        if (code && code !== myCode) connectTo(code, true);
      });
      onNotify?.(`Đã mở Torrent "${meta.name}" — đang tìm Seeder...`);
    } catch {
      onNotify?.('Không đọc được file descriptor .dnu-torrent.json.');
    }
  };

  const resumeSavedEntry = async (entry) => {
    const initHave = base64ToBitfield(entry.haveB64, entry.meta.pieceCount);
    await registerSwarm(entry.meta, { initialHave: initHave, seeders: entry.seeders || [] });
    (entry.seeders || []).forEach((code) => {
      if (code && code !== myCode) connectTo(code, true);
    });
    onNotify?.(`Đã khôi phục "${entry.meta.name}" từ đĩa OPFS`);
  };

  const togglePauseSwarm = (infoHash) => {
    const s = swarmsRef.current.get(infoHash);
    if (!s) return;
    s.paused = !s.paused;
    if (s.paused) {
      for (const [idx, entry] of s.inFlight.entries()) {
        const c = connsRef.current[entry.peerId];
        if (c?.open) c.send({ type: 't-cancel', infoHash, index: idx });
      }
      s.inFlight.clear();
    } else {
      scheduleSwarm(infoHash);
    }
    syncSwarmsUI();
  };

  const removeSwarm = async (infoHash) => {
    const s = swarmsRef.current.get(infoHash);
    if (s) {
      for (const [idx, entry] of s.inFlight.entries()) {
        const c = connsRef.current[entry.peerId];
        if (c?.open) c.send({ type: 't-cancel', infoHash, index: idx });
      }
      await s.store.cleanup();
      swarmsRef.current.delete(infoHash);
    } else {
      const tmp = new PieceStore(infoHash, 1);
      await tmp.init();
      await tmp.cleanup();
    }
    removeSavedSwarm(infoHash);
    setSavedResumables(loadSavedSwarms());
    syncSwarmsUI();
    onNotify?.('Đã xoá Torrent và dọn bộ nhớ tạm OPFS.');
  };

  const downloadDescriptor = (meta, seeders) => {
    const payload = JSON.stringify({ format: 'dnu-torrent-v1', meta, seeders }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    a.download = `${meta.name}.dnu-torrent.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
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

  const activeSavedList = savedResumables.filter((entry) => !swarms.some((s) => s.infoHash === entry.meta?.infoHash));

  return (
    <div className="fd-shell">
      {/* Mode Switch Tabs */}
      <div className="ts-head-bar">
        <div className="jk-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'direct'}
            className={`jk-tab ${tab === 'direct' ? 'active' : ''}`}
            onClick={() => setTab('direct')}
          >
            <Upload size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Gửi nhanh 1-1 (Direct Drop)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'torrent'}
            className={`jk-tab ${tab === 'torrent' ? 'active' : ''}`}
            onClick={() => setTab('torrent')}
          >
            <Share2 size={14} style={{ marginRight: 6, verticalAlign: '-2px' }} />
            Torrent Swarm P2P (File nặng nhiều GB)
            {swarms.length > 0 && <span className="ts-tab-count">{swarms.length}</span>}
          </button>
        </div>

        <div className="ts-badges-row">
          <span className={`fd-status fd-${status}`}>
            {status === 'online' ? <Wifi size={13} /> : <WifiOff size={13} />}
            <span>{status === 'online' ? `Trực tuyến · ${myCode}` : status === 'error' ? 'Lỗi máy chủ bắt tay' : 'Đang kết nối...'}</span>
          </span>
          <span className={`ts-opfs-badge ${opfsAvailable ? 'ok' : ''}`} title="Origin Private File System ghi đĩa trực tiếp tránh tràn RAM">
            <HardDrive size={13} />
            <span>{opfsAvailable ? 'OPFS Disk (hỗ trợ đa GB)' : 'Chế độ RAM'}</span>
          </span>
        </div>
      </div>

      {/* ==================== TAB 1: DIRECT DROP 1-1 ==================== */}
      {tab === 'direct' && (
        <>
          {directLargeTip && (
            <div className="ts-tip-banner">
              <div>
                <strong>Mẹo cho file nặng (&gt; 50 MB):</strong> Chế độ <b>Torrent Swarm P2P</b> giúp kiểm tra SHA-256 từng mảnh, tải lại chỗ đứt (Pause/Resume) và tải song song từ nhiều thiết bị.
              </div>
              <button type="button" className="btn-primary btn-sm" onClick={() => setTab('torrent')}>
                Mở Torrent Swarm
              </button>
            </div>
          )}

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
                <button type="button" className="btn-secondary btn-sm" onClick={() => copyText('direct', shareLink)}>
                  {copied === 'direct' ? <Check size={14} /> : <Link2 size={14} />}<span>{copied === 'direct' ? 'Đã chép link' : 'Chép link mời'}</span>
                </button>
              </div>
              {qr && <img className="fd-qr" src={qr} alt="QR mời kết nối" width={150} height={150} />}
              <p className="fd-hint">Quét QR bằng điện thoại hoặc mở link trên máy khác để kết nối.</p>
            </div>

            <div className="fd-peers">
              <div className="fd-peers-head">
                <h3>Thiết bị đã kết nối ({peers.length})</h3>
                <form className="fd-join" onSubmit={(e) => { e.preventDefault(); connectTo(joinInput, false); setJoinInput(''); }}>
                  <input value={joinInput} onChange={(e) => setJoinInput(e.target.value)} placeholder="Mã 6 ký tự / Link" aria-label="Mã thiết bị cần kết nối" />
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
                      <button type="button" className="btn-icon-subtle" title="Sao chép" onClick={() => copyText(`m-${i}`, m.text, 'Đã chép tin nhắn!')}><Copy size={13} /></button>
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
                      {finished && t.dir === 'in' && t.store ? (
                        <button type="button" className="btn-primary btn-sm" onClick={() => t.store.saveToUserDisk(t.name, t.mime || 'application/octet-stream')}>
                          <Download size={14} /> Lưu về máy
                        </button>
                      ) : t.url ? (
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
        </>
      )}

      {/* ==================== TAB 2: TORRENT SWARM P2P ==================== */}
      {tab === 'torrent' && (
        <>
          <div className="ts-top-grid">
            {/* Seed Box */}
            <label
              className={`ts-seed-drop ${swarmDropOver ? 'over' : ''}`}
              onDragOver={(e) => { e.preventDefault(); setSwarmDropOver(true); }}
              onDragLeave={() => setSwarmDropOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setSwarmDropOver(false);
                const f = e.dataTransfer.files[0];
                if (f) seedTorrentFile(f);
              }}
            >
              <input
                type="file"
                hidden
                id="ts-seed-input"
                onChange={(e) => {
                  const f = e.target.files[0];
                  if (f) seedTorrentFile(f);
                  e.target.value = '';
                }}
              />
              <span className="ts-seed-icon"><FolderUp size={24} /></span>
              <strong>Thả file nặng (phim, ISO, ZIP hàng GB) để tạo Torrent &amp; Seed</strong>
              <span className="fd-hint">Tự chia mảnh 256 KB – 2 MB kèm mã băm SHA-256; không upload lên server, chỉ giữ tham chiếu file gốc.</span>
              <span className="btn-primary btn-sm">Chọn file để Seed</span>
            </label>

            {/* Join Swarm Box */}
            <div className="ts-join-card">
              <div className="fd-peers-head">
                <h3>Tham gia Swarm / Tải Torrent</h3>
                <span className="fd-hint"><Users size={13} /> {peers.length} peer</span>
              </div>
              <form
                className="ts-join-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  connectTo(swarmJoinInput, true);
                  setSwarmJoinInput('');
                }}
              >
                <input
                  value={swarmJoinInput}
                  onChange={(e) => setSwarmJoinInput(e.target.value)}
                  placeholder="Dán link Swarm hoặc mã 6 ký tự Seeder"
                  aria-label="Link hoặc mã Swarm"
                />
                <button type="submit" className="btn-primary btn-sm" disabled={status !== 'online'}>
                  Tham gia
                </button>
              </form>

              <div className="ts-join-actions">
                <label className="btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                  <FileJson size={14} /> Mở file .dnu-torrent.json
                  <input
                    type="file"
                    accept=".json"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files[0];
                      if (f) importDescriptorFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
                <span className="fd-hint">Mã thiết bị của bạn: <b className="mono-text">{myCode}</b></span>
              </div>
            </div>
          </div>

          {/* Hashing Progress */}
          {hashProgress && (
            <div className="ts-hashing-bar">
              <div className="ts-hashing-head">
                <span>Đang chia mảnh &amp; tính SHA-256 cho <strong>{hashProgress.name}</strong></span>
                <span className="mono-text">{hashProgress.done} / {hashProgress.total} mảnh</span>
              </div>
              <div className="fd-bar">
                <span style={{ width: `${Math.round((hashProgress.done / Math.max(1, hashProgress.total)) * 100)}%` }} />
              </div>
            </div>
          )}

          {/* Available Torrents Announced by Connected Peers */}
          {availableTorrents.length > 0 && (
            <div className="fd-transfers">
              <div className="fd-peers-head">
                <h3>File Torrent bạn bè đang Seed ({availableTorrents.length})</h3>
              </div>
              <ul className="fd-transfer-list">
                {availableTorrents.map((a) => (
                  <li key={a.infoHash}>
                    <div className="fd-t-main">
                      <span className="fd-dir in">SWARM</span>
                      <strong>{a.name}</strong>
                      <span className="fd-t-meta">{fmtBytes(a.size)} · {a.pieceCount} mảnh · từ {a.senderName} ({a.senderCode})</span>
                    </div>
                    <div />
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      onClick={() => connsRef.current[a.peerId]?.send({ type: 't-meta-req', infoHash: a.infoHash })}
                    >
                      <Download size={14} /> Tải về Swarm
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Saved Partial OPFS Downloads for Resume */}
          {activeSavedList.length > 0 && (
            <div className="fd-transfers">
              <div className="fd-peers-head">
                <h3>Tải dở lưu trên đĩa OPFS ({activeSavedList.length})</h3>
              </div>
              <ul className="fd-transfer-list">
                {activeSavedList.map((entry) => {
                  const bf = base64ToBitfield(entry.haveB64, entry.meta.pieceCount);
                  const got = countPieces(bf, entry.meta.pieceCount);
                  const pct = Math.round((got / entry.meta.pieceCount) * 100);
                  return (
                    <li key={entry.meta.infoHash}>
                      <div className="fd-t-main">
                        <span className="fd-dir out">{pct}%</span>
                        <strong>{entry.meta.name}</strong>
                        <span className="fd-t-meta">{fmtBytes(entry.meta.size)} · {got}/{entry.meta.pieceCount} mảnh</span>
                      </div>
                      <div className="fd-bar"><span style={{ width: `${pct}%` }} /></div>
                      <div className="ts-btn-row">
                        <button type="button" className="btn-primary btn-sm" onClick={() => resumeSavedEntry(entry)}>
                          <Play size={13} /> Tiếp tục
                        </button>
                        <button type="button" className="btn-secondary btn-sm" onClick={() => removeSwarm(entry.meta.infoHash)} title="Xoá bộ nhớ tạm">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Active Torrent Swarm List */}
          {swarms.length === 0 ? (
            <div className="fd-empty">
              <Share2 size={28} />
              <p>Chưa có tác vụ Torrent nào. Hãy thả một file nặng để làm <b>Seeder</b> hoặc dán link/mã Swarm để bắt đầu tải đa nguồn.</p>
            </div>
          ) : (
            <div className="ts-list">
              {swarms.map((sw) => {
                const swarmLink = `${window.location.origin}${window.location.pathname}#/tool/filedrop-torrent?swarm=${myCode}&ih=${sw.infoHash.slice(0, 12)}`;
                const seedersCount = sw.peerList.filter((p) => p.isSeeder).length + (sw.isComplete ? 1 : 0);
                const ratio = sw.meta.size > 0 ? (sw.uploadedTotal / sw.meta.size).toFixed(2) : '0.00';

                return (
                  <article key={sw.infoHash} className="ts-card">
                    <div className="ts-card-top">
                      <div className="ts-file-info">
                        <span className={`ts-state ${sw.paused ? 'paused' : sw.isComplete ? 'seeding' : 'dl'}`}>
                          {sw.paused ? 'Tạm dừng' : sw.isComplete ? 'Đang Seed' : 'Đang tải'}
                        </span>
                        <h4 title={sw.meta.name}>{sw.meta.name}</h4>
                        <span className="ts-ih mono-text">#{sw.infoHash.slice(0, 10)}</span>
                      </div>
                      <div className="ts-storage-pill">
                        <HardDrive size={12} />
                        <span>
                          {sw.storageMode === 'source-file' ? 'File gốc (Zero-RAM)' : sw.storageMode === 'opfs' ? 'OPFS Disk' : 'RAM'}
                        </span>
                      </div>
                    </div>

                    <div className="ts-metrics">
                      <span><b>{sw.pct.toFixed(1)}%</b> ({sw.donePieces}/{sw.meta.pieceCount} mảnh · {fmtBytes(sw.meta.pieceSize)}/mảnh)</span>
                      <span><ArrowDown size={13} /> {fmtBytes(sw.dlSpeed)}/s</span>
                      <span><ArrowUp size={13} /> {fmtBytes(sw.ulSpeed)}/s</span>
                      <span>ETA: <b>{sw.isComplete ? 'Xong' : sw.eta}</b></span>
                      <span><Users size={13} /> {sw.peerList.length} peer ({seedersCount} seeder)</span>
                      <span>Ratio: <b>{ratio}</b></span>
                      <span className="ts-sha">
                        <CheckCircle2 size={13} /> SHA-256 OK{sw.hashFails > 0 ? ` (${sw.hashFails} lỗi tải lại)` : ''}
                      </span>
                    </div>

                    <PieceMapCanvas
                      pieceCount={sw.meta.pieceCount}
                      haveB64={sw.haveB64}
                      inFlightList={sw.inFlightList}
                    />

                    {sw.peerList.length > 0 && (
                      <div className="ts-peer-chips">
                        {sw.peerList.map((p) => (
                          <span key={p.id} className={`ts-peer-chip ${p.isSeeder ? 'seed' : ''}`}>
                            {p.name} ({p.code}) · {p.pct}%
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="ts-card-actions">
                      <button type="button" className="btn-secondary btn-sm" onClick={() => togglePauseSwarm(sw.infoHash)}>
                        {sw.paused ? <Play size={14} /> : <Pause size={14} />}
                        <span>{sw.paused ? 'Tiếp tục' : 'Tạm dừng'}</span>
                      </button>

                      {sw.isComplete && sw.storageMode !== 'source-file' && (
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          onClick={() => {
                            const runtime = swarmsRef.current.get(sw.infoHash);
                            runtime?.store.saveToUserDisk(sw.meta.name, sw.meta.mime);
                          }}
                        >
                          <Download size={14} /> Lưu file về máy
                        </button>
                      )}

                      <button type="button" className="btn-secondary btn-sm" onClick={() => copyText(sw.infoHash, swarmLink, 'Đã sao chép link Swarm!')}>
                        {copied === sw.infoHash ? <Check size={14} /> : <Link2 size={14} />}
                        <span>{copied === sw.infoHash ? 'Đã chép link' : 'Chép Link Swarm'}</span>
                      </button>

                      <button type="button" className="btn-secondary btn-sm" onClick={() => setOpenQrId(openQrId === sw.infoHash ? null : sw.infoHash)}>
                        <QrCode size={14} />
                        <span>QR</span>
                      </button>

                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => {
                          const runtime = swarmsRef.current.get(sw.infoHash);
                          downloadDescriptor(sw.meta, runtime ? Array.from(runtime.knownSeeders) : [myCode]);
                        }}
                      >
                        <FileJson size={14} />
                        <span>.dnu-torrent.json</span>
                      </button>

                      <button type="button" className="btn-secondary btn-sm ts-del-btn" onClick={() => removeSwarm(sw.infoHash)}>
                        <Trash2 size={14} />
                        <span>Xoá</span>
                      </button>
                    </div>

                    {openQrId === sw.infoHash && (
                      <div className="ts-qr-pop">
                        <InlineQR url={swarmLink} />
                        <div>
                          <strong>Quét QR hoặc gửi mã {myCode}</strong>
                          <p className="fd-hint">Mọi thiết bị tải được mảnh nào sẽ tự động Seed mảnh đó cho các thiết bị khác trong cùng Swarm.</p>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {status === 'error' && (
        <div className="fd-error"><X size={14} /> Không kết nối được máy chủ bắt tay PeerJS. Kiểm tra mạng / tường lửa rồi tải lại trang.</div>
      )}
    </div>
  );
}
