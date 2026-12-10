/* Dedicated Web Worker for high-speed OPFS SyncAccessHandle I/O & off-thread SHA-256 verification.
 * ZERO external imports so Webpack bundles it as a self-contained worker asset. */

let rootDir = null;
const handles = new Map(); // infoHash -> { fileHandle, syncHandle }

async function ensureDir() {
  if (rootDir) return rootDir;
  if (!self.navigator?.storage?.getDirectory) {
    throw new Error('OPFS not supported in worker');
  }
  const root = await self.navigator.storage.getDirectory();
  rootDir = await root.getDirectoryHandle('dnu-torrent-swarm', { create: true });
  return rootDir;
}

async function ensureSync(infoHash) {
  const existing = handles.get(infoHash);
  if (existing?.syncHandle) return existing;
  const dir = await ensureDir();
  const fileHandle = await dir.getFileHandle(`${infoHash}.part`, { create: true });
  if (typeof fileHandle.createSyncAccessHandle !== 'function') {
    throw new Error('createSyncAccessHandle not supported');
  }
  const syncHandle = await fileHandle.createSyncAccessHandle();
  const entry = { fileHandle, syncHandle };
  handles.set(infoHash, entry);
  return entry;
}

async function sha256Hex32(buffer) {
  if (!self.crypto?.subtle) {
    throw new Error('Web Crypto subtle unavailable in worker');
  }
  const digest = await self.crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < 16; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

self.onmessage = async (event) => {
  const msg = event.data || {};
  const { id, op, infoHash } = msg;
  try {
    if (op === 'init') {
      await ensureSync(infoHash);
      self.postMessage({ id, ok: true });
      return;
    }

    if (op === 'write') {
      const { offset, buffer } = msg;
      const { syncHandle } = await ensureSync(infoHash);
      const view = new Uint8Array(buffer);
      syncHandle.write(view, { at: offset });
      self.postMessage({ id, ok: true });
      return;
    }

    if (op === 'writeVerified') {
      const { offset, buffer, expectedHash } = msg;
      const actual = await sha256Hex32(buffer);
      if (actual !== expectedHash) {
        self.postMessage({ id, ok: false, mismatch: true });
        return;
      }
      const { syncHandle } = await ensureSync(infoHash);
      const view = new Uint8Array(buffer);
      syncHandle.write(view, { at: offset });
      self.postMessage({ id, ok: true });
      return;
    }

    if (op === 'read') {
      const { offset, length } = msg;
      const { syncHandle } = await ensureSync(infoHash);
      const view = new Uint8Array(length);
      const bytesRead = syncHandle.read(view, { at: offset });
      const out = bytesRead === length ? view.buffer : view.buffer.slice(0, bytesRead);
      self.postMessage({ id, ok: true, buffer: out }, [out]);
      return;
    }

    if (op === 'seal') {
      const entry = handles.get(infoHash);
      if (entry?.syncHandle) {
        try {
          entry.syncHandle.flush();
        } finally {
          entry.syncHandle.close();
          handles.delete(infoHash);
        }
      }
      self.postMessage({ id, ok: true });
      return;
    }

    if (op === 'delete') {
      const entry = handles.get(infoHash);
      if (entry?.syncHandle) {
        try {
          entry.syncHandle.close();
        } catch {
          // ignore
        }
        handles.delete(infoHash);
      }
      const dir = await ensureDir();
      try {
        await dir.removeEntry(`${infoHash}.part`);
      } catch (err) {
        if (err?.name !== 'NotFoundError') throw err;
      }
      self.postMessage({ id, ok: true });
      return;
    }

    self.postMessage({ id, ok: false, error: `Unknown op: ${op}` });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || String(err) });
  }
};
