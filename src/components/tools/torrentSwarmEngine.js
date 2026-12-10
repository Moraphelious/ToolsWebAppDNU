/* ==========================================================================
   Torrent Swarm P2P Engine (100% Client-Side, WebRTC + OPFS Disk Storage)
   - Chia mảnh thích ứng (256 KB – 2 MB) + kiểm tra toàn vẹn SHA-256 từng mảnh.
   - Ghi thẳng xuống ổ đĩa qua OPFS (Origin Private File System) để truyền file
     nhiều GB không tràn RAM, hỗ trợ Pause / Resume sau khi mất mạng / F5.
   - Tự động chọn mảnh hiếm nhất trước (Rarest-First) & re-seed song song đa peer.
   ========================================================================== */

export const SUB_BLOCK = 64 * 1024; // 64 KB — an toàn cho WebRTC SCTP DataChannel
const OPFS_DIR = 'dnu-torrent-swarm';
const STORAGE_KEY = 'dnu-torrent-swarms-v1';

export function choosePieceSize(fileSize) {
  if (fileSize <= 16 * 1024 * 1024) return 256 * 1024;      // 256 KB
  if (fileSize <= 128 * 1024 * 1024) return 512 * 1024;     // 512 KB
  if (fileSize <= 1024 * 1024 * 1024) return 1024 * 1024;   // 1 MB
  return 2 * 1024 * 1024;                                   // 2 MB (multi-GB)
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

/* ---------------- SHA-256 & Torrent Metadata ---------------- */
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

  for (let i = 0; i < pieceCount; i++) {
    const start = i * pieceSize;
    const end = Math.min(file.size, start + pieceSize);
    const buf = file.size === 0 ? new ArrayBuffer(0) : await file.slice(start, end).arrayBuffer();
    pieceHashes[i] = await sha256Hex(buf, 32);
    if (onProgress && (i % 4 === 0 || i === pieceCount - 1)) {
      onProgress(i + 1, pieceCount);
    }
    if (i % 4 === 3) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  const manifestStr = `${file.name}|${file.size}|${pieceSize}|${pieceHashes.join('')}`;
  const infoHash = await sha256Hex(new TextEncoder().encode(manifestStr), 40);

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
export function selectNextPiece({ pieceCount, have, inFlightSet, peerBitfields, targetPeerId }) {
  const targetBf = peerBitfields.get(targetPeerId);
  if (!targetBf) return -1;

  let minRarity = Infinity;
  let candidates = [];

  for (let i = 0; i < pieceCount; i++) {
    if (hasPiece(have, i)) continue;
    if (inFlightSet && inFlightSet.has(i)) continue;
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
    this.ramChunks = new Map(); // byteOffset -> Uint8Array (memory fallback)
    this._writeChain = Promise.resolve();
  }

  async init() {
    if (this.sourceFile) {
      this.mode = 'source-file';
      return this.mode;
    }
    if (isOpfsSupported()) {
      try {
        const root = await navigator.storage.getDirectory();
        this.dir = await root.getDirectoryHandle(OPFS_DIR, { create: true });
        this.handle = await this.dir.getFileHandle(`${this.infoHash}.part`, { create: true });
        if (typeof this.handle.createWritable === 'function') {
          const testW = await this.handle.createWritable({ keepExistingData: true });
          await testW.close();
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

  writeAt(byteOffset, data) {
    if (this.mode === 'source-file') return Promise.resolve();
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (this.mode === 'opfs' && this.handle) {
      const task = async () => {
        const w = await this.handle.createWritable({ keepExistingData: true });
        try {
          await w.write({ type: 'write', position: byteOffset, data: bytes });
        } finally {
          await w.close();
        }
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

  async readPiece(index, totalSize) {
    const start = index * this.pieceSize;
    const end = totalSize !== undefined ? Math.min(totalSize, start + this.pieceSize) : start + this.pieceSize;
    if (this.mode === 'source-file' && this.sourceFile) {
      return this.sourceFile.slice(start, end).arrayBuffer();
    }
    if (this.mode === 'opfs' && this.handle) {
      await this._writeChain.catch(() => {});
      const f = await this.handle.getFile();
      return f.slice(start, end).arrayBuffer();
    }
    const chunk = this.ramChunks.get(start);
    if (!chunk) throw new Error(`Missing piece ${index} in memory`);
    return chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength);
  }

  async exportFile(name, mime = 'application/octet-stream') {
    if (this.mode === 'source-file' && this.sourceFile) {
      return this.sourceFile;
    }
    if (this.mode === 'opfs' && this.handle) {
      await this._writeChain.catch(() => {});
      return this.handle.getFile();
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
    if (this.mode === 'opfs' && this.dir) {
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
