/* ==========================================================================
   Serverless Multi-Transport Discovery & E2E-Encrypted WSS Relay Transport
   1. Pure-JS MQTT 3.1.1 over WebSocket client (zero external npm packages):
      - Supports MQTT Last Will & Testament (LWT) so page resets/crashes free IDs.
      - Supports raw binary PUBLISH frames + ws.bufferedAmount backpressure.
      - Multi-broker failover (EMQX -> HiveMQ -> Mosquitto over TLS port 443).
   2. Ephemeral ECDH P-256 + AES-256-GCM End-to-End Encryption per peer pair
      with compact binary DE1 framing (zero Base64/JSON overhead).
   ========================================================================== */

const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt'
];

const enc = new TextEncoder();
const dec = new TextDecoder();

export function u8ToB64(u8) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode(...u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function b64ToU8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/* ---------------- Ephemeral ECDH P-256 + AES-256-GCM ---------------- */
export async function createSessionEcdh() {
  if (!crypto?.subtle) return null;
  try {
    const pair = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveKey']
    );
    const rawPub = await crypto.subtle.exportKey('raw', pair.publicKey);
    return {
      privateKey: pair.privateKey,
      pubB64: u8ToB64(new Uint8Array(rawPub))
    };
  } catch {
    return null;
  }
}

export async function derivePairAesKey(myPrivateKey, theirPubB64) {
  if (!crypto?.subtle || !myPrivateKey || !theirPubB64) return null;
  try {
    const theirRaw = b64ToU8(theirPubB64);
    const theirKey = await crypto.subtle.importKey(
      'raw',
      theirRaw,
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      []
    );
    return await crypto.subtle.deriveKey(
      { name: 'ECDH', public: theirKey },
      myPrivateKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  } catch {
    return null;
  }
}

export async function encryptRelayEnvelope(aesKey, payloadU8) {
  if (!aesKey || !crypto?.subtle) {
    return { e2e: false, data: u8ToB64(payloadU8) };
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, payloadU8);
  return {
    e2e: true,
    iv: u8ToB64(iv),
    data: u8ToB64(new Uint8Array(cipher))
  };
}

export async function decryptRelayEnvelope(aesKey, envObj) {
  if (!envObj || typeof envObj.data !== 'string') return null;
  if (!envObj.e2e) return b64ToU8(envObj.data);
  if (!aesKey || !crypto?.subtle || !envObj.iv) return null;
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: b64ToU8(envObj.iv) },
      aesKey,
      b64ToU8(envObj.data)
    );
    return new Uint8Array(plain);
  } catch {
    return null;
  }
}

/* ---------------- Compact Binary DE1 Relay Frame (Zero Base64 Bloat) ----------------
 * Layout:
 *   [0..2]  Magic 'D','E','1' (0x44, 0x45, 0x31)
 *   [3..8]  6-byte uppercase ASCII sender code (padded with 0x20 if shorter)
 *   [9]     Flags: 0x01 = AES-256-GCM encrypted (12B IV follows), 0x00 = plain fallback
 *   If encrypted: [10..21] IV (12B), [22..end] ciphertext
 *   If plaintext: [10..end] raw payload
 */
export async function encodeBinaryRelayFrame(fromCode6, aesKey, payloadU8) {
  const code = String(fromCode6 || '').toUpperCase().padEnd(6, ' ').slice(0, 6);
  const canEncrypt = Boolean(aesKey && crypto?.subtle);

  if (!canEncrypt) {
    const out = new Uint8Array(10 + payloadU8.byteLength);
    out[0] = 0x44; out[1] = 0x45; out[2] = 0x31;
    for (let i = 0; i < 6; i++) out[3 + i] = code.charCodeAt(i);
    out[9] = 0x00;
    out.set(payloadU8, 10);
    return out;
  }

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, payloadU8);
  const cipherU8 = new Uint8Array(cipher);
  const out = new Uint8Array(22 + cipherU8.byteLength);
  out[0] = 0x44; out[1] = 0x45; out[2] = 0x31;
  for (let i = 0; i < 6; i++) out[3 + i] = code.charCodeAt(i);
  out[9] = 0x01;
  out.set(iv, 10);
  out.set(cipherU8, 22);
  return out;
}

export function peekBinaryRelaySender(rawU8) {
  if (!rawU8 || rawU8.byteLength < 10) return '';
  if (rawU8[0] !== 0x44 || rawU8[1] !== 0x45 || rawU8[2] !== 0x31) return '';
  let s = '';
  for (let i = 0; i < 6; i++) s += String.fromCharCode(rawU8[3 + i]);
  return s.trim().toUpperCase();
}

export async function decodeBinaryRelayFrame(rawU8, getAesKeyByCode) {
  if (!rawU8 || rawU8.byteLength < 10) return null;
  if (rawU8[0] !== 0x44 || rawU8[1] !== 0x45 || rawU8[2] !== 0x31) return null;
  let code = '';
  for (let i = 0; i < 6; i++) code += String.fromCharCode(rawU8[3 + i]);
  code = code.trim().toUpperCase();
  const flags = rawU8[9];
  if ((flags & 0x01) === 0) {
    return { from: code, plain: rawU8.subarray(10) };
  }
  if (rawU8.byteLength < 22 || !crypto?.subtle) return null;
  const aesKey = await getAesKeyByCode(code);
  if (!aesKey) return null;
  try {
    const iv = rawU8.subarray(10, 22);
    const cipher = rawU8.subarray(22);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, cipher);
    return { from: code, plain: new Uint8Array(plain) };
  } catch {
    return null;
  }
}

/* ---------------- Minimal Pure-JS MQTT 3.1.1 WebSocket Client ---------------- */
function encodeVarInt(n) {
  const out = [];
  let v = n;
  do {
    let digit = v & 0x7f;
    v >>= 7;
    if (v > 0) digit |= 0x80;
    out.push(digit);
  } while (v > 0);
  return out;
}

function encodeUtf8Field(str) {
  const bytes = enc.encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function buildMqttConnect(clientId, will) {
  const proto = encodeUtf8Field('MQTT');
  const idField = encodeUtf8Field(clientId);
  const hasWill = Boolean(will?.topic);
  const willTopic = hasWill ? encodeUtf8Field(will.topic) : new Uint8Array(0);
  const willPayload = hasWill ? encodeUtf8Field(String(will.payload || '')) : new Uint8Array(0);

  const remLen = proto.length + 4 + idField.length + willTopic.length + willPayload.length;
  const remHdr = encodeVarInt(remLen);
  const pkt = new Uint8Array(1 + remHdr.length + remLen);
  let p = 0;
  pkt[p++] = 0x10; // CONNECT
  pkt.set(remHdr, p); p += remHdr.length;
  pkt.set(proto, p); p += proto.length;
  pkt[p++] = 0x04; // Protocol level 4 (3.1.1)
  pkt[p++] = hasWill ? 0x06 : 0x02; // Clean session + Will Flag (QoS 0, non-retain)
  pkt[p++] = 0x00; // Keepalive MSB
  pkt[p++] = 0x14; // Keepalive LSB = 20s (faster disconnect/LWT detection)
  pkt.set(idField, p); p += idField.length;
  if (hasWill) {
    pkt.set(willTopic, p); p += willTopic.length;
    pkt.set(willPayload, p);
  }
  return pkt;
}

function buildMqttSubscribe(pktId, topic) {
  const topicField = encodeUtf8Field(topic);
  const remLen = 2 + topicField.length + 1;
  const remHdr = encodeVarInt(remLen);
  const pkt = new Uint8Array(1 + remHdr.length + remLen);
  let p = 0;
  pkt[p++] = 0x82; // SUBSCRIBE
  pkt.set(remHdr, p); p += remHdr.length;
  pkt[p++] = (pktId >> 8) & 0xff;
  pkt[p++] = pktId & 0xff;
  pkt.set(topicField, p); p += topicField.length;
  pkt[p++] = 0x00; // Requested QoS 0
  return pkt;
}

function buildMqttUnsubscribe(pktId, topic) {
  const topicField = encodeUtf8Field(topic);
  const remLen = 2 + topicField.length;
  const remHdr = encodeVarInt(remLen);
  const pkt = new Uint8Array(1 + remHdr.length + remLen);
  let p = 0;
  pkt[p++] = 0xa2; // UNSUBSCRIBE
  pkt.set(remHdr, p); p += remHdr.length;
  pkt[p++] = (pktId >> 8) & 0xff;
  pkt[p++] = pktId & 0xff;
  pkt.set(topicField, p);
  return pkt;
}

function buildMqttPublish(topic, payloadBytes) {
  const topicField = encodeUtf8Field(topic);
  const payload = payloadBytes instanceof Uint8Array ? payloadBytes : enc.encode(String(payloadBytes));
  const remLen = topicField.length + payload.length;
  const remHdr = encodeVarInt(remLen);
  const pkt = new Uint8Array(1 + remHdr.length + remLen);
  let p = 0;
  pkt[p++] = 0x30; // PUBLISH QoS 0
  pkt.set(remHdr, p); p += remHdr.length;
  pkt.set(topicField, p); p += topicField.length;
  pkt.set(payload, p);
  return pkt;
}

export class MqttWssBus {
  constructor({ clientId, will = null, onOpen, onMessage, onClose }) {
    this.clientId = clientId;
    this.will = will;
    this.onOpen = onOpen;
    this.onMessage = onMessage;
    this.onClose = onClose;
    this.ws = null;
    this.connected = false;
    this.closed = false;
    this.brokerIdx = 0;
    this.pktId = 1;
    this.pingTimer = null;
    this.rxBuf = new Uint8Array(0);
    this.subs = new Set();
  }

  start() {
    if (this.closed) return;
    this._connectBroker(0);
  }

  _connectBroker(idx) {
    if (this.closed) return;
    if (idx >= MQTT_BROKERS.length) {
      setTimeout(() => !this.closed && this._connectBroker(0), 4000);
      return;
    }
    this.brokerIdx = idx;
    const url = MQTT_BROKERS[idx];
    let ws;
    let settled = false;

    try {
      ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';
    } catch {
      this._connectBroker(idx + 1);
      return;
    }
    this.ws = ws;
    this.rxBuf = new Uint8Array(0);

    const connTimeout = setTimeout(() => {
      if (!settled && !this.closed) {
        settled = true;
        try { ws.close(); } catch { /* noop */ }
        this._connectBroker(idx + 1);
      }
    }, 2200);

    ws.onopen = () => {
      if (this.closed || this.ws !== ws) return;
      try {
        ws.send(buildMqttConnect(this.clientId, this.will));
      } catch {
        // ignore
      }
    };

    ws.onmessage = (ev) => {
      if (this.closed || this.ws !== ws) return;
      const chunk = ev.data instanceof ArrayBuffer ? new Uint8Array(ev.data) : new Uint8Array(0);
      if (chunk.length === 0) return;

      if (this.rxBuf.length === 0) {
        this.rxBuf = chunk;
      } else {
        const merged = new Uint8Array(this.rxBuf.length + chunk.length);
        merged.set(this.rxBuf, 0);
        merged.set(chunk, this.rxBuf.length);
        this.rxBuf = merged;
      }

      while (this.rxBuf.length >= 2) {
        const hdr = this.rxBuf[0];
        let mult = 1;
        let remLen = 0;
        let pos = 1;
        let needMore = false;
        while (true) {
          if (pos >= this.rxBuf.length) { needMore = true; break; }
          const byte = this.rxBuf[pos++];
          remLen += (byte & 0x7f) * mult;
          if ((byte & 0x80) === 0) break;
          mult *= 128;
          if (mult > 128 * 128 * 128) break;
        }
        if (needMore || this.rxBuf.length < pos + remLen) break;

        const body = this.rxBuf.subarray(pos, pos + remLen);
        this.rxBuf = this.rxBuf.subarray(pos + remLen);

        const pktType = hdr >> 4;
        if (pktType === 2 && body.length >= 2 && body[1] === 0) {
          settled = true;
          clearTimeout(connTimeout);
          this.connected = true;
          for (const t of this.subs) {
            ws.send(buildMqttSubscribe(this.pktId++, t));
          }
          clearInterval(this.pingTimer);
          this.pingTimer = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              try { ws.send(new Uint8Array([0xc0, 0x00])); } catch { /* noop */ }
            }
          }, 14000);
          this.onOpen?.(url);
        } else if (pktType === 3 && body.length >= 2) {
          const qos = (hdr >> 1) & 0x03;
          const tLen = (body[0] << 8) | body[1];
          let off = 2 + tLen;
          if (off <= body.length) {
            const topic = dec.decode(body.subarray(2, off));
            if (qos > 0) off += 2;
            if (off <= body.length) {
              const payload = body.subarray(off);
              this.onMessage?.(topic, payload);
            }
          }
        }
      }
    };

    const handleDrop = () => {
      clearTimeout(connTimeout);
      clearInterval(this.pingTimer);
      if (this.ws !== ws) return;
      const wasConnected = this.connected;
      this.connected = false;
      if (this.closed) return;
      if (!settled) {
        settled = true;
        this._connectBroker(idx + 1);
      } else if (wasConnected) {
        this.onClose?.();
        setTimeout(() => !this.closed && this._connectBroker(0), 1200);
      }
    };

    ws.onerror = handleDrop;
    ws.onclose = handleDrop;
  }

  subscribe(topic) {
    if (!topic) return;
    const isNew = !this.subs.has(topic);
    this.subs.add(topic);
    if (isNew && this.connected && this.ws?.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(buildMqttSubscribe(this.pktId++, topic));
      } catch { /* noop */ }
    }
  }

  unsubscribe(topic) {
    if (!topic || !this.subs.has(topic)) return;
    this.subs.delete(topic);
    if (this.connected && this.ws?.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(buildMqttUnsubscribe(this.pktId++, topic));
      } catch { /* noop */ }
    }
  }

  publish(topic, payloadOrStr) {
    if (!this.connected || this.ws?.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(buildMqttPublish(topic, payloadOrStr));
      return true;
    } catch {
      return false;
    }
  }

  getBufferedAmount() {
    return this.ws?.bufferedAmount || 0;
  }

  async waitForDrain(highWater = 768 * 1024, lowWater = 256 * 1024) {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN || ws.bufferedAmount < highWater) return;
    const deadline = performance.now() + 300;
    while (
      !this.closed &&
      this.connected &&
      this.ws === ws &&
      ws.readyState === WebSocket.OPEN &&
      ws.bufferedAmount > lowWater &&
      performance.now() < deadline
    ) {
      await new Promise((r) => setTimeout(r, 8));
    }
  }

  close(finalMessages = []) {
    this.closed = true;
    this.connected = false;
    clearInterval(this.pingTimer);
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          for (const msg of finalMessages) {
            if (msg?.topic) {
              this.ws.send(buildMqttPublish(msg.topic, msg.payload));
            }
          }
          this.ws.send(new Uint8Array([0xe0, 0x00])); // DISCONNECT after queued bye frames
        }
        this.ws.close(1000);
      } catch { /* noop */ }
      this.ws = null;
    }
  }
}

/* ---------------- Multi-Socket Dual-Broker Parallel Data Relay Pool ----------------
 * Opens 6 parallel MQTT-WSS pipes across HiveMQ + EMQX on demand so E2E Relay transfers
 * saturate multi-broker bandwidth instead of stalling on a single public WebSocket.
 */
const POOL_SLOTS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt'
];

export class RelayDataPool {
  constructor({ code, onBinaryPacket }) {
    this.code = String(code || '').toUpperCase();
    this.onBinaryPacket = onBinaryPacket;
    this.closed = false;
    this.started = false;
    this.lanes = POOL_SLOTS.map((url, idx) => ({
      idx,
      url,
      ws: null,
      connected: false,
      rxBuf: new Uint8Array(0),
      pktId: 1,
      pingTimer: null
    }));
  }

  ensureStarted() {
    if (this.closed || this.started) return;
    this.started = true;
    for (const lane of this.lanes) {
      this._connectLane(lane);
    }
  }

  _connectLane(lane) {
    if (this.closed) return;
    let ws;
    try {
      ws = new WebSocket(lane.url, 'mqtt');
      ws.binaryType = 'arraybuffer';
    } catch {
      return;
    }
    lane.ws = ws;
    lane.rxBuf = new Uint8Array(0);
    lane.connected = false;

    ws.onopen = () => {
      if (this.closed || lane.ws !== ws) return;
      try {
        ws.send(buildMqttConnect(`dnup_${this.code}_${lane.idx}_${Math.random().toString(36).slice(2, 6)}`, null));
      } catch { /* noop */ }
    };

    ws.onmessage = (ev) => {
      if (this.closed || lane.ws !== ws) return;
      const chunk = ev.data instanceof ArrayBuffer ? new Uint8Array(ev.data) : new Uint8Array(0);
      if (chunk.length === 0) return;

      if (lane.rxBuf.length === 0) {
        lane.rxBuf = chunk;
      } else {
        const merged = new Uint8Array(lane.rxBuf.length + chunk.length);
        merged.set(lane.rxBuf, 0);
        merged.set(chunk, lane.rxBuf.length);
        lane.rxBuf = merged;
      }

      while (lane.rxBuf.length >= 2) {
        const hdr = lane.rxBuf[0];
        let mult = 1;
        let remLen = 0;
        let pos = 1;
        let needMore = false;
        while (true) {
          if (pos >= lane.rxBuf.length) { needMore = true; break; }
          const byte = lane.rxBuf[pos++];
          remLen += (byte & 0x7f) * mult;
          if ((byte & 0x80) === 0) break;
          mult *= 128;
          if (mult > 128 * 128 * 128) break;
        }
        if (needMore || lane.rxBuf.length < pos + remLen) break;

        const body = lane.rxBuf.subarray(pos, pos + remLen);
        lane.rxBuf = lane.rxBuf.subarray(pos + remLen);

        const pktType = hdr >> 4;
        if (pktType === 2 && body.length >= 2 && body[1] === 0) {
          lane.connected = true;
          try {
            ws.send(buildMqttSubscribe(lane.pktId++, `dnu/fd/v2/bin/${this.code}/${lane.idx}`));
          } catch { /* noop */ }
          clearInterval(lane.pingTimer);
          lane.pingTimer = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              try { ws.send(new Uint8Array([0xc0, 0x00])); } catch { /* noop */ }
            }
          }, 15000);
        } else if (pktType === 3 && body.length >= 2) {
          const qos = (hdr >> 1) & 0x03;
          const tLen = (body[0] << 8) | body[1];
          let off = 2 + tLen;
          if (qos > 0) off += 2;
          if (off <= body.length) {
            const payloadCopy = new Uint8Array(body.subarray(off));
            this.onBinaryPacket?.(payloadCopy);
          }
        }
      }
    };

    const onDrop = () => {
      clearInterval(lane.pingTimer);
      if (lane.ws !== ws) return;
      lane.connected = false;
      if (!this.closed) {
        setTimeout(() => !this.closed && this._connectLane(lane), 1800);
      }
    };
    ws.onerror = onDrop;
    ws.onclose = onDrop;
  }

  getReadyCount() {
    let n = 0;
    for (const l of this.lanes) {
      if (l.connected && l.ws?.readyState === WebSocket.OPEN) n++;
    }
    return n;
  }

  async waitUntilReady(minLanes = 2, timeoutMs = 1500) {
    this.ensureStarted();
    const deadline = performance.now() + timeoutMs;
    while (!this.closed && this.getReadyCount() < minLanes && performance.now() < deadline) {
      await new Promise((r) => setTimeout(r, 40));
    }
    return this.getReadyCount();
  }

  publishFrame(targetCode, seqHint, binU8, fallbackPublishFn) {
    const cleanTarget = String(targetCode || '').toUpperCase();
    const ready = this.lanes.filter((l) => l.connected && l.ws?.readyState === WebSocket.OPEN);
    if (ready.length === 0) {
      return fallbackPublishFn ? fallbackPublishFn(binU8) : false;
    }

    // Pick lowest-buffered ready lane rotated by seqHint
    let chosen = ready[seqHint % ready.length];
    if ((chosen.ws?.bufferedAmount || 0) > 384 * 1024) {
      let best = chosen;
      for (let k = 0; k < ready.length; k++) {
        const cand = ready[(seqHint + k) % ready.length];
        if ((cand.ws?.bufferedAmount || 0) < (best.ws?.bufferedAmount || 0)) {
          best = cand;
        }
      }
      chosen = best;
    }

    try {
      chosen.ws.send(buildMqttPublish(`dnu/fd/v2/bin/${cleanTarget}/${chosen.idx}`, binU8));
      return true;
    } catch {
      return fallbackPublishFn ? fallbackPublishFn(binU8) : false;
    }
  }

  async waitForPoolDrain(highWaterPerLane = 512 * 1024) {
    const deadline = performance.now() + 250;
    while (!this.closed && performance.now() < deadline) {
      const hasRoom = this.lanes.some(
        (l) => l.connected && l.ws?.readyState === WebSocket.OPEN && (l.ws.bufferedAmount || 0) < highWaterPerLane
      );
      if (hasRoom || this.getReadyCount() === 0) return;
      await new Promise((r) => setTimeout(r, 10));
    }
  }

  close() {
    this.closed = true;
    for (const lane of this.lanes) {
      lane.connected = false;
      clearInterval(lane.pingTimer);
      if (lane.ws) {
        try {
          if (lane.ws.readyState === WebSocket.OPEN) {
            lane.ws.send(new Uint8Array([0xe0, 0x00]));
          }
          lane.ws.close(1000);
        } catch { /* noop */ }
        lane.ws = null;
      }
    }
  }
}
