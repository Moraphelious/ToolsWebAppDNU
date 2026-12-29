import { useEffect, useRef, useState, useCallback } from 'react';
import Peer from 'peerjs';
import QRCode from 'qrcode';
import {
  Wifi, WifiOff, Send, Copy, Check, Download, Laptop, Smartphone, X, Upload,
  MessageSquare, RefreshCw, Link2, ShieldCheck, Share2, HardDrive, Pause, Play,
  Trash2, FileJson, QrCode, Users, ArrowDown, ArrowUp, CheckCircle2, FolderUp, Zap
} from 'lucide-react';
import {
  SPEED_PROFILES,
  PieceStore,
  base64ToBitfield,
  bitfieldToBase64,
  countPieces,
  createBitfield,
  createTorrentMeta,
  decodeBinaryFrame,
  encodeBlockFrame,
  encodeDirectChunkFrame,
  encodeDirectOffsetFrame,
  fmtBytes,
  fmtEta,
  getSafeBlockSize,
  hasPiece,
  isOpfsSupported,
  loadSavedSwarms,
  removeSavedSwarm,
  saveSwarmProgress,
  selectNextPiece,
  setPiece,
  waitForChannelDrain
} from './torrentSwarmEngine';
import {
  MqttWssBus,
  RelayDataPool,
  createSessionEcdh,
  decodeBinaryRelayFrame,
  derivePairAesKey,
  encodeBinaryRelayFrame,
  peekBinaryRelaySender
} from './p2pRoomTransport';

/* ==========================================================================
   FileDrop Studio — High-Speed P2P Direct Drop, Swarm & E2E Encrypted Relay
   - OPFS Dedicated Worker (SyncAccessHandle O(1) I/O + off-thread SHA-256).
   - Raw DataChannel wire protocol + offset-indexed Multi-Lane P2P (240 KB SCTP).
   - Event-driven bufferedamountlow flow control + 6-Lane parallel pipes.
   - Multi-Transport Discovery (MQTT-WSS w/ LWT + PeerJS Hub + BroadcastChannel).
   - 6-Pipe Dual-Broker (HiveMQ + EMQX) Binary DE1 E2E AES-256-GCM Relay Pool.
   ========================================================================== */

const PREFIX = 'dnu-filedrop-v1-';
const HUB_PREFIX = 'dnu-fd-hub-';
const TURN_STORAGE_KEY = 'dnu-fd-turn-v1';
const DIRECT_OPFS_THRESHOLD = 32 * 1024 * 1024;
const DIRECT_BLOCK_FALLBACK = 64 * 1024;
const RELAY_BLOCK_SIZE = 160 * 1024;
const BASE_STUN_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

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

export function getFileDropRoomParam() {
  const m = (window.location.hash || '').match(/[?&]room=([^&#]+)/i);
  if (!m) return '';
  try { return decodeURIComponent(m[1]).trim(); } catch { return m[1].trim(); }
}

const storageBadgeLabel = (mode) => {
  if (mode === 'source-file') return 'File gốc (Zero-RAM)';
  if (mode === 'opfs-worker') return 'OPFS Sync Worker (Siêu tốc)';
  if (mode === 'opfs') return 'OPFS Disk';
  return 'RAM';
};

const loadCustomTurn = () => {
  try {
    const raw = localStorage.getItem(TURN_STORAGE_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return obj?.urls ? obj : null;
  } catch {
    return null;
  }
};

const getActiveIceServers = () => {
  const custom = loadCustomTurn();
  if (custom?.urls) {
    const entry = { urls: custom.urls };
    if (custom.username) entry.username = custom.username;
    if (custom.credential) entry.credential = custom.credential;
    return [...BASE_STUN_SERVERS, entry];
  }
  return BASE_STUN_SERVERS;
};

async function shortRoomHash(input) {
  try {
    if (crypto?.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
      return Array.from(new Uint8Array(buf))
        .slice(0, 6)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // fallback below
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(4, '0')}`.slice(0, 12);
}

const isPrivateIpv4 = (ip) =>
  /^10\./.test(ip) ||
  /^127\./.test(ip) ||
  /^192\.168\./.test(ip) ||
  /^169\.254\./.test(ip) ||
  /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip) ||
  ip === '0.0.0.0';

const maskIpLabel = (ip) => {
  if (!ip) return '';
  if (ip.includes('.')) {
    const p = ip.split('.');
    return `${p[0]}.${p[1]}.*.*`;
  }
  return `${ip.split(':').slice(0, 3).join(':')}::`;
};

const normalizeIpPrefix = (ip) => {
  if (!ip) return '';
  if (ip.includes('.')) return ip.trim();
  const parts = ip.trim().toLowerCase().split(':').filter(Boolean);
  return parts.slice(0, 3).join(':');
};

/* Detect shared router Public IP via Cloudflare edge trace + WebRTC STUN + ipify (<150ms typical) */
function detectPublicNetworkIp() {
  return new Promise((resolve) => {
    let settled = false;
    let pc = null;
    let ipv6Candidate = '';
    let v6Timer = null;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;

    const finish = (ip) => {
      if (settled) return;
      settled = true;
      clearTimeout(v6Timer);
      try { pc?.close(); } catch { /* noop */ }
      try { ctrl?.abort(); } catch { /* noop */ }
      resolve(ip || '');
    };

    const noteIpv6 = (ip6) => {
      if (!ip6 || ipv6Candidate) return;
      ipv6Candidate = normalizeIpPrefix(ip6);
      if (!v6Timer) {
        v6Timer = setTimeout(() => finish(ipv6Candidate), 380);
      }
    };

    const timer = setTimeout(() => finish(ipv6Candidate), 1200);

    try {
      pc = new RTCPeerConnection({ iceServers: BASE_STUN_SERVERS });
      pc.createDataChannel('probe');
      pc.onicecandidate = (e) => {
        if (!e?.candidate?.candidate) return;
        const cand = e.candidate.candidate;
        if (!cand.includes('typ srflx')) return;
        const m4 = cand.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/);
        if (m4 && !isPrivateIpv4(m4[1])) {
          clearTimeout(timer);
          finish(m4[1]);
          return;
        }
        const m6 = cand.match(/\b([0-9a-f:]+:[0-9a-f:]+)\b/i);
        if (m6) noteIpv6(m6[1]);
      };
      pc.createOffer()
        .then((off) => pc?.setLocalDescription(off))
        .catch(() => {});
    } catch {
      // ignore if RTCPeerConnection is unavailable
    }

    fetch('https://www.cloudflare.com/cdn-cgi/trace', { signal: ctrl?.signal })
      .then((r) => (r.ok ? r.text() : ''))
      .then((txt) => {
        const m = txt.match(/^ip=(.+)$/m);
        const ip = m ? m[1].trim() : '';
        if (!ip) return;
        if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip) && !isPrivateIpv4(ip)) {
          clearTimeout(timer);
          finish(ip);
        } else if (ip.includes(':')) {
          noteIpv6(ip);
        }
      })
      .catch(() => {});

    fetch('https://api.ipify.org?format=json', { signal: ctrl?.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ip && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(d.ip) && !isPrivateIpv4(d.ip)) {
          clearTimeout(timer);
          finish(d.ip);
        }
      })
      .catch(() => {});
  });
}

const decodePeerPayload = async (raw) => {
  if (typeof raw === 'string') return JSON.parse(raw);
  if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
    const view = raw instanceof ArrayBuffer ? new Uint8Array(raw) : new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    return JSON.parse(new TextDecoder().decode(view));
  }
  if (typeof Blob !== 'undefined' && raw instanceof Blob) {
    return JSON.parse(await raw.text());
  }
  if (raw && typeof raw === 'object') return raw;
  return null;
};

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
        <span><i className="done" /> Đã xác thực &amp; Seed</span>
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
  const initialRoomParam = getFileDropRoomParam();
  const [tab, setTab] = useState(() => (tool?.mode === 'torrent' || initialSwarm.code ? 'torrent' : 'direct'));
  const [speedProfile, setSpeedProfile] = useState('max');

  const [myCode, setMyCode] = useState(() => {
    try { sessionStorage.removeItem('fd-code'); } catch { /* noop */ }
    return randCode();
  });
  const [myName] = useState(() => {
    try {
      const saved = localStorage.getItem('dnu-fd-name-v1');
      if (saved && saved.trim()) return saved.trim();
    } catch { /* noop */ }
    return `${ADJ[Math.floor(Math.random() * ADJ.length)]} ${NOUN[Math.floor(Math.random() * NOUN.length)]}`;
  });
  const [peerEpoch, setPeerEpoch] = useState(0);
  const [status, setStatus] = useState('connecting');
  const [peers, setPeers] = useState([]);
  const [joinInput, setJoinInput] = useState('');
  const [swarmJoinInput, setSwarmJoinInput] = useState('');
  const [transfers, setTransfers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [msgInput, setMsgInput] = useState('');
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState('');
  const [dragOver, setDragOver] = useState(null);
  const [directLargeTip, setDirectLargeTip] = useState(false);

  // Auto-Discovery & Room states
  const [roomMode, setRoomMode] = useState(() => (initialRoomParam ? 'custom' : 'wifi'));
  const [customRoomName, setCustomRoomName] = useState(() => initialRoomParam);
  const [roomInput, setRoomInput] = useState(() => initialRoomParam);
  const [roomInfo, setRoomInfo] = useState(null); // { hash, label, scope }
  const [discoveryState, setDiscoveryState] = useState('scanning'); // 'scanning' | 'hub' | 'joined' | 'none'
  const [discoveredPeers, setDiscoveredPeers] = useState([]); // [{ code, name, kind, status }]
  const [scanTick, setScanTick] = useState(0);
  const [showNetSettings, setShowNetSettings] = useState(false);
  const [turnForm, setTurnForm] = useState(() => loadCustomTurn() || { urls: '', username: '', credential: '' });

  // Torrent Swarm states
  const [opfsAvailable] = useState(() => isOpfsSupported());
  const [hashProgress, setHashProgress] = useState(null);
  const [swarms, setSwarms] = useState([]);
  const [availableTorrents, setAvailableTorrents] = useState([]);
  const [savedResumables, setSavedResumables] = useState(() => loadSavedSwarms());
  const [openQrId, setOpenQrId] = useState(null);
  const [swarmDropOver, setSwarmDropOver] = useState(false);

  // Mutable P2P & Swarm refs
  const peerRef = useRef(null);
  const connsRef = useRef({}); // peerId -> primary DataConnection
  const peerLanesRef = useRef(new Map()); // peerId -> DataConnection[]
  const peerMetaRef = useRef({}); // peerId -> {code, name, kind}
  const incomingRef = useRef({});
  const swarmsRef = useRef(new Map());
  const uploadQueuesRef = useRef(new Map()); // peerId -> [{infoHash, index}]
  const drainingLanesRef = useRef(new Set()); // laneKey
  const cancelKeysRef = useRef(new Set());
  const autoWantPeersRef = useRef(new Set());
  const ihFilterRef = useRef(initialSwarm.ihPrefix);
  const dirtyRef = useRef(false);
  const speedProfileRef = useRef(speedProfile);
  const tabRef = useRef(tab);
  const hubPeerRef = useRef(null);
  const lobbyConnRef = useRef(null);
  const hubProbeRef = useRef(null); // { hubId, onUnavailable }
  const dialingMapRef = useRef(new Map()); // peerId -> timestamp ms
  const autoTimersRef = useRef(new Map()); // code -> timeoutId
  const relayTimersRef = useRef(new Map()); // code -> timeoutId
  const connectTimersRef = useRef(new Map()); // code -> 10s fallback timeoutId
  const droppedAtRef = useRef(new Map()); // code -> ms timestamp when explicitly dropped
  const peerEpochRef = useRef(0);
  const announceRoomFnRef = useRef(null);
  const bcAnnounceFnRef = useRef(null);
  const mqttBusRef = useRef(null);
  const relayPoolRef = useRef(null);
  const [mqttOnline, setMqttOnline] = useState(false);
  const ecdhRef = useRef(null); // { privateKey, pubB64 }
  const peerPubKeysRef = useRef(new Map()); // code -> pubB64
  const peerAesKeysRef = useRef(new Map()); // code -> CryptoKey
  const relayQueuesRef = useRef(new Map()); // code -> Promise (outbound TX)
  const relayRxQueuesRef = useRef(new Map()); // code -> Promise (inbound RX)
  const relayPktCounterRef = useRef(new Map()); // code -> number
  const earlyChunksRef = useRef(new Map()); // transferId -> array of early offset frames
  const directAckHandlersRef = useRef(new Map()); // transferId -> fn(ackMsg)
  const handleIncomingRelayBinRef = useRef(null);
  const directProgressTsRef = useRef(new Map()); // transferId -> timestamp
  const peerLastSeenRef = useRef(new Map()); // code -> timestamp
  const subscribedWillsRef = useRef(new Set()); // peer codes with active LWT subscription
  const discoveredPeersRef = useRef([]);
  discoveredPeersRef.current = discoveredPeers;
  const roomHashRef = useRef('');
  const bcRef = useRef(null);
  const myCodeRef = useRef(myCode);
  myCodeRef.current = myCode;
  const myNameRef = useRef(myName);
  myNameRef.current = myName;

  const subscribePeerWill = useCallback((peerCode) => {
    const clean = (peerCode || '').trim().toUpperCase();
    if (!clean || clean === myCodeRef.current || subscribedWillsRef.current.has(clean)) return;
    subscribedWillsRef.current.add(clean);
    mqttBusRef.current?.subscribe(`dnu/fd/v2/will/${clean}`);
  }, []);

  const dropPeerByCode = useCallback((rawCode) => {
    const code = extractSixCode(rawCode) || String(rawCode || '').trim().toUpperCase();
    if (!code || code === myCodeRef.current) return;
    const peerId = PREFIX + code;

    droppedAtRef.current.set(code, Date.now());
    const aTid = autoTimersRef.current.get(code);
    if (aTid) {
      clearTimeout(aTid);
      autoTimersRef.current.delete(code);
    }
    const rTid = relayTimersRef.current.get(code);
    if (rTid) {
      clearTimeout(rTid);
      relayTimersRef.current.delete(code);
    }
    const cTid = connectTimersRef.current.get(code);
    if (cTid) {
      clearTimeout(cTid);
      connectTimersRef.current.delete(code);
    }
    dialingMapRef.current.delete(peerId);
    peerLastSeenRef.current.delete(code);
    peerPubKeysRef.current.delete(code);
    peerAesKeysRef.current.delete(code);
    relayQueuesRef.current.delete(code);
    relayRxQueuesRef.current.delete(code);
    relayPktCounterRef.current.delete(code);
    if (subscribedWillsRef.current.has(code)) {
      subscribedWillsRef.current.delete(code);
      mqttBusRef.current?.unsubscribe(`dnu/fd/v2/will/${code}`);
    }

    const pConns = peerRef.current?.connections?.[peerId];
    if (Array.isArray(pConns)) {
      for (const c of [...pConns]) {
        try {
          if (c?.peerConnection) c.peerConnection.ondatachannel = null;
          c?.close?.();
        } catch { /* noop */ }
      }
    }
    const lanes = peerLanesRef.current.get(peerId) || [];
    for (const c of [...lanes]) {
      try {
        if (c?.peerConnection) c.peerConnection.ondatachannel = null;
        c?.close?.();
      } catch { /* noop */ }
    }
    peerLanesRef.current.delete(peerId);
    const primary = connsRef.current[peerId];
    if (primary) {
      try {
        if (primary?.peerConnection) primary.peerConnection.ondatachannel = null;
        primary.close?.();
      } catch { /* noop */ }
      delete connsRef.current[peerId];
    }
    delete peerMetaRef.current[peerId];
    uploadQueuesRef.current.delete(peerId);

    setPeers((list) => list.filter((p) => p.id !== peerId && p.code !== code));
    setDiscoveredPeers((prev) => prev.filter((d) => d.code !== code));
    setAvailableTorrents((list) => list.filter((a) => a.peerId !== peerId && a.senderCode !== code));

    for (const s of swarmsRef.current.values()) {
      s.peerBitfields.delete(peerId);
      for (const [idx, entry] of s.inFlight.entries()) {
        entry.peers.delete(peerId);
        if (entry.peers.size === 0) s.inFlight.delete(idx);
      }
    }
    dirtyRef.current = true;
  }, []);

  const dropPeerByCodeRef = useRef(dropPeerByCode);
  dropPeerByCodeRef.current = dropPeerByCode;

  const releaseSession = useCallback(({ regenerate = false, broadcastBye = true } = {}) => {
    const oldCode = myCodeRef.current;
    const roomHash = roomHashRef.current;

    if (broadcastBye && oldCode) {
      if (bcRef.current && roomHash) {
        try { bcRef.current.postMessage({ type: 'tab-bye', roomHash, code: oldCode }); } catch { /* noop */ }
      }
      const byeMsgs = [
        { topic: `dnu/fd/v2/will/${oldCode}`, payload: JSON.stringify({ type: 'bye', code: oldCode }) }
      ];
      if (roomHash) {
        byeMsgs.push({ topic: `dnu/fd/v2/room/${roomHash}`, payload: JSON.stringify({ type: 'bye', code: oldCode }) });
      }
      const notifiedCodes = new Set();
      for (const pid of Object.keys(connsRef.current)) {
        const c = pid.replace(PREFIX, '');
        if (c && c !== oldCode && !notifiedCodes.has(c)) {
          notifiedCodes.add(c);
          byeMsgs.push({ topic: `dnu/fd/v2/inbox/direct/${c}`, payload: JSON.stringify({ type: 'bye', from: oldCode, code: oldCode }) });
        }
      }
      for (const d of discoveredPeersRef.current) {
        if (d?.code && d.code !== oldCode && !notifiedCodes.has(d.code)) {
          notifiedCodes.add(d.code);
          byeMsgs.push({ topic: `dnu/fd/v2/inbox/direct/${d.code}`, payload: JSON.stringify({ type: 'bye', from: oldCode, code: oldCode }) });
        }
      }
      if (mqttBusRef.current) {
        mqttBusRef.current.close(byeMsgs);
        mqttBusRef.current = null;
      }
    } else if (mqttBusRef.current) {
      mqttBusRef.current.close();
      mqttBusRef.current = null;
    }

    for (const c of Object.values(connsRef.current)) {
      try {
        if (c?.peerConnection) c.peerConnection.ondatachannel = null;
        c?.close?.();
      } catch { /* noop */ }
    }
    connsRef.current = {};
    for (const lanes of peerLanesRef.current.values()) {
      for (const c of [...lanes]) {
        try {
          if (c?.peerConnection) c.peerConnection.ondatachannel = null;
          c?.close?.();
        } catch { /* noop */ }
      }
    }
    peerLanesRef.current.clear();

    if (lobbyConnRef.current) {
      try { lobbyConnRef.current.close(); } catch { /* noop */ }
      lobbyConnRef.current = null;
    }
    if (hubPeerRef.current) {
      try { hubPeerRef.current.destroy(); } catch { /* noop */ }
      hubPeerRef.current = null;
    }
    if (peerRef.current) {
      try {
        const allMap = peerRef.current.connections || {};
        for (const list of Object.values(allMap)) {
          if (Array.isArray(list)) {
            for (const c of [...list]) {
              if (c?.peerConnection) c.peerConnection.ondatachannel = null;
            }
          }
        }
        peerRef.current.destroy();
      } catch { /* noop */ }
      peerRef.current = null;
    }
    if (relayPoolRef.current) {
      try { relayPoolRef.current.close(); } catch { /* noop */ }
      relayPoolRef.current = null;
    }

    if (regenerate) {
      peerEpochRef.current += 1;
      for (const tid of autoTimersRef.current.values()) clearTimeout(tid);
      autoTimersRef.current.clear();
      for (const tid of relayTimersRef.current.values()) clearTimeout(tid);
      relayTimersRef.current.clear();
      for (const tid of connectTimersRef.current.values()) clearTimeout(tid);
      connectTimersRef.current.clear();
      droppedAtRef.current.clear();
      dialingMapRef.current.clear();
      peerMetaRef.current = {};
      uploadQueuesRef.current.clear();
      peerPubKeysRef.current.clear();
      peerAesKeysRef.current.clear();
      relayQueuesRef.current.clear();
      relayRxQueuesRef.current.clear();
      relayPktCounterRef.current.clear();
      earlyChunksRef.current.clear();
      directAckHandlersRef.current.clear();
      peerLastSeenRef.current.clear();
      subscribedWillsRef.current.clear();
      setMqttOnline(false);
      setStatus('connecting');
      setPeers([]);
      setDiscoveredPeers([]);
      setAvailableTorrents([]);

      ecdhRef.current = null;
      const fresh = randCode();
      myCodeRef.current = fresh;
      setMyCode(fresh);
      onNotify?.(`Đã giải phóng mã ${oldCode} và tạo phiên mới (${fresh})`);
      createSessionEcdh().then((pair) => {
        if (pair) ecdhRef.current = pair;
        setPeerEpoch((n) => n + 1);
      });
    }
  }, [onNotify]);

  const releaseSessionRef = useRef(releaseSession);
  releaseSessionRef.current = releaseSession;

  useEffect(() => {
    createSessionEcdh().then((pair) => {
      if (pair) ecdhRef.current = pair;
    });
    const onHardLeave = () => {
      releaseSessionRef.current?.({ regenerate: false, broadcastBye: true });
    };
    const onPageShow = (ev) => {
      if (ev?.persisted && (!peerRef.current || peerRef.current.destroyed)) {
        releaseSessionRef.current?.({ regenerate: true, broadcastBye: false });
      }
    };
    window.addEventListener('beforeunload', onHardLeave);
    window.addEventListener('pagehide', onHardLeave);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('beforeunload', onHardLeave);
      window.removeEventListener('pagehide', onHardLeave);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, []);

  useEffect(() => {
    speedProfileRef.current = speedProfile;
  }, [speedProfile]);

  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  const shareLink = `${window.location.origin}${window.location.pathname}#/tool/filedrop-share?join=${myCode}${
    roomMode === 'custom' && customRoomName ? `&room=${encodeURIComponent(customRoomName)}` : ''
  }`;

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

  /* ---------------- Raw Transport Primitives ---------------- */
  const sendControl = useCallback((connOrPeerId, obj) => {
    const conn = typeof connOrPeerId === 'string' ? connsRef.current[connOrPeerId] : connOrPeerId;
    if (!conn?.open) return false;
    const payload = JSON.stringify(obj);
    try {
      if (conn.isRelay && typeof conn.sendQueued === 'function') {
        conn.sendQueued(payload);
        return true;
      }
      const dc = conn.dataChannel;
      if (dc && dc.readyState === 'open') {
        dc.send(payload);
      } else {
        conn.send(payload);
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  const sendRawBinary = useCallback(async (conn, u8) => {
    if (!conn?.open) return false;
    if (conn.isRelay && typeof conn.sendQueued === 'function') {
      return await conn.sendQueued(u8);
    }
    const dc = conn.dataChannel;
    if (dc && dc.bufferedAmount >= 8 * 1024 * 1024) {
      await waitForChannelDrain(dc, 8 * 1024 * 1024, 2 * 1024 * 1024);
    }
    if (!conn.open) return false;
    try {
      if (dc && dc.readyState === 'open') {
        dc.send(u8);
      } else {
        conn.send(u8);
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  /* ---------------- Swarm UI Snapshot Sync ---------------- */
  const syncSwarmsUI = useCallback(() => {
    const out = [];
    for (const s of swarmsRef.current.values()) {
      const donePieces = countPieces(s.have, s.meta.pieceCount);
      const isComplete = donePieces >= s.meta.pieceCount;
      const doneBytes = isComplete ? s.meta.size : Math.min(s.meta.size, donePieces * s.meta.pieceSize);
      const remaining = Math.max(0, s.meta.size - doneBytes);
      const peerList = [];
      let totalLanes = 0;
      let bestBlock = 0;

      for (const [peerId, bf] of s.peerBitfields.entries()) {
        const pm = peerMetaRef.current[peerId] || { code: peerId.replace(PREFIX, ''), name: 'Peer' };
        const pDone = countPieces(bf, s.meta.pieceCount);
        const lanes = (peerLanesRef.current.get(peerId) || []).filter((c) => c.open);
        totalLanes += lanes.length;
        if (lanes[0]) {
          bestBlock = Math.max(bestBlock, getSafeBlockSize(lanes[0]));
        }
        peerList.push({
          id: peerId,
          code: pm.code,
          name: pm.name,
          pct: Math.round((pDone / s.meta.pieceCount) * 100),
          isSeeder: pDone >= s.meta.pieceCount,
          lanes: lanes.length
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
        peakDlSpeed: s.peakDlSpeed,
        ulSpeed: s.ulSpeed,
        eta: isComplete ? 0 : fmtEta(s.dlSpeed > 0 ? remaining / s.dlSpeed : 0),
        uploadedTotal: s.uploadedTotal,
        hashFails: s.hashFails,
        endgame: s.endgame,
        totalLanes,
        blockSize: bestBlock || DIRECT_BLOCK_FALLBACK,
        haveB64: bitfieldToBase64(s.have),
        inFlightList: Array.from(s.inFlight.keys()),
        peerList
      });
    }
    setSwarms(out);
    dirtyRef.current = false;
  }, []);

  /* ---------------- Rarest-First + Fastest-Peer + Endgame Scheduler ---------------- */
  const scheduleSwarm = useCallback((infoHash) => {
    const s = swarmsRef.current.get(infoHash);
    if (!s || s.paused) return;
    const haveCount = countPieces(s.have, s.meta.pieceCount);
    if (haveCount >= s.meta.pieceCount) return;

    const prof = SPEED_PROFILES[speedProfileRef.current] || SPEED_PROFILES.max;
    const inFlightSet = new Set(s.inFlight.keys());
    const remainingCount = s.meta.pieceCount - haveCount - s.verifying.size;

    const openPeerIds = Object.keys(connsRef.current).filter(
      (pid) => connsRef.current[pid]?.open && s.peerBitfields.has(pid)
    );
    if (openPeerIds.length === 0) return;

    s.endgame = remainingCount > 0 && remainingCount <= 3 && openPeerIds.length >= 2;

    // Sort fastest peers first
    openPeerIds.sort((a, b) => (s.peerDlRates.get(b) || 0) - (s.peerDlRates.get(a) || 0));

    let totalInFlight = s.inFlight.size;
    const peerCounts = new Map();
    for (const entry of s.inFlight.values()) {
      for (const pid of entry.peers) {
        peerCounts.set(pid, (peerCounts.get(pid) || 0) + 1);
      }
    }

    for (const peerId of openPeerIds) {
      let pCount = peerCounts.get(peerId) || 0;
      const batch = [];
      while ((totalInFlight < prof.maxTotal || s.endgame) && pCount < prof.maxPerPeer) {
        let idx = selectNextPiece({
          pieceCount: s.meta.pieceCount,
          have: s.have,
          inFlightSet,
          verifyingSet: s.verifying,
          peerBitfields: s.peerBitfields,
          targetPeerId: peerId,
          allowInFlight: false
        });
        let isEndgameDup = false;
        if (idx === -1 && s.endgame) {
          idx = selectNextPiece({
            pieceCount: s.meta.pieceCount,
            have: s.have,
            inFlightSet,
            verifyingSet: s.verifying,
            peerBitfields: s.peerBitfields,
            targetPeerId: peerId,
            allowInFlight: true
          });
          if (idx !== -1 && s.inFlight.get(idx)?.peers.has(peerId)) {
            idx = -1;
          } else if (idx !== -1) {
            isEndgameDup = true;
          }
        }
        if (idx === -1) break;

        inFlightSet.add(idx);
        const existing = s.inFlight.get(idx);
        if (isEndgameDup && existing) {
          existing.peers.add(peerId);
        } else {
          s.inFlight.set(idx, {
            peerId,
            peers: new Set([peerId]),
            buf: null,
            total: 0,
            received: 0,
            updatedAt: Date.now()
          });
          totalInFlight++;
        }
        pCount++;
        batch.push(idx);
      }

      if (batch.length > 0) {
        if (!sendControl(peerId, { type: 't-req-batch', infoHash, indices: batch })) {
          for (const idx of batch) {
            const entry = s.inFlight.get(idx);
            if (entry) {
              entry.peers.delete(peerId);
              if (entry.peers.size === 0) s.inFlight.delete(idx);
            }
          }
        }
      }
      if (!s.endgame && totalInFlight >= prof.maxTotal) break;
    }
    dirtyRef.current = true;
  }, [sendControl]);

  const getOrDeriveAesKey = useCallback(async (peerCode) => {
    const existing = peerAesKeysRef.current.get(peerCode);
    if (existing) return existing;
    const pub = peerPubKeysRef.current.get(peerCode);
    if (!pub || !ecdhRef.current?.privateKey) return null;
    const key = await derivePairAesKey(ecdhRef.current.privateKey, pub);
    if (key) peerAesKeysRef.current.set(peerCode, key);
    return key;
  }, []);

  const ensureRelayPool = useCallback(() => {
    const codeNow = myCodeRef.current;
    if (!relayPoolRef.current || relayPoolRef.current.closed || relayPoolRef.current.code !== codeNow) {
      if (relayPoolRef.current) {
        try { relayPoolRef.current.close(); } catch { /* noop */ }
      }
      relayPoolRef.current = new RelayDataPool({
        code: codeNow,
        onBinaryPacket: (pktCopy) => handleIncomingRelayBinRef.current?.(pktCopy)
      });
    }
    relayPoolRef.current.ensureStarted();
    return relayPoolRef.current;
  }, []);

  /* ---------------- Multi-Lane Upload Striping + Prefetch ---------------- */
  const drainLaneQueue = useCallback(async (conn) => {
    const peerId = conn.peer;
    const laneKey = `${peerId}:${conn.label || conn.connectionId || 'main'}`;
    if (drainingLanesRef.current.has(laneKey)) return;
    drainingLanesRef.current.add(laneKey);

    let prefetched = null; // { infoHash, index, promise }
    try {
      const queue = uploadQueuesRef.current.get(peerId) || [];
      while (queue.length > 0 && conn.open) {
        const job = queue.shift();
        const s = swarmsRef.current.get(job.infoHash);
        if (!s || s.paused || !hasPiece(s.have, job.index)) {
          if (prefetched && prefetched.infoHash === job.infoHash && prefetched.index === job.index) {
            prefetched = null;
          }
          continue;
        }

        const key = `${peerId}|${job.infoHash}|${job.index}`;
        cancelKeysRef.current.delete(key);

        let fullBuf;
        try {
          if (prefetched && prefetched.infoHash === job.infoHash && prefetched.index === job.index) {
            fullBuf = await prefetched.promise;
            prefetched = null;
          } else {
            fullBuf = await s.store.readPiece(job.index, s.meta.size);
          }
        } catch {
          prefetched = null;
          continue;
        }

        // Prefetch next queued piece while streaming this piece over WebRTC
        const nextJob = queue[0];
        if (nextJob && !prefetched) {
          const ns = swarmsRef.current.get(nextJob.infoHash);
          if (ns && !ns.paused && hasPiece(ns.have, nextJob.index)) {
            prefetched = {
              infoHash: nextJob.infoHash,
              index: nextJob.index,
              promise: ns.store.readPiece(nextJob.index, ns.meta.size).catch(() => null)
            };
          }
        }

        const total = fullBuf.byteLength;
        const blockSize = conn.isRelay ? RELAY_BLOCK_SIZE : getSafeBlockSize(conn);
        const fullView = new Uint8Array(fullBuf);
        const peerCode = peerId.replace(PREFIX, '');
        let offset = 0;
        let blkSeq = 0;

        if (conn.isRelay && typeof conn.sendPoolFrame === 'function') {
          const aes = await getOrDeriveAesKey(peerCode);
          const inflightEnc = [];
          while (offset < total && conn.open && !s.paused && !cancelKeysRef.current.has(key)) {
            const end = Math.min(total, offset + blockSize);
            const slice = fullView.subarray(offset, end);
            const frame = encodeBlockFrame(job.infoHash, job.index, offset, total, slice);
            const seqNow = blkSeq++;
            const len = end - offset;
            offset = end;

            const p = encodeBinaryRelayFrame(myCodeRef.current, aes, frame).then(async (bin) => {
              await conn.sendPoolFrame(seqNow, bin);
              s.ulWindow += len;
              s.uploadedTotal += len;
              dirtyRef.current = true;
            });
            inflightEnc.push(p);
            if (inflightEnc.length >= 6) {
              await Promise.all(inflightEnc.splice(0, inflightEnc.length));
            }
          }
          if (inflightEnc.length > 0) await Promise.all(inflightEnc);
        } else {
          while (offset < total && conn.open && !s.paused && !cancelKeysRef.current.has(key)) {
            const end = Math.min(total, offset + blockSize);
            const frame = encodeBlockFrame(job.infoHash, job.index, offset, total, fullView.subarray(offset, end));
            const ok = await sendRawBinary(conn, frame);
            if (!ok) break;

            const len = end - offset;
            offset = end;
            s.ulWindow += len;
            s.uploadedTotal += len;
            dirtyRef.current = true;
          }
        }
      }
    } finally {
      drainingLanesRef.current.delete(laneKey);
    }
  }, [getOrDeriveAesKey, sendRawBinary]);

  const drainAllPeerLanes = useCallback((peerId) => {
    const lanes = peerLanesRef.current.get(peerId) || [];
    let launched = 0;
    for (const lane of lanes) {
      if (lane.open) {
        drainLaneQueue(lane);
        launched++;
      }
    }
    if (launched === 0 && connsRef.current[peerId]?.open) {
      drainLaneQueue(connsRef.current[peerId]);
    }
  }, [drainLaneQueue]);

  /* ---------------- Peer & Multi-Lane Connection Manager ---------------- */
  const wireConnRef = useRef(null);

  const ensurePeerLanes = useCallback((peerId, desiredLanes) => {
    const p = peerRef.current;
    if (!p || p.destroyed || !p.open) return;
    const remoteCode = peerId.replace(PREFIX, '');
    if (myCodeRef.current >= remoteCode) return; // Deterministic initiator avoids duplicate crossed lanes

    const openList = peerLanesRef.current.get(peerId) || [];
    const peerList = Array.isArray(p.connections?.[peerId]) ? p.connections[peerId] : [];
    const haveLabels = new Set([
      ...openList.map((c) => c?.label),
      ...peerList.map((c) => c?.label)
    ]);
    for (let k = 1; k < desiredLanes; k++) {
      const label = `dt-lane-${k}`;
      if (!haveLabels.has(label)) {
        try {
          const laneConn = p.connect(peerId, {
            label,
            serialization: 'raw',
            reliable: true
          });
          if (laneConn) wireConnRef.current?.(laneConn);
        } catch { /* noop */ }
      }
    }
  }, []);

  const changeSpeedProfile = useCallback((profileId) => {
    const prof = SPEED_PROFILES[profileId] || SPEED_PROFILES.max;
    setSpeedProfile(profileId);
    speedProfileRef.current = profileId;
    for (const [peerId, conn] of Object.entries(connsRef.current)) {
      if (!conn?.open || conn.isRelay) continue;
      const remoteCode = peerId.replace(PREFIX, '');
      if (myCode < remoteCode) {
        ensurePeerLanes(peerId, prof.lanes);
      } else {
        sendControl(conn, { type: 't-want-lanes', lanes: prof.lanes });
      }
    }
    for (const s of swarmsRef.current.values()) {
      scheduleSwarm(s.meta.infoHash);
    }
    syncSwarmsUI();
    onNotify?.(`Đã chuyển chế độ ${prof.label}`);
  }, [ensurePeerLanes, myCode, onNotify, scheduleSwarm, sendControl, syncSwarmsUI]);

  const activateRelayConn = useCallback((peerCode, metaHint = null) => {
    if (!peerCode || peerCode === myCodeRef.current) return null;
    if (!mqttBusRef.current?.connected) return null;
    const peerId = PREFIX + peerCode;
    const cur = connsRef.current[peerId];
    if (cur?.open) return cur;

    subscribePeerWill(peerCode);
    peerLastSeenRef.current.set(peerCode, Date.now());
    const pool = ensureRelayPool();

    const relayConn = {
      peer: peerId,
      label: 'dt-relay',
      isRelay: true,
      open: true,
      sendPoolFrame: async (seqHint, binFrame) => {
        if (!relayConn.open) return false;
        const p = ensureRelayPool();
        await p.waitForPoolDrain(512 * 1024);
        if (!relayConn.open) return false;
        return p.publishFrame(peerCode, seqHint, binFrame, (fallbackBin) => {
          const bus = mqttBusRef.current;
          return bus?.connected ? bus.publish(`dnu/fd/v2/inbox/direct/${peerCode}`, fallbackBin) : false;
        });
      },
      sendQueued: (payloadOrU8) => {
        const isBin = payloadOrU8 instanceof Uint8Array;
        const rawBytes = isBin ? payloadOrU8 : new TextEncoder().encode(String(payloadOrU8));
        const prev = relayQueuesRef.current.get(peerCode) || Promise.resolve();
        const next = prev.then(async () => {
          const bus = mqttBusRef.current;
          if (!relayConn.open || !bus?.connected) return false;
          if (bus.getBufferedAmount() >= 768 * 1024) {
            await bus.waitForDrain(768 * 1024, 256 * 1024);
          }
          if (!relayConn.open || !bus?.connected) return false;
          const aes = await getOrDeriveAesKey(peerCode);
          const binFrame = await encodeBinaryRelayFrame(myCodeRef.current, aes, rawBytes);
          const ok = bus.publish(`dnu/fd/v2/inbox/direct/${peerCode}`, binFrame);
          if (isBin) {
            const cnt = (relayPktCounterRef.current.get(peerCode) || 0) + 1;
            relayPktCounterRef.current.set(peerCode, cnt);
            if (cnt % 8 === 0) {
              await new Promise((r) => setTimeout(r, 0));
            }
          }
          return ok;
        }).catch(() => false);
        relayQueuesRef.current.set(peerCode, next);
        return next;
      },
      close: () => {
        relayConn.open = false;
      }
    };

    void pool;
    connsRef.current[peerId] = relayConn;
    const existingMeta = peerMetaRef.current[peerId];
    const resolvedName = metaHint?.name || existingMeta?.name || 'Thiết bị';
    const resolvedKind = metaHint?.kind || existingMeta?.kind || 'desktop';
    peerMetaRef.current[peerId] = { code: peerCode, name: resolvedName, kind: resolvedKind, via: 'relay' };

    setDiscoveredPeers((prev) =>
      prev.map((d) => (d.code === peerCode ? { ...d, status: 'connected' } : d))
    );
    setPeers((list) => [
      ...list.filter((p) => p.id !== peerId),
      { id: peerId, code: peerCode, name: resolvedName, kind: resolvedKind, via: 'relay' }
    ]);

    sendControl(relayConn, { type: 'hello', name: myNameRef.current, kind: deviceKind() });
    for (const s of swarmsRef.current.values()) {
      const haveCnt = countPieces(s.have, s.meta.pieceCount);
      sendControl(relayConn, {
        type: 't-announce',
        infoHash: s.meta.infoHash,
        name: s.meta.name,
        size: s.meta.size,
        pieceSize: s.meta.pieceSize,
        pieceCount: s.meta.pieceCount,
        senderCode: myCodeRef.current,
        senderName: myNameRef.current,
        haveCount: haveCnt
      });
      if (haveCnt > 0) {
        sendControl(relayConn, {
          type: 't-bitfield',
          infoHash: s.meta.infoHash,
          bitfieldB64: bitfieldToBase64(s.have),
          senderCode: myCodeRef.current
        });
      }
    }
    return relayConn;
  }, [ensureRelayPool, getOrDeriveAesKey, sendControl, subscribePeerWill]);

  const activateRelayConnRef = useRef(activateRelayConn);
  activateRelayConnRef.current = activateRelayConn;

  const connectTo = useCallback((rawCode, autoDownloadFromPeer = false, opts = {}) => {
    const { silent = false, force = false } = opts || {};
    const clean = extractSixCode(rawCode);
    if (!clean) {
      if (!silent) onNotify?.('Mã thiết bị gồm 6 ký tự hoặc dán link FileDrop (VD: K7Q2MX)');
      return;
    }
    if (!peerRef.current?.open && !mqttBusRef.current?.connected) {
      if (!silent) onNotify?.('Đang kết nối máy chủ bắt tay, vui lòng thử lại sau 1 giây...');
      return;
    }
    if (clean === myCodeRef.current) {
      if (!silent) onNotify?.('Đây là mã của chính bạn');
      return;
    }
    const id = PREFIX + clean;
    if (autoDownloadFromPeer) autoWantPeersRef.current.add(id);

    // Pre-exchange ECDH key & subscribe LWT will immediately if MQTT WSS is online
    if (mqttBusRef.current?.connected) {
      subscribePeerWill(clean);
      mqttBusRef.current.publish(
        `dnu/fd/v2/inbox/direct/${clean}`,
        JSON.stringify({
          type: 'relay-syn',
          from: myCodeRef.current,
          name: myNameRef.current,
          kind: deviceKind(),
          pk: ecdhRef.current?.pubB64 || ''
        })
      );
    }

    const curConn = connsRef.current[id];
    if (curConn?.open && !curConn.isRelay) {
      if (autoDownloadFromPeer) {
        for (const avail of availableTorrents) {
          if (avail.peerId === id && !swarmsRef.current.has(avail.infoHash)) {
            sendControl(curConn, { type: 't-meta-req', infoHash: avail.infoHash });
          }
        }
      }
      return;
    }

    const now = Date.now();
    const lastDial = dialingMapRef.current.get(id) || 0;
    if (!force && now - lastDial < 2800) return;
    dialingMapRef.current.set(id, now);
    if (!silent) droppedAtRef.current.delete(clean);
    const dialEpoch = peerEpochRef.current;
    const isStaleDial = () =>
      peerEpochRef.current !== dialEpoch || (droppedAtRef.current.get(clean) || 0) >= now;

    if (!curConn?.open && !isStaleDial()) {
      setDiscoveredPeers((prev) =>
        prev.map((d) => (d.code === clean ? { ...d, status: 'connecting' } : d))
      );
    }

    const dialPeerJs = (triesLeft = 10) => {
      if (isStaleDial()) return;
      if (connsRef.current[id]?.open && !connsRef.current[id]?.isRelay) return;
      const p = peerRef.current;
      if (!p || p.destroyed) return;
      if (!p.open) {
        if (triesLeft > 0) {
          setTimeout(() => dialPeerJs(triesLeft - 1), 160);
        }
        return;
      }

      let conn;
      try {
        conn = p.connect(id, {
          label: 'dt-main',
          serialization: 'raw',
          reliable: true,
          metadata: { code: myCodeRef.current, name: myName, kind: deviceKind() }
        });
      } catch {
        dialingMapRef.current.delete(id);
        if (!isStaleDial() && mqttBusRef.current?.connected) activateRelayConnRef.current?.(clean);
        return;
      }

      wireConnRef.current?.(conn);

      const checkPc = () => {
        if (isStaleDial()) return;
        const pc = conn.peerConnection;
        if (!pc) return;
        pc.addEventListener('iceconnectionstatechange', () => {
          if (isStaleDial()) return;
          if (pc.iceConnectionState === 'failed') {
            dialingMapRef.current.delete(id);
            const cNow = connsRef.current[id];
            if ((!cNow || !cNow.open) && mqttBusRef.current?.connected) {
              activateRelayConnRef.current?.(clean);
            } else if (!cNow?.open) {
              setDiscoveredPeers((prev) =>
                prev.map((d) => (d.code === clean ? { ...d, status: 'retry' } : d))
              );
            }
          }
        });
      };
      setTimeout(checkPc, 80);
    };

    dialPeerJs();

    // Allow 2.8s for direct P2P WebRTC ICE/DTLS before auto-promoting to 6-pipe Relay E2E (upgrades seamlessly if WebRTC opens later)
    const prevRt = relayTimersRef.current.get(clean);
    if (prevRt) clearTimeout(prevRt);
    const rt = setTimeout(() => {
      relayTimersRef.current.delete(clean);
      if (isStaleDial()) return;
      const cNow = connsRef.current[id];
      if ((!cNow || !cNow.open) && mqttBusRef.current?.connected) {
        activateRelayConnRef.current?.(clean);
      }
    }, 2800);
    relayTimersRef.current.set(clean, rt);

    const prevCt = connectTimersRef.current.get(clean);
    if (prevCt) clearTimeout(prevCt);
    const ct = setTimeout(() => {
      connectTimersRef.current.delete(clean);
      if (isStaleDial()) return;
      if (!connsRef.current[id]?.open) {
        dialingMapRef.current.delete(id);
        if (mqttBusRef.current?.connected) {
          activateRelayConnRef.current?.(clean);
        } else {
          setDiscoveredPeers((prev) =>
            prev.map((d) => (d.code === clean ? { ...d, status: 'retry' } : d))
          );
          if (!silent) {
            onNotify?.(`Không kết nối được tới ${clean}. Kiểm tra 2 máy cùng Wi-Fi hoặc dùng Phòng chung / cấu hình TURN.`);
          }
        }
      }
    }, 10000);
    connectTimersRef.current.set(clean, ct);
  }, [availableTorrents, myName, onNotify, sendControl, subscribePeerWill]);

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
      verifying: new Set(),
      peerBitfields: new Map(),
      peerDlRates: new Map(),
      peerDlWindow: new Map(),
      knownSeeders: new Set([myCode, ...seeders]),
      paused: false,
      endgame: false,
      dlWindow: 0,
      ulWindow: 0,
      dlSpeed: 0,
      peakDlSpeed: 0,
      ulSpeed: 0,
      uploadedTotal: 0,
      hashFails: 0
    };
    swarmsRef.current.set(meta.infoHash, runtime);
    setAvailableTorrents((list) => list.filter((a) => a.infoHash !== meta.infoHash));
    saveSwarmProgress(meta, have, Array.from(runtime.knownSeeders));
    setSavedResumables(loadSavedSwarms());

    const prof = SPEED_PROFILES[speedProfileRef.current] || SPEED_PROFILES.max;
    const bfB64 = bitfieldToBase64(have);
    const haveCount = countPieces(have, meta.pieceCount);
    for (const [pid, conn] of Object.entries(connsRef.current)) {
      if (!conn?.open) continue;
      if (!conn.isRelay) {
        if (myCode < pid.replace(PREFIX, '')) {
          ensurePeerLanes(pid, prof.lanes);
        } else {
          sendControl(conn, { type: 't-want-lanes', lanes: prof.lanes });
        }
      }
      sendControl(conn, {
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
        sendControl(conn, {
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
  }, [ensurePeerLanes, myCode, myName, scheduleSwarm, sendControl, syncSwarmsUI]);

  /* ---------------- Finalize & ACK Direct File Transfer ---------------- */
  const flushEntryAck = useCallback((id) => {
    const entry = incomingRef.current[id];
    if (!entry) return;
    if (entry.ackTimer) {
      clearTimeout(entry.ackTimer);
      entry.ackTimer = null;
    }
    if (entry.ackBatch && entry.ackBatch.length > 0) {
      const seqs = entry.ackBatch.splice(0, entry.ackBatch.length);
      sendControl(connsRef.current[entry.peerId] || entry.peerId, { type: 'file-ack', id, seqs });
    }
  }, [sendControl]);

  const finalizeIncomingTransfer = useCallback(async (id) => {
    const entry = incomingRef.current[id];
    if (!entry || entry.finalized) return;
    entry.finalized = true;
    if (entry.ackTimer) {
      clearTimeout(entry.ackTimer);
      entry.ackTimer = null;
    }
    if (entry.isRelay) {
      const seqs = entry.ackBatch ? entry.ackBatch.splice(0) : [];
      sendControl(connsRef.current[entry.peerId] || entry.peerId, { type: 'file-ack', id, seqs, complete: true });
    }
    if (entry.writeChain) await entry.writeChain;
    const mime = entry.meta.mime || 'application/octet-stream';
    const fileOrBlob = entry.store
      ? await entry.store.exportFile(entry.meta.name, mime)
      : entry.ramBuf
      ? new Blob([entry.ramBuf], { type: mime })
      : new Blob(entry.chunks, { type: mime });
    const totalSecs = Math.max(0.001, (performance.now() - entry.start) / 1000);
    patchTransfer(id, {
      done: entry.meta.size,
      speed: entry.meta.size / totalSecs,
      url: URL.createObjectURL(fileOrBlob)
    });
    directProgressTsRef.current.delete(id);
    earlyChunksRef.current.delete(id);
    delete incomingRef.current[id];
    onNotify?.(`Đã nhận "${entry.meta.name}"`);
  }, [onNotify, sendControl]);

  /* ---------------- Shared Binary Chunk Completion Handler ---------------- */
  const handleBinaryPayload = useCallback(async (conn, frame) => {
    const peerCode = conn?.peer ? conn.peer.replace(PREFIX, '') : '';
    if (peerCode) peerLastSeenRef.current.set(peerCode, Date.now());

    if (frame.kind === 'file-offset') {
      const entry = incomingRef.current[frame.id];
      if (!entry) {
        const queue = earlyChunksRef.current.get(frame.id) || [];
        if (queue.length < 256) {
          queue.push({ conn, frame: { ...frame, chunk: new Uint8Array(frame.chunk) } });
          earlyChunksRef.current.set(frame.id, queue);
        }
        return;
      }
      if (entry.finalized) return;
      if (entry.seenSeqs.has(frame.seq)) {
        if (conn?.isRelay) {
          sendControl(conn, { type: 'file-ack', id: frame.id, seqs: [frame.seq], complete: entry.received >= entry.meta.size && entry.pendingWrites === 0 });
        }
        return;
      }
      entry.seenSeqs.add(frame.seq);
      const copy = new Uint8Array(frame.chunk);
      if (entry.ramBuf && frame.offset + copy.byteLength <= entry.ramBuf.byteLength) {
        entry.ramBuf.set(copy, frame.offset);
      } else if (entry.store) {
        entry.pendingWrites += 1;
        entry.store
          .writeAt(frame.offset, copy)
          .catch(() => {})
          .finally(() => {
            entry.pendingWrites = Math.max(0, entry.pendingWrites - 1);
            if (entry.received >= entry.meta.size && entry.pendingWrites === 0) {
              finalizeIncomingTransfer(frame.id);
            }
          });
      }
      entry.received += copy.byteLength;
      const nowMs = performance.now();
      const lastTs = directProgressTsRef.current.get(frame.id) || 0;
      if (nowMs - lastTs >= 85 || entry.received >= entry.meta.size) {
        directProgressTsRef.current.set(frame.id, nowMs);
        const secs = Math.max(0.001, (nowMs - entry.start) / 1000);
        patchTransfer(frame.id, { done: Math.min(entry.meta.size, entry.received), speed: entry.received / secs });
      }
      if (conn?.isRelay) {
        entry.ackBatch.push(frame.seq);
        if (entry.received >= entry.meta.size && entry.pendingWrites === 0) {
          await finalizeIncomingTransfer(frame.id);
        } else if (entry.ackBatch.length >= 6) {
          flushEntryAck(frame.id);
        } else if (!entry.ackTimer) {
          entry.ackTimer = setTimeout(() => flushEntryAck(frame.id), 100);
        }
      } else if (entry.received >= entry.meta.size && entry.pendingWrites === 0) {
        await finalizeIncomingTransfer(frame.id);
      }
      return;
    }

    if (frame.kind === 'file-chunk') {
      const entry = incomingRef.current[frame.id];
      if (!entry) return;
      const copy = new Uint8Array(frame.chunk);
      if (entry.store) {
        const writeOffset = entry.reserved;
        entry.reserved += copy.byteLength;
        entry.writeChain = entry.writeChain.then(() => entry.store.writeAt(writeOffset, copy));
      } else {
        entry.chunks.push(copy);
      }
      entry.received += copy.byteLength;
      const nowMs = performance.now();
      const lastTs = directProgressTsRef.current.get(frame.id) || 0;
      if (nowMs - lastTs >= 85 || entry.received >= entry.meta.size) {
        directProgressTsRef.current.set(frame.id, nowMs);
        const secs = (nowMs - entry.start) / 1000;
        patchTransfer(frame.id, { done: entry.received, speed: secs > 0 ? entry.received / secs : 0 });
      }
      return;
    }

    if (frame.kind === 't-block') {
      const s = swarmsRef.current.get(frame.infoHash);
      if (!s) return;
      const entry = s.inFlight.get(frame.index);
      if (!entry) return;

      if (!entry.buf) {
        entry.buf = new Uint8Array(frame.total);
        entry.total = frame.total;
      }
      if (frame.offset + frame.chunk.byteLength > entry.buf.byteLength) return;

      entry.buf.set(frame.chunk, frame.offset);
      entry.received += frame.chunk.byteLength;
      entry.updatedAt = Date.now();
      s.dlWindow += frame.chunk.byteLength;
      s.peerDlWindow.set(conn.peer, (s.peerDlWindow.get(conn.peer) || 0) + frame.chunk.byteLength);
      dirtyRef.current = true;

      if (entry.received >= entry.total) {
        const pieceBuf = entry.buf;
        const otherPeers = Array.from(entry.peers).filter((pid) => pid !== conn.peer);
        s.inFlight.delete(frame.index);
        s.verifying.add(frame.index);

        // Cancel endgame duplicates
        for (const dupPeer of otherPeers) {
          sendControl(dupPeer, { type: 't-cancel', infoHash: frame.infoHash, index: frame.index });
        }

        // Overlap network scheduling with off-thread SHA-256 verification + OPFS write
        scheduleSwarm(frame.infoHash);

        try {
          const valid = await s.store.writeVerifiedPiece(
            frame.index,
            pieceBuf,
            s.meta.pieceHashes[frame.index]
          );
          s.verifying.delete(frame.index);

          if (valid) {
            setPiece(s.have, frame.index);
            const doneNow = countPieces(s.have, s.meta.pieceCount);
            if (doneNow % 8 === 0 || doneNow >= s.meta.pieceCount) {
              saveSwarmProgress(s.meta, s.have, Array.from(s.knownSeeders));
              setSavedResumables(loadSavedSwarms());
            }
            for (const c of Object.values(connsRef.current)) {
              if (c?.open) {
                sendControl(c, { type: 't-have', infoHash: frame.infoHash, index: frame.index, senderCode: myCode });
              }
            }
            if (doneNow >= s.meta.pieceCount) {
              await s.store.seal();
              s.endgame = false;
              saveSwarmProgress(s.meta, s.have, Array.from(s.knownSeeders));
              onNotify?.(`Torrent hoàn tất & đang Seed: "${s.meta.name}"`);
              syncSwarmsUI();
            } else {
              scheduleSwarm(frame.infoHash);
            }
          } else {
            s.hashFails += 1;
            scheduleSwarm(frame.infoHash);
          }
        } catch {
          s.verifying.delete(frame.index);
          scheduleSwarm(frame.infoHash);
        }
      }
    }
  }, [finalizeIncomingTransfer, flushEntryAck, myCode, onNotify, scheduleSwarm, sendControl, syncSwarmsUI]);

  /* ---------------- Control Message Handler ---------------- */
  const handleControl = useCallback(async (conn, data) => {
    if (!data || typeof data !== 'object' || !data.type) return;
    const ctrlPeerCode = conn?.peer ? conn.peer.replace(PREFIX, '') : '';
    if (ctrlPeerCode) peerLastSeenRef.current.set(ctrlPeerCode, Date.now());

    if (data.type === 'hello') {
      const code = conn.peer.replace(PREFIX, '');
      const via = conn.isRelay ? 'relay' : 'p2p';
      const existing = connsRef.current[conn.peer];
      if (conn.isRelay && existing?.open && !existing.isRelay) return;
      peerMetaRef.current[conn.peer] = { code, name: data.name, kind: data.kind, via };
      setPeers((list) => [...list.filter((p) => p.id !== conn.peer), { id: conn.peer, code, name: data.name, kind: data.kind, via }]);
      if (!conn.isRelay) {
        const prof = SPEED_PROFILES[speedProfileRef.current] || SPEED_PROFILES.max;
        if (prof.lanes > 1) {
          if (myCodeRef.current < code) ensurePeerLanes(conn.peer, prof.lanes);
          else sendControl(conn, { type: 't-want-lanes', lanes: prof.lanes });
        }
      }
      return;
    }
    if (data.type === 'bye') {
      dropPeerByCodeRef.current?.(data.code || ctrlPeerCode);
      return;
    }
    if (data.type === 'msg') {
      setMessages((m) => [...m, { from: data.name, text: data.text, at: Date.now(), mine: false }]);
      onNotify?.(`Tin nhắn mới từ ${data.name}`);
      return;
    }
    if (data.type === 't-want-lanes' && typeof data.lanes === 'number') {
      ensurePeerLanes(conn.peer, Math.min(6, Math.max(1, data.lanes)));
      return;
    }
    if (data.type === 'file-ack') {
      directAckHandlersRef.current.get(data.id)?.(data);
      return;
    }
    if (data.type === 'file-meta') {
      if (conn?.isRelay) ensureRelayPool();
      let store = null;
      let ramBuf = null;
      if (data.size > DIRECT_OPFS_THRESHOLD) {
        store = new PieceStore(data.id, DIRECT_BLOCK_FALLBACK);
        await store.init();
      } else if (typeof data.totalChunks === 'number' && data.size > 0) {
        ramBuf = new Uint8Array(data.size);
      }
      incomingRef.current[data.id] = {
        meta: data,
        peerId: conn.peer,
        isRelay: Boolean(conn?.isRelay),
        ramBuf,
        chunks: [],
        store,
        seenSeqs: new Set(),
        pendingWrites: 0,
        ackBatch: [],
        ackTimer: null,
        finalized: false,
        received: 0,
        reserved: 0,
        writeChain: Promise.resolve(),
        start: performance.now()
      };
      setTransfers((t) => [
        { id: data.id, dir: 'in', name: data.name, mime: data.mime, size: data.size, done: 0, peerName: data.from, url: null, store, speed: 0 },
        ...t
      ]);
      const early = earlyChunksRef.current.get(data.id);
      if (early && early.length > 0) {
        earlyChunksRef.current.delete(data.id);
        for (const item of early) {
          await handleBinaryPayload(item.conn, item.frame);
        }
      }
      if (data.size === 0) {
        await finalizeIncomingTransfer(data.id);
      }
      return;
    }
    if (data.type === 'file-chunk') {
      await handleBinaryPayload(conn, { kind: 'file-chunk', id: data.id, chunk: new Uint8Array(data.chunk) });
      return;
    }
    if (data.type === 'file-end') {
      const entry = incomingRef.current[data.id];
      if (!entry) return;
      if (entry.ramBuf || typeof entry.meta.totalChunks === 'number') {
        if (entry.received >= entry.meta.size && entry.pendingWrites === 0) {
          await finalizeIncomingTransfer(data.id);
        }
      } else {
        await finalizeIncomingTransfer(data.id);
      }
      return;
    }

    // Torrent Control Protocol
    if (data.type === 't-announce') {
      const existing = swarmsRef.current.get(data.infoHash);
      if (existing) {
        existing.knownSeeders.add(data.senderCode);
        if (countPieces(existing.have, existing.meta.pieceCount) > 0) {
          sendControl(conn, { type: 't-bitfield', infoHash: data.infoHash, bitfieldB64: bitfieldToBase64(existing.have), senderCode: myCode });
        }
        return;
      }
      const saved = loadSavedSwarms().find((x) => x.meta?.infoHash === data.infoHash);
      const matchesFilter = ihFilterRef.current && data.infoHash.startsWith(ihFilterRef.current);
      if (saved || matchesFilter || autoWantPeersRef.current.has(conn.peer)) {
        sendControl(conn, { type: 't-meta-req', infoHash: data.infoHash });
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
      sendControl(conn, { type: 't-meta-res', meta: s.meta, seeders: Array.from(s.knownSeeders) });
      if (countPieces(s.have, s.meta.pieceCount) > 0) {
        sendControl(conn, { type: 't-bitfield', infoHash: s.meta.infoHash, bitfieldB64: bitfieldToBase64(s.have), senderCode: myCode });
      }
      return;
    }

    if (data.type === 't-meta-res' && data.meta?.infoHash) {
      const saved = loadSavedSwarms().find((x) => x.meta?.infoHash === data.meta.infoHash);
      const initHave = saved ? base64ToBitfield(saved.haveB64, data.meta.pieceCount) : null;
      const s = await registerSwarm(data.meta, { initialHave: initHave, seeders: data.seeders || [] });
      (data.seeders || []).forEach((code) => {
        if (code && code !== myCode && Object.keys(connsRef.current).length < 8 && !connsRef.current[PREFIX + code]) {
          connectTo(code, true);
        }
      });
      if (countPieces(s.have, s.meta.pieceCount) > 0) {
        sendControl(conn, { type: 't-bitfield', infoHash: s.meta.infoHash, bitfieldB64: bitfieldToBase64(s.have), senderCode: myCode });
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

    if (data.type === 't-req' || data.type === 't-req-batch') {
      const indices = data.type === 't-req-batch' ? data.indices : [data.index];
      const q = uploadQueuesRef.current.get(conn.peer) || [];
      for (const idx of indices) {
        if (!q.some((j) => j.infoHash === data.infoHash && j.index === idx)) {
          q.push({ infoHash: data.infoHash, index: idx });
        }
      }
      uploadQueuesRef.current.set(conn.peer, q);
      drainAllPeerLanes(conn.peer);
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
    }
  }, [connectTo, drainAllPeerLanes, ensurePeerLanes, ensureRelayPool, finalizeIncomingTransfer, handleBinaryPayload, myCode, onNotify, registerSwarm, scheduleSwarm, sendControl]);

  /* ---------------- DataConnection Wiring (Raw String + Binary) ---------------- */
  const wireConn = useCallback((conn) => {
    let opened = false;
    const peerCode = conn.peer.replace(PREFIX, '');
    const metaHint = conn.metadata && typeof conn.metadata === 'object' ? conn.metadata : null;
    if (metaHint?.name && !peerMetaRef.current[conn.peer]) {
      peerMetaRef.current[conn.peer] = { code: peerCode, name: metaHint.name, kind: metaHint.kind || 'desktop' };
    }

    const onOpen = () => {
      if (opened) return;
      opened = true;
      dialingMapRef.current.delete(conn.peer);
      const rTimer = relayTimersRef.current.get(peerCode);
      if (rTimer) {
        clearTimeout(rTimer);
        relayTimersRef.current.delete(peerCode);
      }
      if (conn.dataChannel) conn.dataChannel.binaryType = 'arraybuffer';
      const lanes = peerLanesRef.current.get(conn.peer) || [];
      if (!lanes.includes(conn)) {
        lanes.push(conn);
        peerLanesRef.current.set(conn.peer, lanes);
      }

      setDiscoveredPeers((prev) =>
        prev.map((d) => (d.code === peerCode ? { ...d, status: 'connected' } : d))
      );

      const curPrimary = connsRef.current[conn.peer];
      const isPrimary = !curPrimary?.open || curPrimary?.isRelay;
      if (isPrimary) {
        if (curPrimary?.isRelay) {
          try { curPrimary.close(); } catch { /* noop */ }
        }
        connsRef.current[conn.peer] = conn;
        setPeers((list) =>
          list.map((p) => (p.id === conn.peer ? { ...p, via: 'p2p' } : p))
        );
        sendControl(conn, { type: 'hello', name: myName, kind: deviceKind() });

        const peerCodes = Object.keys(connsRef.current).map((id) => id.replace(PREFIX, ''));
        if (peerCodes.length > 0) {
          sendControl(conn, { type: 't-pex', peerCodes });
        }
        for (const s of swarmsRef.current.values()) {
          const haveCnt = countPieces(s.have, s.meta.pieceCount);
          sendControl(conn, {
            type: 't-announce',
            infoHash: s.meta.infoHash,
            name: s.meta.name,
            size: s.meta.size,
            pieceSize: s.meta.pieceSize,
            pieceCount: s.meta.pieceCount,
            senderCode: myCodeRef.current,
            senderName: myName,
            haveCount: haveCnt
          });
          if (haveCnt > 0) {
            sendControl(conn, {
              type: 't-bitfield',
              infoHash: s.meta.infoHash,
              bitfieldB64: bitfieldToBase64(s.have),
              senderCode: myCodeRef.current
            });
          }
        }
        const prof = SPEED_PROFILES[speedProfileRef.current] || SPEED_PROFILES.max;
        ensurePeerLanes(conn.peer, prof.lanes);
      }
      drainLaneQueue(conn);
      dirtyRef.current = true;
    };

    if (conn.open) onOpen();
    conn.on('open', onOpen);

    let rxChain = Promise.resolve();
    conn.on('data', (raw) => {
      if (raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
        const frame = decodeBinaryFrame(raw);
        if (frame && (frame.kind === 'file-offset' || frame.kind === 't-block')) {
          handleBinaryPayload(conn, frame);
          return;
        }
        rxChain = rxChain.then(() => (frame ? handleBinaryPayload(conn, frame) : undefined)).catch(() => {});
        return;
      }
      rxChain = rxChain.then(async () => {
        if (typeof raw === 'string') {
          try {
            await handleControl(conn, JSON.parse(raw));
          } catch {
            // ignore malformed control JSON
          }
          return;
        }
        if (typeof Blob !== 'undefined' && raw instanceof Blob) {
          const frame = decodeBinaryFrame(await raw.arrayBuffer());
          if (frame) await handleBinaryPayload(conn, frame);
          return;
        }
        if (raw && typeof raw === 'object' && raw.type) {
          await handleControl(conn, raw);
        }
      }).catch(() => {});
    });

    const drop = () => {
      dialingMapRef.current.delete(conn.peer);
      const remaining = (peerLanesRef.current.get(conn.peer) || []).filter((c) => c !== conn && c.open);
      if (remaining.length > 0) {
        peerLanesRef.current.set(conn.peer, remaining);
        if (connsRef.current[conn.peer] === conn) {
          connsRef.current[conn.peer] = remaining[0];
        }
        dirtyRef.current = true;
        return;
      }

      peerLanesRef.current.delete(conn.peer);
      // Do not wipe an active E2E Relay connection when a failed WebRTC attempt closes
      const cur = connsRef.current[conn.peer];
      if (cur && cur !== conn && cur.open) {
        dirtyRef.current = true;
        return;
      }

      delete connsRef.current[conn.peer];
      delete peerMetaRef.current[conn.peer];
      uploadQueuesRef.current.delete(conn.peer);
      setPeers((list) => list.filter((p) => p.id !== conn.peer));
      setDiscoveredPeers((prev) =>
        prev.map((d) => (d.code === peerCode ? { ...d, status: 'discovered' } : d))
      );
      setAvailableTorrents((list) => list.filter((a) => a.peerId !== conn.peer));
      for (const s of swarmsRef.current.values()) {
        s.peerBitfields.delete(conn.peer);
        for (const [idx, entry] of s.inFlight.entries()) {
          entry.peers.delete(conn.peer);
          if (entry.peers.size === 0) s.inFlight.delete(idx);
        }
        scheduleSwarm(s.meta.infoHash);
      }
      dirtyRef.current = true;
    };

    conn.on('close', drop);
    conn.on('error', drop);
  }, [drainLaneQueue, ensurePeerLanes, handleBinaryPayload, handleControl, myName, scheduleSwarm, sendControl]);

  useEffect(() => {
    wireConnRef.current = wireConn;
  }, [wireConn]);

  /* ---------------- Init PeerJS with Auto-Rotate ID, STUN/TURN & Hash Join ---------------- */
  useEffect(() => {
    setStatus('connecting');
    const codeForPeer = myCodeRef.current;
    const peer = new Peer(PREFIX + codeForPeer, {
      debug: 0,
      config: { iceServers: getActiveIceServers() }
    });
    peer._cleanupPeer = (pid) => {
      const list = peer._connections?.get?.(pid) || peer.connections?.[pid];
      if (!Array.isArray(list)) return;
      for (const c of [...list]) {
        try {
          if (c?.peerConnection) c.peerConnection.ondatachannel = null;
          c?.close?.();
        } catch { /* noop */ }
      }
    };
    peerRef.current = peer;

    const triggerUrlJoin = () => {
      const sw = getFileDropSwarmParam();
      const join = getFileDropJoinCode();
      const rm = getFileDropRoomParam();
      if (rm) {
        setRoomMode('custom');
        setCustomRoomName(rm);
        setRoomInput(rm);
      }
      if (sw.code && sw.code !== myCodeRef.current) {
        ihFilterRef.current = sw.ihPrefix;
        setTab('torrent');
        setTimeout(() => connectTo(sw.code, true), 250);
      } else if (join && join !== myCodeRef.current) {
        setTimeout(() => connectTo(join, false), 250);
      }
    };

    peer.on('open', () => {
      setStatus('online');
      triggerUrlJoin();
    });

    peer.on('connection', (conn) => wireConnRef.current?.(conn));

    peer.on('error', (err) => {
      const msg = err?.message || '';
      const probe = hubProbeRef.current;
      if (err.type === 'peer-unavailable') {
        if (probe?.hubId && msg.includes(probe.hubId)) {
          probe.onUnavailable?.();
          return;
        }
        if (msg.includes(HUB_PREFIX)) return;
        const m = msg.match(new RegExp(`${PREFIX}([A-Z0-9]{6})`, 'i'));
        const missingCode = m ? m[1].toUpperCase() : '';
        if (missingCode && !connsRef.current[PREFIX + missingCode]?.isRelay) {
          dropPeerByCodeRef.current?.(missingCode);
        }
        onNotify?.(missingCode ? `Thiết bị ${missingCode} không còn trực tuyến.` : 'Thiết bị đó không trực tuyến.');
        return;
      }
      if (err.type === 'unavailable-id') {
        const fresh = randCode();
        myCodeRef.current = fresh;
        setMyCode(fresh);
        setPeerEpoch((n) => n + 1);
        return;
      }
      if (['network', 'server-error', 'socket-error'].includes(err.type)) {
        setStatus('error');
      }
    });

    peer.on('disconnected', () => {
      if (!peer.destroyed) {
        try { peer.reconnect(); } catch { setStatus('error'); }
      }
    });

    const onHashJoin = () => {
      if (peer.open) triggerUrlJoin();
    };
    window.addEventListener('hashchange', onHashJoin);

    return () => {
      window.removeEventListener('hashchange', onHashJoin);
      try { peer.destroy(); } catch { /* noop */ }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peerEpoch]);

  /* ---------------- Compute Room Hash (Same Wi-Fi IP or Custom Room) ---------------- */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (roomMode === 'custom' && customRoomName.trim()) {
        const cleanRoom = customRoomName.trim().toLowerCase().replace(/\s+/g, '-');
        const hash = await shortRoomHash(`dnu-fd-room:${cleanRoom}`);
        if (!cancelled) {
          setRoomInfo({
            hash,
            scope: `room:${cleanRoom}`,
            label: `Phòng chung "${customRoomName.trim()}"`
          });
        }
        return;
      }

      setDiscoveryState('scanning');
      const ip = await detectPublicNetworkIp();
      if (cancelled) return;
      if (ip) {
        const hash = await shortRoomHash(`dnu-fd-wifi:${ip}`);
        if (!cancelled) {
          setRoomInfo({
            hash,
            scope: `wifi:${ip}`,
            label: `Cùng Wi-Fi (${maskIpLabel(ip)})`
          });
        }
      } else {
        const hash = await shortRoomHash('dnu-fd-same-browser-only');
        if (!cancelled) {
          setRoomInfo({
            hash,
            scope: 'local',
            label: 'Không lấy được IP mạng — dùng Phòng chung hoặc Mã 6 ký tự'
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [roomMode, customRoomName, scanTick]);

  const registerMemberRef = useRef(null);
  const unregisterMemberRef = useRef(null);

  handleIncomingRelayBinRef.current = async (pktCopy) => {
    try {
      if (!pktCopy || pktCopy.byteLength < 10) return;
      if (pktCopy[0] !== 0x44 || pktCopy[1] !== 0x45 || pktCopy[2] !== 0x31) return;
      const codeNow = myCodeRef.current;
      const from = peekBinaryRelaySender(pktCopy);
      if (!from || from === codeNow) return;
      peerLastSeenRef.current.set(from, Date.now());

      let connObj = connsRef.current[PREFIX + from];
      if (!connObj?.open) {
        connObj = activateRelayConnRef.current?.(from);
      }
      if (!connObj) return;

      const decoded = await decodeBinaryRelayFrame(pktCopy, getOrDeriveAesKey);
      const plain = decoded?.plain;
      if (!plain || plain.byteLength === 0) return;

      if (plain.byteLength >= 4 && plain[0] === 0x44 && plain[1] === 0x54) {
        const frame = decodeBinaryFrame(plain);
        if (!frame) return;
        if (frame.kind === 'file-offset' || frame.kind === 't-block') {
          await handleBinaryPayload(connObj, frame);
        } else {
          const prev = relayRxQueuesRef.current.get(from) || Promise.resolve();
          const next = prev.then(() => handleBinaryPayload(connObj, frame)).catch(() => {});
          relayRxQueuesRef.current.set(from, next);
        }
      } else {
        try {
          const obj = JSON.parse(new TextDecoder().decode(plain));
          if (obj && typeof obj === 'object') {
            if (obj.type === 'file-ack') {
              await handleControl(connObj, obj);
            } else {
              const prev = relayRxQueuesRef.current.get(from) || Promise.resolve();
              const next = prev.then(() => handleControl(connObj, obj)).catch(() => {});
              relayRxQueuesRef.current.set(from, next);
            }
          }
        } catch { /* ignore malformed relay JSON */ }
      }
    } catch { /* noop */ }
  };

  /* ---------------- Persistent MQTT-WSS Discovery & E2E Binary Relay Bus ---------------- */
  useEffect(() => {
    const codeNow = myCodeRef.current;
    const inboxTopic = `dnu/fd/v2/inbox/direct/${codeNow}`;
    const willTopic = `dnu/fd/v2/will/${codeNow}`;
    const bus = new MqttWssBus({
      clientId: `dnufd_${codeNow}_${Math.random().toString(36).slice(2, 6)}`,
      will: {
        topic: willTopic,
        payload: JSON.stringify({ type: 'bye', code: codeNow })
      },
      onOpen: () => {
        setMqttOnline(true);
        bus.subscribe(inboxTopic);
        for (const wc of subscribedWillsRef.current) {
          bus.subscribe(`dnu/fd/v2/will/${wc}`);
        }
        if (roomHashRef.current) {
          bus.subscribe(`dnu/fd/v2/room/${roomHashRef.current}`);
          bus.publish(
            `dnu/fd/v2/room/${roomHashRef.current}`,
            JSON.stringify({
              type: 'hi',
              code: codeNow,
              name: myNameRef.current,
              kind: deviceKind(),
              pk: ecdhRef.current?.pubB64 || ''
            })
          );
        }
      },
      onClose: () => {
        setMqttOnline(false);
      },
      onMessage: (topic, payloadBytes) => {
        try {
          if (!payloadBytes || payloadBytes.length === 0) return;

          if (topic === inboxTopic && payloadBytes[0] === 0x44 && payloadBytes[1] === 0x45 && payloadBytes[2] === 0x31) {
            handleIncomingRelayBinRef.current?.(new Uint8Array(payloadBytes));
            return;
          }

          if (payloadBytes[0] !== 0x7b) return;
          const msg = JSON.parse(new TextDecoder().decode(payloadBytes));
          if (!msg?.type) return;

          if (topic.startsWith('dnu/fd/v2/will/')) {
            if (msg.type === 'bye') {
              const goneCode = (msg.code || topic.slice('dnu/fd/v2/will/'.length)).toUpperCase();
              dropPeerByCodeRef.current?.(goneCode);
            }
            return;
          }

          if (topic === inboxTopic) {
            const from = (msg.from || msg.code || '').toUpperCase();
            if (!from || from === codeNow) return;
            peerLastSeenRef.current.set(from, Date.now());

            if (msg.type === 'bye') {
              dropPeerByCodeRef.current?.(from);
              return;
            }

            if (msg.type === 'relay-syn' || msg.type === 'relay-ack') {
              const prev = relayRxQueuesRef.current.get(from) || Promise.resolve();
              const next = prev.then(async () => {
                subscribePeerWill(from);
                if (msg.pk) {
                  peerPubKeysRef.current.set(from, msg.pk);
                  peerAesKeysRef.current.delete(from);
                  await getOrDeriveAesKey(from);
                }
                if (msg.type === 'relay-syn') {
                  bus.publish(
                    `dnu/fd/v2/inbox/direct/${from}`,
                    JSON.stringify({
                      type: 'relay-ack',
                      from: codeNow,
                      name: myNameRef.current,
                      kind: deviceKind(),
                      pk: ecdhRef.current?.pubB64 || ''
                    })
                  );
                  if (msg.name) {
                    registerMemberRef.current?.({ code: from, name: msg.name, kind: msg.kind });
                  }
                }
                if ((!peerRef.current || peerRef.current.destroyed) && !connsRef.current[PREFIX + from]?.open) {
                  activateRelayConnRef.current?.(from, { name: msg.name, kind: msg.kind });
                }
              }).catch(() => {});
              relayRxQueuesRef.current.set(from, next);
              return;
            }
          }

          if (roomHashRef.current && topic === `dnu/fd/v2/room/${roomHashRef.current}`) {
            const fromCode = (msg.code || '').toUpperCase();
            if (!fromCode || fromCode === codeNow) return;
            if (msg.type === 'hi') {
              peerLastSeenRef.current.set(fromCode, Date.now());
              subscribePeerWill(fromCode);
              if (msg.pk) {
                peerPubKeysRef.current.set(fromCode, msg.pk);
                peerAesKeysRef.current.delete(fromCode);
              }
              registerMemberRef.current?.({ code: fromCode, name: msg.name, kind: msg.kind });
              if (!msg.reply) {
                bus.publish(
                  topic,
                  JSON.stringify({
                    type: 'hi',
                    reply: true,
                    code: codeNow,
                    name: myNameRef.current,
                    kind: deviceKind(),
                    pk: ecdhRef.current?.pubB64 || ''
                  })
                );
              }
            } else if (msg.type === 'bye') {
              dropPeerByCodeRef.current?.(fromCode);
            }
          }
        } catch {
          // ignore malformed MQTT packet
        }
      }
    });

    mqttBusRef.current = bus;
    bus.start();

    return () => {
      const byeMsgs = [{ topic: willTopic, payload: JSON.stringify({ type: 'bye', code: codeNow }) }];
      if (roomHashRef.current) {
        byeMsgs.push({ topic: `dnu/fd/v2/room/${roomHashRef.current}`, payload: JSON.stringify({ type: 'bye', code: codeNow }) });
      }
      for (const pid of Object.keys(connsRef.current)) {
        const c = pid.replace(PREFIX, '');
        if (c && c !== codeNow) {
          byeMsgs.push({ topic: `dnu/fd/v2/inbox/direct/${c}`, payload: JSON.stringify({ type: 'bye', from: codeNow, code: codeNow }) });
        }
      }
      mqttBusRef.current = null;
      setMqttOnline(false);
      bus.close(byeMsgs);
      if (relayPoolRef.current) {
        try { relayPoolRef.current.close(); } catch { /* noop */ }
        relayPoolRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peerEpoch]);

  /* ---------------- Auto-Discovery Bus 1 & 2: Instant MQTT-WSS Room + BroadcastChannel + Ghost Reaper ---------------- */
  useEffect(() => {
    if (!roomInfo?.hash) return undefined;

    const token = { cancelled: false };
    const codeNow = myCodeRef.current;
    const roomHash = roomInfo.hash;
    const prevRoomHash = roomHashRef.current;
    roomHashRef.current = roomHash;
    setDiscoveredPeers([]);

    const cleanupAutoTimers = () => {
      for (const tid of autoTimersRef.current.values()) clearTimeout(tid);
      autoTimersRef.current.clear();
      for (const tid of relayTimersRef.current.values()) clearTimeout(tid);
      relayTimersRef.current.clear();
      for (const tid of connectTimersRef.current.values()) clearTimeout(tid);
      connectTimersRef.current.clear();
    };

    const registerMember = (m) => {
      if (token.cancelled || !m?.code || m.code === myCodeRef.current) return;
      droppedAtRef.current.delete(m.code);
      peerLastSeenRef.current.set(m.code, Date.now());
      subscribePeerWill(m.code);

      const targetId = PREFIX + m.code;
      const curConn = connsRef.current[targetId];
      const isAlreadyP2P = Boolean(curConn?.open && !curConn.isRelay);
      const isAlreadyRelay = Boolean(curConn?.open && curConn.isRelay);

      setDiscoveredPeers((prev) => {
        const nextStatus = isAlreadyP2P || isAlreadyRelay ? 'connected' : prev.find((x) => x.code === m.code)?.status || 'connecting';
        const rest = prev.filter((x) => x.code !== m.code);
        return [...rest, { code: m.code, name: m.name || 'Thiết bị', kind: m.kind || 'desktop', status: nextStatus }];
      });

      if (isAlreadyP2P) return;

      const existingTimer = autoTimersRef.current.get(m.code);
      if (existingTimer) clearTimeout(existingTimer);

      const delay = myCodeRef.current < m.code ? 30 : 450;
      const tid = setTimeout(() => {
        autoTimersRef.current.delete(m.code);
        if (token.cancelled || (connsRef.current[targetId]?.open && !connsRef.current[targetId]?.isRelay)) return;
        connectTo(m.code, tabRef.current === 'torrent', { silent: true });
      }, delay);
      autoTimersRef.current.set(m.code, tid);
    };

    const unregisterMember = (code) => {
      dropPeerByCodeRef.current?.(code);
    };

    registerMemberRef.current = registerMember;
    unregisterMemberRef.current = unregisterMember;

    // Bus 1: MQTT-WSS Instant Room Presence (runs concurrently, zero PeerJS blocking)
    let mqttRoomTimer = null;
    if (prevRoomHash && prevRoomHash !== roomHash && mqttBusRef.current?.connected) {
      mqttBusRef.current.unsubscribe(`dnu/fd/v2/room/${prevRoomHash}`);
    }
    if (roomInfo.scope !== 'local' && mqttBusRef.current) {
      const rTopic = `dnu/fd/v2/room/${roomHash}`;
      mqttBusRef.current.subscribe(rTopic);
      const announceRoom = () => {
        if (token.cancelled || !mqttBusRef.current?.connected) return;
        mqttBusRef.current.publish(
          rTopic,
          JSON.stringify({
            type: 'hi',
            code: myCodeRef.current,
            name: myNameRef.current,
            kind: deviceKind(),
            pk: ecdhRef.current?.pubB64 || ''
          })
        );
      };
      announceRoomFnRef.current = announceRoom;
      if (mqttBusRef.current.connected) {
        setDiscoveryState('joined');
        announceRoom();
      }
      mqttRoomTimer = setInterval(announceRoom, 7000);
    } else if (roomInfo.scope === 'local' && !mqttBusRef.current?.connected) {
      announceRoomFnRef.current = null;
      setDiscoveryState('none');
    } else {
      announceRoomFnRef.current = null;
    }

    // Bus 2: Same-browser tabs instant discovery
    let bc = null;
    let bcTimer = null;
    try {
      bc = new BroadcastChannel('dnu-fd-tabs-v1');
      bcRef.current = bc;
      bc.onmessage = (ev) => {
        const d = ev.data;
        if (!d || d.roomHash !== roomHash || d.code === myCodeRef.current) return;
        if (d.type === 'tab-hi') {
          registerMember({ code: d.code, name: d.name, kind: d.kind });
          if (!d.reply) {
            bc.postMessage({ type: 'tab-hi', reply: true, roomHash, code: myCodeRef.current, name: myNameRef.current, kind: deviceKind() });
          }
        } else if (d.type === 'tab-bye') {
          unregisterMember(d.code);
        }
      };
      const announceTab = () => {
        if (!token.cancelled) {
          bc.postMessage({ type: 'tab-hi', roomHash, code: myCodeRef.current, name: myNameRef.current, kind: deviceKind() });
        }
      };
      bcAnnounceFnRef.current = announceTab;
      announceTab();
      bcTimer = setInterval(announceTab, 4000);
    } catch {
      // BroadcastChannel unavailable in older embedded WebViews
    }

    // Ghost Reaper: clear unopen / stale discovered entries older than 22s cleanly
    const reaperTimer = setInterval(() => {
      if (token.cancelled) return;
      const cutoff = Date.now() - 22000;
      for (const d of discoveredPeersRef.current) {
        if (!d?.code) continue;
        const c = connsRef.current[PREFIX + d.code];
        const last = peerLastSeenRef.current.get(d.code) || 0;
        if (!c?.open && last > 0 && last < cutoff) {
          dropPeerByCodeRef.current?.(d.code);
        }
      }
    }, 5000);

    return () => {
      token.cancelled = true;
      registerMemberRef.current = null;
      unregisterMemberRef.current = null;
      announceRoomFnRef.current = null;
      bcAnnounceFnRef.current = null;
      clearInterval(mqttRoomTimer);
      clearInterval(bcTimer);
      clearInterval(reaperTimer);
      cleanupAutoTimers();
      if (mqttBusRef.current?.connected && roomInfo.scope !== 'local' && myCodeRef.current === codeNow) {
        const rTopic = `dnu/fd/v2/room/${roomHash}`;
        mqttBusRef.current.publish(rTopic, JSON.stringify({ type: 'bye', code: codeNow }));
        mqttBusRef.current.unsubscribe(rTopic);
      }
      if (bc) {
        try {
          bc.postMessage({ type: 'tab-bye', roomHash, code: codeNow });
          bc.close();
        } catch { /* noop */ }
        if (bcRef.current === bc) bcRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peerEpoch, roomInfo?.hash]);

  useEffect(() => {
    if (mqttOnline && roomInfo?.scope !== 'local') {
      setDiscoveryState('joined');
      announceRoomFnRef.current?.();
    }
  }, [mqttOnline, roomInfo?.scope]);

  useEffect(() => {
    if (!scanTick) return;
    announceRoomFnRef.current?.();
    bcAnnounceFnRef.current?.();
  }, [scanTick]);

  /* ---------------- Auto-Discovery Bus 3: PeerJS Deterministic Hub Backup (Port 443 Fallback) ---------------- */
  useEffect(() => {
    if (status !== 'online' || !roomInfo?.hash || roomInfo.scope === 'local' || !peerRef.current || peerRef.current.destroyed) {
      return undefined;
    }

    const token = { cancelled: false };
    const codeNow = myCodeRef.current;
    const roomHash = roomInfo.hash;
    const charSum = codeNow.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

    const tearDownLobby = () => {
      hubProbeRef.current = null;
      if (lobbyConnRef.current) {
        try { lobbyConnRef.current.close(); } catch { /* noop */ }
        lobbyConnRef.current = null;
      }
      if (hubPeerRef.current) {
        try { hubPeerRef.current.destroy(); } catch { /* noop */ }
        hubPeerRef.current = null;
      }
    };

    let pingTimer = null;
    let stepTimer = null;

    const claimHub = (slot) => {
      if (token.cancelled) return;
      tearDownLobby();
      const hubId = `${HUB_PREFIX}${roomHash}-${slot}`;
      const hub = new Peer(hubId, {
        debug: 0,
        config: { iceServers: getActiveIceServers() }
      });
      hubPeerRef.current = hub;

      const hubMembers = new Map();
      const sendToConn = (c, obj) => {
        if (!c?.open) return;
        const payload = JSON.stringify(obj);
        try {
          if (c.dataChannel && c.dataChannel.readyState === 'open') c.dataChannel.send(payload);
          else c.send(payload);
        } catch { /* noop */ }
      };

      const snapshotRoster = () => {
        const list = [{ code: myCodeRef.current, name: myName, kind: deviceKind() }];
        for (const entry of hubMembers.values()) {
          if (entry.code !== myCodeRef.current) {
            list.push({ code: entry.code, name: entry.name, kind: entry.kind });
          }
        }
        return list;
      };

      hub.on('open', () => {
        if (token.cancelled) {
          try { hub.destroy(); } catch { /* noop */ }
          return;
        }
        setDiscoveryState('hub');
      });

      hub.on('connection', (conn) => {
        if (token.cancelled) return;
        const rCode = (conn.metadata?.code || conn.peer.replace(PREFIX, '')).toUpperCase();
        const rName = conn.metadata?.name || 'Thiết bị';
        const rKind = conn.metadata?.kind || 'desktop';
        registerMemberRef.current?.({ code: rCode, name: rName, kind: rKind });

        let openedLobby = false;
        const onLobbyOpen = () => {
          if (openedLobby || token.cancelled) return;
          openedLobby = true;
          if (conn.dataChannel) conn.dataChannel.binaryType = 'arraybuffer';
          const memberObj = { code: rCode, name: rName, kind: rKind };
          hubMembers.set(conn.peer, { ...memberObj, conn });

          sendToConn(conn, { type: 'lobby-roster', members: snapshotRoster() });
          for (const [pid, other] of hubMembers.entries()) {
            if (pid !== conn.peer && other.conn?.open) {
              sendToConn(other.conn, { type: 'lobby-joined', member: memberObj });
            }
          }
        };

        if (conn.open) onLobbyOpen();
        conn.on('open', onLobbyOpen);
        conn.on('data', async (raw) => {
          try {
            const msg = await decodePeerPayload(raw);
            if (msg?.type === 'lobby-refresh') {
              sendToConn(conn, { type: 'lobby-roster', members: snapshotRoster() });
            } else if (msg?.type === 'lobby-ping') {
              sendToConn(conn, { type: 'lobby-pong', t: Date.now() });
            }
          } catch { /* ignore */ }
        });

        const dropMember = () => {
          const ex = hubMembers.get(conn.peer);
          if (!ex) return;
          hubMembers.delete(conn.peer);
          unregisterMemberRef.current?.(ex.code);
          for (const other of hubMembers.values()) {
            if (other.conn?.open) {
              sendToConn(other.conn, { type: 'lobby-left', code: ex.code });
            }
          }
        };
        conn.on('close', dropMember);
        conn.on('error', dropMember);
      });

      hub.on('error', (err) => {
        if (token.cancelled) return;
        if (err.type === 'unavailable-id') {
          try { hub.destroy(); } catch { /* noop */ }
          hubPeerRef.current = null;
          stepTimer = setTimeout(() => joinOrHostSlot(slot), 220);
        }
      });

      hub.on('disconnected', () => {
        if (!token.cancelled && !hub.destroyed) {
          try { hub.reconnect(); } catch { /* noop */ }
        }
      });
    };

    const joinOrHostSlot = (slot = 0) => {
      if (token.cancelled || !peerRef.current || peerRef.current.destroyed || !peerRef.current.open) return;
      tearDownLobby();
      clearInterval(pingTimer);

      if (!mqttBusRef.current?.connected) setDiscoveryState('scanning');
      const hubId = `${HUB_PREFIX}${roomHash}-${slot}`;
      let handled = false;
      let ghostTimeout = null;
      let lcDropped = false;

      hubProbeRef.current = {
        hubId,
        onUnavailable: () => {
          if (handled || token.cancelled) return;
          handled = true;
          clearTimeout(ghostTimeout);
          hubProbeRef.current = null;
          const jitter = 40 + (charSum % 6) * 55;
          stepTimer = setTimeout(() => claimHub(slot), jitter);
        }
      };

      let lc;
      try {
        lc = peerRef.current.connect(hubId, {
          label: 'dt-lobby',
          serialization: 'raw',
          reliable: true,
          metadata: { code: myCodeRef.current, name: myName, kind: deviceKind() }
        });
      } catch {
        claimHub(slot);
        return;
      }
      lobbyConnRef.current = lc;

      let extended = false;
      const checkGhost = () => {
        if (handled || token.cancelled) return;
        const iceState = lc.peerConnection?.iceConnectionState;
        if (!extended && (iceState === 'checking' || iceState === 'connected')) {
          extended = true;
          ghostTimeout = setTimeout(checkGhost, 3500);
          return;
        }
        handled = true;
        hubProbeRef.current = null;
        const nextSlot = (slot + 1) % 3;
        joinOrHostSlot(nextSlot);
      };
      ghostTimeout = setTimeout(checkGhost, 4500);

      let lcOpened = false;
      let lastPongAt = Date.now();

      const onLcDrop = () => {
        if (lcDropped) return;
        lcDropped = true;
        clearTimeout(ghostTimeout);
        clearInterval(pingTimer);
        if (token.cancelled) return;
        if (!lcOpened) return;
        const backoff = 160 + (charSum % 6) * 120;
        stepTimer = setTimeout(() => joinOrHostSlot(0), backoff);
      };

      const onLcOpen = () => {
        if (lcOpened || token.cancelled) return;
        lcOpened = true;
        handled = true;
        lastPongAt = Date.now();
        clearTimeout(ghostTimeout);
        hubProbeRef.current = null;
        if (lc.dataChannel) lc.dataChannel.binaryType = 'arraybuffer';
        setDiscoveryState('joined');

        const bindIceMonitor = () => {
          const pc = lc.peerConnection;
          if (!pc) return;
          pc.addEventListener('iceconnectionstatechange', () => {
            if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') {
              onLcDrop();
            }
          });
        };
        setTimeout(bindIceMonitor, 80);

        pingTimer = setInterval(() => {
          if (token.cancelled || lcDropped) return;
          if (!lc.open || Date.now() - lastPongAt > 6500) {
            onLcDrop();
            return;
          }
          try {
            const p = JSON.stringify({ type: 'lobby-ping', code: myCodeRef.current });
            if (lc.dataChannel?.readyState === 'open') lc.dataChannel.send(p);
            else lc.send(p);
          } catch {
            onLcDrop();
          }
        }, 3000);
      };

      if (lc.open) onLcOpen();
      lc.on('open', onLcOpen);

      lc.on('data', async (raw) => {
        if (token.cancelled) return;
        lastPongAt = Date.now();
        try {
          const msg = await decodePeerPayload(raw);
          if (!msg?.type) return;
          if (msg.type === 'lobby-roster' && Array.isArray(msg.members)) {
            msg.members.forEach((m) => registerMemberRef.current?.(m));
          } else if (msg.type === 'lobby-joined' && msg.member) {
            registerMemberRef.current?.(msg.member);
          } else if (msg.type === 'lobby-left' && msg.code) {
            unregisterMemberRef.current?.(msg.code);
          }
        } catch { /* ignore */ }
      });

      lc.on('close', onLcDrop);
      lc.on('error', onLcDrop);
    };

    joinOrHostSlot(0);

    return () => {
      token.cancelled = true;
      clearInterval(pingTimer);
      clearTimeout(stepTimer);
      tearDownLobby();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, peerEpoch, roomInfo?.hash, scanTick]);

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
        if (s.dlSpeed > s.peakDlSpeed) s.peakDlSpeed = s.dlSpeed;
        if (s.dlWindow === 0 && s.dlSpeed < 1024) s.dlSpeed = 0;
        if (s.ulWindow === 0 && s.ulSpeed < 1024) s.ulSpeed = 0;
        s.dlWindow = 0;
        s.ulWindow = 0;

        for (const [pid, wBytes] of s.peerDlWindow.entries()) {
          const prev = s.peerDlRates.get(pid) || 0;
          s.peerDlRates.set(pid, prev * 0.4 + wBytes * 0.6);
        }
        s.peerDlWindow.clear();

        for (const [idx, entry] of s.inFlight.entries()) {
          const alive = Array.from(entry.peers).some((pid) => connsRef.current[pid]?.open);
          if (!alive || now - entry.updatedAt > 4500) {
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

  /* ---------------- High-Speed Direct Drop Sender (6-Lane P2P or 6-Pipe Sliding-Window Relay) ---------------- */
  const sendFiles = async (peerId, fileList) => {
    const files = Array.from(fileList);
    if (files.some((f) => f.size > 50 * 1024 * 1024)) {
      setDirectLargeTip(true);
    }

    for (const file of files) {
      const conn = connsRef.current[peerId];
      if (!conn?.open) return;

      const isRelay = Boolean(conn.isRelay);
      const peerCode = peerId.replace(PREFIX, '');
      const peerName = peerMetaRef.current[peerId]?.name || 'Thiết bị';
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      if (isRelay && file.size > 25 * 1024 * 1024) {
        onNotify?.('Đang tăng tốc qua 6 luồng Relay E2E (AES-256-GCM)...');
      }

      const blockSize = isRelay ? RELAY_BLOCK_SIZE : getSafeBlockSize(conn);
      const totalChunks = file.size === 0 ? 0 : Math.ceil(file.size / blockSize);
      setTransfers((t) => [{ id, dir: 'out', name: file.name, size: file.size, done: 0, peerName, url: null, speed: 0 }, ...t]);

      sendControl(conn, {
        type: 'file-meta',
        id,
        name: file.name,
        size: file.size,
        mime: file.type,
        from: myName,
        chunkSize: blockSize,
        totalChunks
      });

      if (file.size === 0) {
        sendControl(conn, { type: 'file-end', id, totalChunks: 0 });
        continue;
      }

      const start = performance.now();
      let lastUiTs = 0;

      if (isRelay) {
        // 6-pipe dual-broker (HiveMQ + EMQX) sliding window with selective ACK & retransmit
        const pool = ensureRelayPool();
        await pool.waitUntilReady(2, 450);
        const aes = await getOrDeriveAesKey(peerCode);

        const WINDOW = 18;
        const READ_CACHE = 4 * 1024 * 1024;
        let cacheStart = -1;
        let cacheEnd = -1;
        let cacheBuf = null;

        const readChunkSlice = async (seq) => {
          const offset = seq * blockSize;
          const end = Math.min(file.size, offset + blockSize);
          if (cacheBuf && offset >= cacheStart && end <= cacheEnd) {
            return cacheBuf.subarray(offset - cacheStart, end - cacheStart);
          }
          if (end - offset <= READ_CACHE) {
            const batchEnd = Math.min(file.size, offset + READ_CACHE);
            cacheBuf = new Uint8Array(await file.slice(offset, batchEnd).arrayBuffer());
            cacheStart = offset;
            cacheEnd = batchEnd;
            return cacheBuf.subarray(0, end - offset);
          }
          return new Uint8Array(await file.slice(offset, end).arrayBuffer());
        };

        const ackedSet = new Set();
        const inFlight = new Map();
        let nextSeq = 0;
        let ackedBytes = 0;
        let completedByAck = false;
        let wakeFn = null;
        const triggerWake = () => {
          if (wakeFn) {
            const fn = wakeFn;
            wakeFn = null;
            fn();
          }
        };

        directAckHandlersRef.current.set(id, (ack) => {
          if (Array.isArray(ack.seqs)) {
            for (const s of ack.seqs) {
              if (ackedSet.has(s)) continue;
              ackedSet.add(s);
              const meta = inFlight.get(s);
              if (meta) {
                ackedBytes += meta.len;
                inFlight.delete(s);
              } else {
                const off = s * blockSize;
                ackedBytes += Math.min(file.size - off, blockSize);
              }
            }
          }
          if (ack.complete || ackedSet.size >= totalChunks) {
            completedByAck = true;
            inFlight.clear();
          }
          const nowMs = performance.now();
          if (nowMs - lastUiTs >= 85 || completedByAck) {
            lastUiTs = nowMs;
            const secs = Math.max(0.001, (nowMs - start) / 1000);
            const shownDone = completedByAck ? file.size : Math.min(file.size, ackedBytes);
            patchTransfer(id, { done: shownDone, speed: shownDone / secs });
          }
          triggerWake();
        });

        let pendingEnc = 0;
        let aborted = false;
        const dispatchSeq = async (seq, flipBroker = false) => {
          const slice = await readChunkSlice(seq);
          const offset = seq * blockSize;
          const frame = encodeDirectOffsetFrame(id, offset, seq, slice);
          inFlight.set(seq, { len: slice.byteLength, sentAt: Date.now(), retries: flipBroker ? (inFlight.get(seq)?.retries || 0) + 1 : 0 });
          pendingEnc++;
          encodeBinaryRelayFrame(myCodeRef.current, aes, frame)
            .then((bin) => {
              if (!conn.open || completedByAck || aborted) return;
              pool.publishFrame(peerCode, flipBroker ? seq + 1 : seq, bin, (fb) => {
                const bus = mqttBusRef.current;
                return bus?.connected ? bus.publish(`dnu/fd/v2/inbox/direct/${peerCode}`, fb) : false;
              });
            })
            .catch(() => {})
            .finally(() => {
              pendingEnc--;
              triggerWake();
            });
        };

        try {
          while ((nextSeq < totalChunks || inFlight.size > 0) && !completedByAck && !aborted && conn.open) {
            while (nextSeq < totalChunks && inFlight.size < WINDOW && pendingEnc < 8 && conn.open && !completedByAck && !aborted) {
              await dispatchSeq(nextSeq++, false);
            }

            // Selective retransmit for any chunk unacked > 1.5s
            const nowTs = Date.now();
            for (const [s, meta] of inFlight.entries()) {
              if (completedByAck || aborted || !conn.open) break;
              if (nowTs - meta.sentAt > 1500) {
                if (meta.retries >= 8) {
                  aborted = true;
                  break;
                }
                await dispatchSeq(s, true);
              }
            }

            if (completedByAck || aborted || !conn.open || (nextSeq >= totalChunks && inFlight.size === 0)) break;
            if (inFlight.size >= WINDOW || nextSeq >= totalChunks || pendingEnc >= 8) {
              await Promise.race([
                new Promise((res) => { wakeFn = res; }),
                new Promise((res) => setTimeout(res, 220))
              ]);
            }
            if (pool.getReadyCount() > 0 && inFlight.size >= WINDOW) {
              await pool.waitForPoolDrain(512 * 1024);
            }
          }
        } finally {
          directAckHandlersRef.current.delete(id);
        }

        if (!aborted && conn.open) {
          const totalSecs = Math.max(0.001, (performance.now() - start) / 1000);
          patchTransfer(id, { done: file.size, speed: file.size / totalSecs });
          sendControl(conn, { type: 'file-end', id, totalChunks });
        }
      } else {
        // Multi-lane parallel WebRTC P2P striping (up to 6 channels @ 240 KB SCTP frames)
        const getOpenLanes = () => {
          const arr = (peerLanesRef.current.get(peerId) || []).filter((c) => c.open && !c.isRelay);
          if (arr.length > 0) return arr;
          const primary = connsRef.current[peerId];
          return primary?.open && !primary.isRelay ? [primary] : [];
        };

        const READ_BATCH = 2 * 1024 * 1024;
        let offset = 0;
        let seq = 0;
        let failed = false;

        while (offset < file.size && !failed) {
          const batchEnd = Math.min(file.size, offset + READ_BATCH);
          const batchBuf = new Uint8Array(await file.slice(offset, batchEnd).arrayBuffer());
          let pos = 0;

          while (pos < batchBuf.byteLength) {
            const lanes = getOpenLanes();
            if (lanes.length === 0) {
              failed = true;
              break;
            }
            const endPos = Math.min(batchBuf.byteLength, pos + blockSize);
            const frame = encodeDirectOffsetFrame(id, offset, seq, batchBuf.subarray(pos, endPos));

            // Pick least-buffered open WebRTC lane
            let chosen = lanes[seq % lanes.length];
            let minBuf = chosen.dataChannel?.bufferedAmount || 0;
            if (minBuf > 2 * 1024 * 1024 && lanes.length > 1) {
              for (let k = 1; k < lanes.length; k++) {
                const cand = lanes[(seq + k) % lanes.length];
                const b = cand.dataChannel?.bufferedAmount || 0;
                if (b < minBuf) {
                  minBuf = b;
                  chosen = cand;
                }
              }
            }

            if (chosen.dataChannel && chosen.dataChannel.bufferedAmount >= 6 * 1024 * 1024) {
              await waitForChannelDrain(chosen.dataChannel, 6 * 1024 * 1024, 1536 * 1024);
            }
            if (!chosen.open) continue;

            try {
              if (chosen.dataChannel?.readyState === 'open') chosen.dataChannel.send(frame);
              else chosen.send(frame);
            } catch {
              await waitForChannelDrain(chosen.dataChannel, 2 * 1024 * 1024, 512 * 1024);
              continue;
            }

            offset += endPos - pos;
            pos = endPos;
            seq++;

            if (seq % 12 === 0) {
              await new Promise((r) => setTimeout(r, 0));
            }
            const nowMs = performance.now();
            if (nowMs - lastUiTs >= 85 || offset >= file.size) {
              lastUiTs = nowMs;
              const secs = Math.max(0.001, (nowMs - start) / 1000);
              patchTransfer(id, { done: offset, speed: offset / secs });
            }
          }
        }

        if (!failed) {
          const totalSecs = Math.max(0.001, (performance.now() - start) / 1000);
          patchTransfer(id, { done: offset, speed: offset / totalSecs });
          sendControl(connsRef.current[peerId] || conn, { type: 'file-end', id, totalChunks });
        }
      }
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

  const togglePauseSwarm = async (infoHash) => {
    const s = swarmsRef.current.get(infoHash);
    if (!s) return;
    s.paused = !s.paused;
    if (s.paused) {
      for (const [idx, entry] of s.inFlight.entries()) {
        for (const pid of entry.peers) {
          sendControl(pid, { type: 't-cancel', infoHash, index: idx });
        }
      }
      s.inFlight.clear();
      await s.store.seal().catch(() => {});
    } else {
      scheduleSwarm(infoHash);
    }
    syncSwarmsUI();
  };

  const removeSwarm = async (infoHash) => {
    const s = swarmsRef.current.get(infoHash);
    if (s) {
      for (const [idx, entry] of s.inFlight.entries()) {
        for (const pid of entry.peers) {
          sendControl(pid, { type: 't-cancel', infoHash, index: idx });
        }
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
    const open = Object.values(connsRef.current).filter((c) => c?.open);
    if (!open.length) { onNotify?.('Chưa có thiết bị nào kết nối'); return; }
    open.forEach((c) => sendControl(c, { type: 'msg', text, name: myName }));
    setMessages((m) => [...m, { from: 'Bạn', text, at: Date.now(), mine: true }]);
    setMsgInput('');
  };

  const activeSavedList = savedResumables.filter((entry) => !swarms.some((s) => s.infoHash === entry.meta?.infoHash));
  const pendingDiscovered = discoveredPeers.filter(
    (d) => !peers.some((p) => p.code === d.code)
  );
  const discoveryStatusText =
    discoveryState === 'hub' || discoveryState === 'joined'
      ? `Đang quét tự động · ${roomInfo?.label || 'Cùng Wi-Fi'}`
      : discoveryState === 'none'
      ? roomInfo?.label || 'Nhập Phòng chung hoặc Mã 6 ký tự'
      : 'Đang dò mạng Wi-Fi để tự tìm thiết bị...';

  const applyCustomRoom = (e) => {
    e.preventDefault();
    const cleaned = roomInput.trim();
    if (!cleaned) {
      setRoomMode('wifi');
      setCustomRoomName('');
      setScanTick((n) => n + 1);
      onNotify?.('Đã chuyển về chế độ tự tìm cùng Wi-Fi');
      return;
    }
    setRoomMode('custom');
    setCustomRoomName(cleaned);
    onNotify?.(`Đã vào Phòng chung "${cleaned}" — các máy cùng tên phòng sẽ tự nhận nhau!`);
  };

  const handleSaveTurn = (e) => {
    e.preventDefault();
    if (!turnForm.urls.trim()) {
      localStorage.removeItem(TURN_STORAGE_KEY);
      setTurnForm({ urls: '', username: '', credential: '' });
      setShowNetSettings(false);
      setPeerEpoch((n) => n + 1);
      onNotify?.('Đã xoá TURN tuỳ chỉnh, dùng STUN mặc định.');
      return;
    }
    localStorage.setItem(TURN_STORAGE_KEY, JSON.stringify({
      urls: turnForm.urls.trim(),
      username: turnForm.username.trim(),
      credential: turnForm.credential.trim()
    }));
    setShowNetSettings(false);
    setPeerEpoch((n) => n + 1);
    onNotify?.('Đã lưu TURN Server & khởi động lại kết nối WebRTC!');
  };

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
          <div className="ts-speed-switcher" role="group" aria-label="Chế độ tăng tốc WebRTC">
            <Zap size={13} />
            {Object.values(SPEED_PROFILES).map((prof) => (
              <button
                key={prof.id}
                type="button"
                className={`ts-speed-btn ${speedProfile === prof.id ? 'active' : ''}`}
                onClick={() => changeSpeedProfile(prof.id)}
              >
                {prof.label}
              </button>
            ))}
          </div>

          <span className={`fd-status fd-${status}`}>
            {status === 'online' ? <Wifi size={13} /> : <WifiOff size={13} />}
            <span>{status === 'online' ? `Trực tuyến · ${myCode}` : status === 'error' ? 'Lỗi máy chủ bắt tay' : 'Đang kết nối...'}</span>
          </span>
          <span className={`ts-opfs-badge ${opfsAvailable ? 'ok' : ''}`} title="OPFS SyncAccessHandle ghi đĩa O(1) không nghẽn">
            <HardDrive size={13} />
            <span>{opfsAvailable ? 'OPFS Sync Worker (Siêu tốc)' : 'Chế độ RAM'}</span>
          </span>
        </div>
      </div>

      {/* Auto-Discovery & Shared Room Bar (Works across Same Wi-Fi, Multiple Tabs, or 4G<->Wi-Fi Rooms) */}
      <div className="fd-discovery-bar">
        <div className="fd-discovery-info">
          <span className={`fd-discovery-pill ${discoveryState === 'hub' || discoveryState === 'joined' ? 'ok' : ''}`}>
            <span className="dot" />
            <span>{discoveryStatusText}</span>
          </span>
          <span className="fd-hint">
            {roomMode === 'wifi'
              ? 'Nếu 1 máy dùng 4G hoặc khác mạng Wi-Fi trường, hãy nhập cùng tên Phòng chung bên cạnh.'
              : 'Mọi thiết bị nhập cùng tên Phòng chung sẽ tự nhận nhau bất kể Wi-Fi hay 4G.'}
          </span>
        </div>

        <div className="fd-discovery-controls">
          {roomMode === 'custom' && (
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                setRoomMode('wifi');
                setCustomRoomName('');
                setRoomInput('');
                setScanTick((n) => n + 1);
              }}
            >
              Về Wi-Fi tự động
            </button>
          )}
          <form className="fd-room-form" onSubmit={applyCustomRoom}>
            <input
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value)}
              placeholder="Tên phòng chung (VD: dnu123)"
              aria-label="Tên phòng chung để các máy tự nhận nhau"
            />
            <button type="submit" className="btn-secondary btn-sm">Vào phòng</button>
          </form>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setScanTick((n) => n + 1)}
            title="Quét lại thiết bị cùng mạng"
          >
            <RefreshCw size={13} /> <span>Quét lại</span>
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setShowNetSettings((v) => !v)}
            title="Cấu hình TURN Relay khi mạng trường/4G chặn WebRTC"
          >
            TURN
          </button>
        </div>
      </div>

      {showNetSettings && (
        <form className="fd-turn-panel" onSubmit={handleSaveTurn}>
          <div className="fd-turn-head">
            <strong>Cấu hình TURN Relay dự phòng (tùy chọn cho mạng chặn Symmetric NAT / Firewall)</strong>
            <span className="fd-hint">Nếu 2 máy thấy nhau nhưng kẹt "Đang bắt tay WebRTC", điền TURN server (VD: từ metered.ca miễn phí 20GB).</span>
          </div>
          <div className="fd-turn-fields">
            <input
              value={turnForm.urls}
              onChange={(e) => setTurnForm((f) => ({ ...f, urls: e.target.value }))}
              placeholder="turn:a.relay.metered.ca:443?transport=tcp"
            />
            <input
              value={turnForm.username}
              onChange={(e) => setTurnForm((f) => ({ ...f, username: e.target.value }))}
              placeholder="Username (tuỳ chọn)"
            />
            <input
              type="password"
              value={turnForm.credential}
              onChange={(e) => setTurnForm((f) => ({ ...f, credential: e.target.value }))}
              placeholder="Credential / Password"
            />
            <button type="submit" className="btn-primary btn-sm">Lưu &amp; Áp dụng</button>
          </div>
        </form>
      )}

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
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => releaseSession({ regenerate: true, broadcastBye: true })}
                  title="Giải phóng ID cũ ngay lập tức và tạo mã thiết bị mới"
                >
                  <RefreshCw size={13} /><span>Đổi mã</span>
                </button>
              </div>
              {qr && <img className="fd-qr" src={qr} alt="QR mời kết nối" width={150} height={150} />}
              <p className="fd-hint">Quét QR bằng điện thoại hoặc cùng mở FileDrop trên 1 Wi-Fi / Phòng chung để tự nhận diện.</p>
            </div>

            <div className="fd-peers">
              <div className="fd-peers-head">
                <h3>Thiết bị đã kết nối ({peers.length})</h3>
                <form className="fd-join" onSubmit={(e) => { e.preventDefault(); connectTo(joinInput, false, { force: true }); setJoinInput(''); }}>
                  <input value={joinInput} onChange={(e) => setJoinInput(e.target.value)} placeholder="Mã 6 ký tự / Link" aria-label="Mã thiết bị cần kết nối" />
                  <button type="submit" className="btn-primary btn-sm" disabled={status !== 'online' && !mqttOnline}>Kết nối</button>
                </form>
              </div>

              {pendingDiscovered.length > 0 && (
                <div className="fd-nearby-list">
                  {pendingDiscovered.map((d) => (
                    <div key={d.code} className="fd-nearby-item">
                      <span className="fd-nearby-icon">{d.kind === 'mobile' ? <Smartphone size={16} /> : <Laptop size={16} />}</span>
                      <div className="fd-nearby-meta">
                        <strong>Tìm thấy: {d.name} <span className="mono-text">({d.code})</span></strong>
                        <small>
                          {d.status === 'retry'
                            ? 'Bắt tay WebRTC bị tường lửa chặn — bấm Thử lại hoặc kiểm tra 2 máy cùng Wi-Fi / Phòng chung.'
                            : 'Đang thiết lập kênh P2P (tự chuyển sang Relay E2E vượt tường lửa sau vài giây nếu bị chặn)...'}
                        </small>
                      </div>
                      <button type="button" className="btn-primary btn-sm" onClick={() => connectTo(d.code, false, { force: true })}>
                        {d.status === 'retry' ? 'Thử lại' : 'Kết nối ngay'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {peers.length === 0 ? (
                <div className="fd-empty">
                  <div className="fd-radar"><span /><span /><span /></div>
                  <p>
                    {pendingDiscovered.length > 0
                      ? 'Đã phát hiện thiết bị gần đây — đang hoàn tất bắt tay kết nối...'
                      : 'Đang quét tự động trong cùng mạng Wi-Fi... Hoặc nhập tên Phòng chung / Mã 6 ký tự / quét QR nếu dùng 2 mạng khác nhau (VD: Wi-Fi và 4G).'}
                  </p>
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
                      <span className={`fd-via-pill ${p.via === 'relay' ? 'relay' : 'p2p'}`}>
                        {p.via === 'relay' ? <><ShieldCheck size={11} /> Relay E2E · Vượt NAT</> : <><Zap size={11} /> P2P Trực tiếp</>}
                      </span>
                      <span className="fd-peer-cta"><Upload size={13} /> Thả file hoặc bấm để gửi</span>
                      {p.via === 'relay' && (
                        <button
                          type="button"
                          className="fd-upgrade-btn"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            connectTo(p.code, tab === 'torrent', { force: true });
                            onNotify?.(`Đang thử nâng cấp lên P2P LAN trực tiếp với ${p.name}...`);
                          }}
                        >
                          <RefreshCw size={11} /> Thử nâng cấp P2P
                        </button>
                      )}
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
              <p className="fd-hint"><ShieldCheck size={14} /> File được truyền bằng Raw Binary WebRTC hoặc tự động chuyển sang Relay mã hoá đầu-cuối AES-256-GCM nếu mạng chặn NAT.</p>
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
              <span className="fd-hint">Chia mảnh 256 KB – 4 MB (băm song song SHA-256), truyền đa luồng Raw WebRTC &amp; ghi đĩa OPFS Sync Worker.</span>
              <span className="btn-primary btn-sm">Chọn file để Seed</span>
            </label>

            {/* Join Swarm Box */}
            <div className="ts-join-card">
              <div className="fd-peers-head">
                <h3>Tham gia Swarm / Tải Torrent</h3>
                <span className="fd-hint"><Users size={13} /> {peers.length} peer đã nối</span>
              </div>
              <form
                className="ts-join-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  connectTo(swarmJoinInput, true, { force: true });
                  setSwarmJoinInput('');
                }}
              >
                <input
                  value={swarmJoinInput}
                  onChange={(e) => setSwarmJoinInput(e.target.value)}
                  placeholder="Dán link Swarm hoặc mã 6 ký tự Seeder"
                  aria-label="Link hoặc mã Swarm"
                />
                <button type="submit" className="btn-primary btn-sm" disabled={status !== 'online' && !mqttOnline}>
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

              {(peers.length > 0 || pendingDiscovered.length > 0) && (
                <div className="ts-peer-chips" style={{ marginTop: 4 }}>
                  {peers.map((p) => (
                    <span key={p.id} className="ts-peer-chip seed">
                      {p.name} ({p.code}) · {p.via === 'relay' ? 'Relay E2E' : 'P2P Trực tiếp'}
                    </span>
                  ))}
                  {pendingDiscovered.map((d) => (
                    <button
                      key={d.code}
                      type="button"
                      className="ts-peer-chip fd-chip-btn"
                      onClick={() => connectTo(d.code, true, { force: true })}
                    >
                      {d.name} ({d.code}) · {d.status === 'retry' ? 'Thử nối lại' : 'Đang bắt tay...'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Hashing Progress */}
          {hashProgress && (
            <div className="ts-hashing-bar">
              <div className="ts-hashing-head">
                <span>Đang chia mảnh &amp; băm song song SHA-256 cho <strong>{hashProgress.name}</strong></span>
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
                      onClick={() => sendControl(a.peerId, { type: 't-meta-req', infoHash: a.infoHash })}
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
                          {sw.paused ? 'Tạm dừng' : sw.isComplete ? 'Đang Seed' : sw.endgame ? 'Endgame' : 'Đang tải'}
                        </span>
                        <h4 title={sw.meta.name}>{sw.meta.name}</h4>
                        <span className="ts-ih mono-text">#{sw.infoHash.slice(0, 10)}</span>
                      </div>
                      <div className="ts-storage-pill">
                        <HardDrive size={12} />
                        <span>{storageBadgeLabel(sw.storageMode)}</span>
                      </div>
                    </div>

                    <div className="ts-metrics">
                      <span><b>{sw.pct.toFixed(1)}%</b> ({sw.donePieces}/{sw.meta.pieceCount} mảnh · {fmtBytes(sw.meta.pieceSize)}/mảnh)</span>
                      <span><ArrowDown size={13} /> <b>{fmtBytes(sw.dlSpeed)}/s</b>{sw.peakDlSpeed > 0 ? ` (Đỉnh ${fmtBytes(sw.peakDlSpeed)}/s)` : ''}</span>
                      <span><ArrowUp size={13} /> {fmtBytes(sw.ulSpeed)}/s</span>
                      <span>ETA: <b>{sw.isComplete ? 'Xong' : sw.eta}</b></span>
                      <span><Users size={13} /> {sw.peerList.length} peer ({seedersCount} seeder · {sw.totalLanes} luồng · Raw {Math.round(sw.blockSize / 1024)} KB)</span>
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
                            {p.name} ({p.code}) · {p.pct}% · {p.lanes} luồng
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
                          <p className="fd-hint">Mọi thiết bị tải được mảnh nào sẽ tự động Seed song song đa luồng cho các thiết bị khác trong Swarm.</p>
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
        <div className="fd-error">
          <X size={14} />
          <span>Không kết nối được máy chủ bắt tay PeerJS. Kiểm tra mạng / tường lửa rồi thử lại.</span>
          <button type="button" className="btn-secondary btn-sm" onClick={() => setPeerEpoch((n) => n + 1)}>
            <RefreshCw size={13} /> Kết nối lại
          </button>
        </div>
      )}
    </div>
  );
}
