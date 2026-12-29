/* ==========================================================================
   High-Speed Torrent Swarm P2P Engine (100% Client-Side, WebRTC + OPFS Worker)
   - OPFS Dedicated Worker (FileSystemSyncAccessHandle) cho I/O O(1) không
     copy file tạm mỗi mảnh và kiểm tra SHA-256 trên luồng nền (Zero-Copy).
   - Binary Frame Codec thô (header 36 byte) bỏ qua BinaryPack & Double-Chunking.
   - Event-driven backpressure (bufferedamountlow) + Multi-Lane DataChannels.
   ========================================================================== */

export const SUB_BLOCK = 64 * 1024;
const OPFS_DIR = 'dnu-torrent-swarm';
const STORAGE_KEY = 'dnu-torrent-swarms-v1';

export const SPEED_PROFILES = {
  standard: { id: 'standard', label: 'Chuẩn (1 luồng)', lanes: 1, maxPerPeer: 6, maxTotal: 12 },
  turbo: { id: 'turbo', label: 'Turbo (3 luồng)', lanes: 3, maxPerPeer: 14, maxTotal: 28 },
  max: { id: 'max', label: 'Max Speed (6 luồng)', lanes: 6, maxPerPeer: 24, maxTotal: 48 }
};

export function choosePieceSize(fileSize) {
  if (fileSize <= 8 * 1024 * 1024) return 256 * 1024;       // 256 KB
  if (fileSize <= 64 * 1024 * 1024) return 512 * 1024;      // 512 KB
  if (fileSize <= 512 * 1024 * 1024) return 1024 * 1024;    // 1 MB
  if (fileSize <= 2 * 1024 * 1024 * 1024) return 2 * 1024 * 1024; // 2 MB
  return 4 * 1024 * 1024;                                   // 4 MB (> 2 GB)
}

export function fmtBytes(b) {
  if (b === undefined || b === null || Number.isNaN(b)) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = Math.max(0, b);
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : i >= 3 ? 2 : 1)} ${units[i]}`;
}

export function fmtEta(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  if (m < 60) return `${m}p ${s}s`;
  const h = Math.floor(m / 60);
  return `${h}g ${m % 60}p`;
}

/* ---------------- Binary Wire Frame Codec & SCTP Flow Control ---------------- */
const FRAME_MAGIC_0 = 0x44; // 'D'
const FRAME_MAGIC_1 = 0x54; // 'T'
const FRAME_TORRENT_BLOCK = 1;
const FRAME_DIRECT_CHUNK = 2;
const FRAME_DIRECT_OFFSET = 3;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function hexToBytes20(hex40) {
  const out = new Uint8Array(20);
  for (let i = 0; i < 20; i++) {
    out[i] = parseInt(hex40.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

export function bytes20ToHex(u8, offset = 0) {
  let out = '';
  for (let i = 0; i < 20; i++) {
    out += u8[offset + i].toString(16).padStart(2, '0');
  }
  return out;
}

export function encodeBlockFrame(infoHash40, pieceIndex, offset, totalLen, chunkBytes) {
  const payload = chunkBytes instanceof Uint8Array ? chunkBytes : new Uint8Array(chunkBytes);
  const frame = new Uint8Array(36 + payload.byteLength);
  frame[0] = FRAME_MAGIC_0;
  frame[1] = FRAME_MAGIC_1;
  frame[2] = FRAME_TORRENT_BLOCK;
  frame[3] = 0;
  for (let i = 0; i < 20; i++) {
    frame[4 + i] = parseInt(infoHash40.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  const dv = new DataView(frame.buffer);
  dv.setUint32(24, pieceIndex, false);
  dv.setUint32(28, offset, false);
  dv.setUint32(32, totalLen, false);
  frame.set(payload, 36);
  return frame;
}

export function encodeDirectChunkFrame(transferId, chunkBytes) {
  const idBytes = textEncoder.encode(transferId);
  const idLen = Math.min(255, idBytes.byteLength);
  const payload = chunkBytes instanceof Uint8Array ? chunkBytes : new Uint8Array(chunkBytes);
  const frame = new Uint8Array(4 + idLen + payload.byteLength);
  frame[0] = FRAME_MAGIC_0;
  frame[1] = FRAME_MAGIC_1;
  frame[2] = FRAME_DIRECT_CHUNK;
  frame[3] = idLen;
  frame.set(idBytes.subarray(0, idLen), 4);
  frame.set(payload, 4 + idLen);
  return frame;
}

export function encodeDirectOffsetFrame(transferId, byteOffset, seq, chunkBytes) {
  const idBytes = textEncoder.encode(transferId);
  const idLen = Math.min(255, idBytes.byteLength);
  const payload = chunkBytes instanceof Uint8Array ? chunkBytes : new Uint8Array(chunkBytes);
  const frame = new Uint8Array(4 + idLen + 12 + payload.byteLength);
  frame[0] = FRAME_MAGIC_0;
  frame[1] = FRAME_MAGIC_1;
  frame[2] = FRAME_DIRECT_OFFSET;
  frame[3] = idLen;
  frame.set(idBytes.subarray(0, idLen), 4);
  const dv = new DataView(frame.buffer);
  const hi = Math.floor(byteOffset / 0x100000000);
  const lo = byteOffset >>> 0;
  dv.setUint32(4 + idLen, hi, false);
  dv.setUint32(4 + idLen + 4, lo, false);
  dv.setUint32(4 + idLen + 8, seq >>> 0, false);
  frame.set(payload, 4 + idLen + 12);
  return frame;
}

export function decodeBinaryFrame(arrayBufferOrView) {
  const u8 =
    arrayBufferOrView instanceof Uint8Array
      ? arrayBufferOrView
      : ArrayBuffer.isView(arrayBufferOrView)
      ? new Uint8Array(arrayBufferOrView.buffer, arrayBufferOrView.byteOffset, arrayBufferOrView.byteLength)
      : new Uint8Array(arrayBufferOrView);
  if (u8.byteLength < 4 || u8[0] !== FRAME_MAGIC_0 || u8[1] !== FRAME_MAGIC_1) {
    return null;
  }
  const kind = u8[2];
  if (kind === FRAME_TORRENT_BLOCK && u8.byteLength >= 36) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    return {
      kind: 't-block',
      infoHash: bytes20ToHex(u8, 4),
      index: dv.getUint32(24, false),
      offset: dv.getUint32(28, false),
      total: dv.getUint32(32, false),
      chunk: u8.subarray(36)
    };
  }
  if (kind === FRAME_DIRECT_CHUNK) {
    const idLen = u8[3];
    if (u8.byteLength < 4 + idLen) return null;
    return {
      kind: 'file-chunk',
      id: textDecoder.decode(u8.subarray(4, 4 + idLen)),
      chunk: u8.subarray(4 + idLen)
    };
  }
  if (kind === FRAME_DIRECT_OFFSET) {
    const idLen = u8[3];
    if (u8.byteLength < 4 + idLen + 12) return null;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const hi = dv.getUint32(4 + idLen, false);
    const lo = dv.getUint32(4 + idLen + 4, false);
    const seq = dv.getUint32(4 + idLen + 8, false);
    return {
      kind: 'file-offset',
      id: textDecoder.decode(u8.subarray(4, 4 + idLen)),
      offset: hi * 0x100000000 + lo,
      seq,
      chunk: u8.subarray(4 + idLen + 12)
    };
  }
  return null;
}

export function getSafeBlockSize(conn) {
  const maxMsg = conn?.peerConnection?.sctp?.maxMessageSize || 131072;
  return Math.min(240 * 1024, Math.max(32 * 1024, Math.floor((maxMsg - 1024) / 1024) * 1024));
}

export function waitForChannelDrain(dc, highWater = 8 * 1024 * 1024, lowWater = 2 * 1024 * 1024) {
  if (!dc || dc.readyState !== 'open' || dc.bufferedAmount < highWater) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    try {
      dc.bufferedAmountLowThreshold = lowWater;
    } catch {
      // Older implementations may not allow setting dynamically
    }
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      dc.removeEventListener('bufferedamountlow', done);
      dc.removeEventListener('close', done);
      dc.removeEventListener('error', done);
      resolve();
    };
    const timer = setTimeout(done, 100);
    dc.addEventListener('bufferedamountlow', done, { once: true });
    dc.addEventListener('close', done, { once: true });
    dc.addEventListener('error', done, { once: true });
  });
}

/* ---------------- Bitfield Helpers ---------------- */
export function createBitfield(pieceCount, fillAll = false) {
  const bytes = Math.ceil(pieceCount / 8);
  const bf = new Uint8Array(bytes);
  if (fillAll && pieceCount > 0) {
    bf.fill(0xff);
    const extra = pieceCount % 8;
    if (extra !== 0) {
      bf[bytes - 1] = (1 << extra) - 1;
    }
  }
  return bf;
}

export function hasPiece(bf, idx) {
  if (!bf || idx < 0) return false;
  const byteIdx = idx >> 3;
  if (byteIdx >= bf.length) return false;
  return (bf[byteIdx] & (1 << (idx & 7))) !== 0;
}

export function setPiece(bf, idx) {
  if (!bf || idx < 0) return;
  const byteIdx = idx >> 3;
  if (byteIdx < bf.length) {
    bf[byteIdx] |= 1 << (idx & 7);
  }
}

export function countPieces(bf, pieceCount) {
  if (!bf || !pieceCount) return 0;
  let total = 0;
  for (let i = 0; i < pieceCount; i++) {
    if ((bf[i >> 3] & (1 << (i & 7))) !== 0) total++;
  }
  return total;
}

export function bitfieldToBase64(bf) {
  if (!bf) return '';
  let bin = '';
  for (let i = 0; i < bf.length; i++) {
    bin += String.fromCharCode(bf[i]);
  }
  return btoa(bin);
}

export function base64ToBitfield(str, pieceCount) {
  const bf = createBitfield(pieceCount, false);
  if (!str) return bf;
  try {
    const bin = atob(str);
    const len = Math.min(bf.length, bin.length);
    for (let i = 0; i < len; i++) {
      bf[i] = bin.charCodeAt(i);
    }
  } catch {
    // ignore corrupt base64
  }
  return bf;
}

/* ---------------- Parallel SHA-256 & Torrent Metadata ---------------- */
export async function sha256Hex(bufferOrTypedArray, hexChars = 32) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Trình duyệt không hỗ trợ Web Crypto SHA-256 (cần HTTPS hoặc localhost).');
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bufferOrTypedArray);
  const bytes = new Uint8Array(digest);
  let out = '';
  const needBytes = Math.min(bytes.length, Math.ceil(hexChars / 2));
  for (let i = 0; i < needBytes; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out.slice(0, hexChars);
}

export async function createTorrentMeta(file, onProgress) {
  const pieceSize = choosePieceSize(file.size);
  const pieceCount = Math.max(1, Math.ceil(file.size / pieceSize));
  const pieceHashes = new Array(pieceCount);
  const BATCH = 4;

  let doneCount = 0;
  for (let startIdx = 0, batchIdx = 0; startIdx < pieceCount; startIdx += BATCH, batchIdx++) {
    const endIdx = Math.min(pieceCount, startIdx + BATCH);
    const tasks = [];
    for (let i = startIdx; i < endIdx; i++) {
      tasks.push(
        (async () => {
          const s = i * pieceSize;
          const e = Math.min(file.size, s + pieceSize);
          const buf = file.size === 0 ? new ArrayBuffer(0) : await file.slice(s, e).arrayBuffer();
          pieceHashes[i] = await sha256Hex(buf, 32);
        })()
      );
    }
    await Promise.all(tasks);
    doneCount = endIdx;
    if (onProgress) onProgress(doneCount, pieceCount);
    if (batchIdx % 4 === 3 && doneCount < pieceCount) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const manifestStr = `${file.name}|${file.size}|${pieceSize}|${pieceHashes.join('')}`;
  const infoHash = await sha256Hex(textEncoder.encode(manifestStr), 40);

  return {
    version: 1,
    infoHash,
    name: file.name,
    size: file.size,
    mime: file.type || 'application/octet-stream',
    pieceSize,
    pieceCount,
    pieceHashes,
    createdAt: Date.now()
  };
}

/* ---------------- Rarest-First Piece Scheduler ---------------- */
export function selectNextPiece({
  pieceCount,
  have,
  inFlightSet,
  verifyingSet,
  peerBitfields,
  targetPeerId,
  allowInFlight = false
}) {
  const targetBf = peerBitfields.get(targetPeerId);
  if (!targetBf) return -1;

  let minRarity = Infinity;
  let candidates = [];

  for (let i = 0; i < pieceCount; i++) {
    if (hasPiece(have, i)) continue;
    if (verifyingSet && verifyingSet.has(i)) continue;
    if (!allowInFlight && inFlightSet && inFlightSet.has(i)) continue;
    if (!hasPiece(targetBf, i)) continue;

    let count = 0;
    for (const bf of peerBitfields.values()) {
      if (hasPiece(bf, i)) count++;
    }
    if (count < minRarity) {
      minRarity = count;
      candidates = [i];
    } else if (count === minRarity) {
      candidates.push(i);
    }
  }

  if (candidates.length === 0) return -1;
  return candidates[Math.floor(Math.random() * candidates.length)];
}

/* ---------------- Singleton OPFS Sync Worker Bridge ---------------- */
let sharedWorker = null;
let workerFailed = false;
let nextReqId = 1;
const workerPending = new Map();

function getOpfsWorker() {
  if (workerFailed || typeof Worker === 'undefined') return null;
  if (sharedWorker) return sharedWorker;
  try {
    const w = new Worker(new URL('./opfsStoreWorker.js', import.meta.url));
    w.onmessage = (ev) => {
      const msg = ev.data || {};
      const entry = workerPending.get(msg.id);
      if (!entry) return;
      workerPending.delete(msg.id);
      if (msg.ok || msg.mismatch) {
        entry.resolve(msg);
      } else {
        entry.reject(new Error(msg.error || 'OPFS worker operation failed'));
      }
    };
    w.onerror = (err) => {
      workerFailed = true;
      for (const [, p] of workerPending.entries()) {
        p.reject(new Error(err?.message || 'OPFS worker crashed'));
      }
      workerPending.clear();
      sharedWorker = null;
    };
    sharedWorker = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

function callWorker(payload, transfer = []) {
  const w = getOpfsWorker();
  if (!w) return Promise.reject(new Error('Worker unavailable'));
  const id = nextReqId++;
  return new Promise((resolve, reject) => {
    workerPending.set(id, { resolve, reject });
    try {
      w.postMessage({ ...payload, id }, transfer);
    } catch (err) {
      workerPending.delete(id);
      reject(err);
    }
  });
}

/* ---------------- OPFS Disk-Backed Piece Store ---------------- */
export function isOpfsSupported() {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.storage && typeof navigator.storage.getDirectory === 'function')
  );
}

export class PieceStore {
  constructor(infoHash, pieceSize, sourceFile = null) {
    this.infoHash = infoHash;
    this.pieceSize = pieceSize;
    this.sourceFile = sourceFile;
    this.mode = sourceFile ? 'source-file' : 'memory';
    this.handle = null;
    this.dir = null;
    this._writable = null;
    this.sealed = false;
    this.sealedFile = null;
    this.ramChunks = new Map();
    this._writeChain = Promise.resolve();
  }

  async init() {
    if (this.sourceFile) {
      this.mode = 'source-file';
      return this.mode;
    }
    if (isOpfsSupported()) {
      // Tier 1: Dedicated Web Worker with FileSystemSyncAccessHandle (O(1) pwrite + worker SHA-256)
      try {
        await callWorker({ op: 'init', infoHash: this.infoHash });
        this.mode = 'opfs-worker';
        return this.mode;
      } catch {
        // Worker SyncAccessHandle not supported -> try persistent main-thread writable
      }

      // Tier 2: Main-thread persistent FileSystemWritableFileStream
      try {
        const root = await navigator.storage.getDirectory();
        this.dir = await root.getDirectoryHandle(OPFS_DIR, { create: true });
        this.handle = await this.dir.getFileHandle(`${this.infoHash}.part`, { create: true });
        if (typeof this.handle.createWritable === 'function') {
          this._writable = await this.handle.createWritable({ keepExistingData: true });
          this.mode = 'opfs';
          return this.mode;
        }
      } catch {
        // Fallback smoothly to memory
      }
    }
    this.mode = 'memory';
    return this.mode;
  }

  async _ensureOpfsFileHandle() {
    if (this.handle) return this.handle;
    const root = await navigator.storage.getDirectory();
    this.dir = await root.getDirectoryHandle(OPFS_DIR, { create: true });
    this.handle = await this.dir.getFileHandle(`${this.infoHash}.part`, { create: true });
    return this.handle;
  }

  writeAt(byteOffset, data) {
    if (this.mode === 'source-file') return Promise.resolve();
    this.sealed = false;
    this.sealedFile = null;

    if (this.mode === 'opfs-worker') {
      const view = data instanceof Uint8Array ? data : new Uint8Array(data);
      const exactBuf =
        view.byteOffset === 0 && view.byteLength === view.buffer.byteLength
          ? view.buffer
          : view.slice().buffer;
      return callWorker(
        { op: 'write', infoHash: this.infoHash, offset: byteOffset, buffer: exactBuf },
        [exactBuf]
      );
    }

    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (this.mode === 'opfs' && this.handle) {
      const task = async () => {
        if (!this._writable) {
          this._writable = await this.handle.createWritable({ keepExistingData: true });
        }
        await this._writable.write({ type: 'write', position: byteOffset, data: bytes });
      };
      this._writeChain = this._writeChain.then(task, task);
      return this._writeChain;
    }

    this.ramChunks.set(byteOffset, new Uint8Array(bytes));
    return Promise.resolve();
  }

  writePiece(index, data) {
    return this.writeAt(index * this.pieceSize, data);
  }

  async writeVerifiedPiece(index, uint8Array, expectedHash) {
    this.sealed = false;
    this.sealedFile = null;

    if (this.mode === 'opfs-worker') {
      const exactBuf =
        uint8Array.byteOffset === 0 && uint8Array.byteLength === uint8Array.buffer.byteLength
          ? uint8Array.buffer
          : uint8Array.slice().buffer;
      const res = await callWorker(
        {
          op: 'writeVerified',
          infoHash: this.infoHash,
          offset: index * this.pieceSize,
          buffer: exactBuf,
          expectedHash
        },
        [exactBuf]
      );
      return !res?.mismatch;
    }

    const actual = await sha256Hex(uint8Array, 32);
    if (actual !== expectedHash) return false;
    await this.writePiece(index, uint8Array);
    return true;
  }

  async readPiece(index, totalSize) {
    const start = index * this.pieceSize;
    const end = totalSize !== undefined ? Math.min(totalSize, start + this.pieceSize) : start + this.pieceSize;
    const length = Math.max(0, end - start);

    if (this.mode === 'source-file' && this.sourceFile) {
      return this.sourceFile.slice(start, end).arrayBuffer();
    }

    if (this.mode === 'opfs-worker') {
      if (this.sealed && this.sealedFile) {
        return this.sealedFile.slice(start, end).arrayBuffer();
      }
      const res = await callWorker({ op: 'read', infoHash: this.infoHash, offset: start, length });
      return res.buffer;
    }

    if (this.mode === 'opfs' && this.handle) {
      const task = async () => {
        if (this._writable) {
          await this._writable.close();
          this._writable = null;
        }
        const f = await this.handle.getFile();
        return f.slice(start, end).arrayBuffer();
      };
      const p = this._writeChain.then(task, task);
      this._writeChain = p.then(() => {}, () => {});
      return p;
    }

    const chunk = this.ramChunks.get(start);
    if (!chunk) throw new Error(`Missing piece ${index} in memory`);
    return chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength);
  }

  async seal() {
    if (this.mode === 'source-file') {
      this.sealed = true;
      return;
    }
    if (this.mode === 'opfs-worker') {
      if (!this.sealed) {
        await callWorker({ op: 'seal', infoHash: this.infoHash });
        const fh = await this._ensureOpfsFileHandle();
        this.sealedFile = await fh.getFile();
        this.sealed = true;
      }
      return;
    }
    if (this.mode === 'opfs' && this.handle) {
      await this._writeChain.catch(() => {});
      if (this._writable) {
        await this._writable.close();
        this._writable = null;
      }
      this.sealedFile = await this.handle.getFile();
      this.sealed = true;
    }
  }

  async exportFile(name, mime = 'application/octet-stream') {
    if (this.mode === 'source-file' && this.sourceFile) {
      return this.sourceFile;
    }
    if (this.mode === 'opfs-worker' || (this.mode === 'opfs' && this.handle)) {
      await this.seal();
      return this.sealedFile || (await (await this._ensureOpfsFileHandle()).getFile());
    }
    const parts = Array.from(this.ramChunks.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, bytes]) => bytes);
    return new Blob(parts, { type: mime });
  }

  async saveToUserDisk(name, mime = 'application/octet-stream') {
    const fileOrBlob = await this.exportFile(name, mime);
    if (typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function') {
      try {
        const handle = await window.showSaveFilePicker({ suggestedName: name });
        const writable = await handle.createWritable();
        await fileOrBlob.stream().pipeTo(writable);
        return true;
      } catch (err) {
        if (err && err.name === 'AbortError') return false;
      }
    }
    if (typeof document !== 'undefined') {
      const url = URL.createObjectURL(fileOrBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
    }
    return true;
  }

  async cleanup() {
    await this._writeChain.catch(() => {});
    this.ramChunks.clear();
    this.sealed = false;
    this.sealedFile = null;
    if (this.mode === 'opfs-worker') {
      try {
        await callWorker({ op: 'delete', infoHash: this.infoHash });
      } catch {
        // ignore
      }
      return;
    }
    if (this._writable) {
      try {
        await this._writable.close();
      } catch {
        // ignore
      }
      this._writable = null;
    }
    if (this.dir) {
      try {
        await this.dir.removeEntry(`${this.infoHash}.part`);
      } catch {
        // Already removed or absent
      }
    }
  }
}

/* ---------------- Saved Swarm Resume Registry (localStorage) ---------------- */
export function loadSavedSwarms() {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveSwarmProgress(meta, haveBitfield, seeders = []) {
  if (typeof localStorage === 'undefined' || !meta?.infoHash) return;
  try {
    const list = loadSavedSwarms().filter((s) => s.meta?.infoHash !== meta.infoHash);
    list.unshift({
      meta,
      haveB64: bitfieldToBase64(haveBitfield),
      seeders: Array.from(new Set(seeders)).slice(0, 12),
      updatedAt: Date.now()
    });
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 10)));
  } catch {
    // Ignore storage quota overflow
  }
}

export function removeSavedSwarm(infoHash) {
  if (typeof localStorage === 'undefined' || !infoHash) return;
  try {
    const next = loadSavedSwarms().filter((s) => s.meta?.infoHash !== infoHash);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}
