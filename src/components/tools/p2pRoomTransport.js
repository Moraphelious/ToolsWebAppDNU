/* ==========================================================================
   Serverless Multi-Transport Discovery & E2E-Encrypted WSS Relay Transport
   1. Pure-JS MQTT 3.1.1 over WebSocket client (zero external npm packages).
      Tries multiple public WSS brokers (EMQX -> HiveMQ -> Mosquitto).
   2. Ephemeral ECDH P-256 + AES-256-GCM End-to-End Encryption per peer pair
      for the Relay fallback when direct WebRTC UDP is blocked by Firewall/NAT.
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

function buildMqttConnect(clientId) {
  const proto = encodeUtf8Field('MQTT');
  const idField = encodeUtf8Field(clientId);
  const remLen = proto.length + 4 + idField.length;
  const remHdr = encodeVarInt(remLen);
  const pkt = new Uint8Array(1 + remHdr.length + remLen);
  let p = 0;
  pkt[p++] = 0x10; // CONNECT
  pkt.set(remHdr, p); p += remHdr.length;
  pkt.set(proto, p); p += proto.length;
  pkt[p++] = 0x04; // Protocol level 4 (3.1.1)
  pkt[p++] = 0x02; // Clean session
  pkt[p++] = 0x00; // Keepalive MSB
  pkt[p++] = 0x1e; // Keepalive LSB = 30s
  pkt.set(idField, p);
  return pkt;
}

function buildMqttSubscribe(pktId, topic) {
  const topicField = encodeUtf8Field(topic);
  const remLen = 2 + topicField.length + 1;
  const remHdr = encodeVarInt(remLen);
  const pkt = new Uint8Array(1 + remHdr.length + remLen);
  let p = 0;
  pkt[p++] = 0x82; // SUBSCRIBE (QoS 1 header flag)
  pkt.set(remHdr, p); p += remHdr.length;
  pkt[p++] = (pktId >> 8) & 0xff;
  pkt[p++] = pktId & 0xff;
  pkt.set(topicField, p); p += topicField.length;
  pkt[p++] = 0x00; // Requested QoS 0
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
  constructor({ clientId, onOpen, onMessage, onClose }) {
    this.clientId = clientId;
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
      // Retry loop after delay if offline/blocked
      setTimeout(() => !this.closed && this._connectBroker(0), 6000);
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
    }, 3500);

    ws.onopen = () => {
      if (this.closed || this.ws !== ws) return;
      try {
        ws.send(buildMqttConnect(this.clientId));
      } catch {
        // ignore
      }
    };

    ws.onmessage = (ev) => {
      if (this.closed || this.ws !== ws) return;
      const chunk = ev.data instanceof ArrayBuffer ? new Uint8Array(ev.data) : new Uint8Array(0);
      if (chunk.length === 0) return;

      // Append to stream buffer
      const merged = new Uint8Array(this.rxBuf.length + chunk.length);
      merged.set(this.rxBuf, 0);
      merged.set(chunk, this.rxBuf.length);
      this.rxBuf = merged;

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
          // CONNACK accepted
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
          }, 22000);
          this.onOpen?.(url);
        } else if (pktType === 3 && body.length >= 2) {
          // PUBLISH
          const qos = (hdr >> 1) & 0x03;
          const tLen = (body[0] << 8) | body[1];
          let off = 2 + tLen;
          if (off <= body.length) {
            const topic = dec.decode(body.subarray(2, off));
            if (qos > 0) off += 2; // skip packetId if broker delivered QoS>0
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
        setTimeout(() => !this.closed && this._connectBroker(0), 2000);
      }
    };

    ws.onerror = handleDrop;
    ws.onclose = handleDrop;
  }

  subscribe(topic) {
    this.subs.add(topic);
    if (this.connected && this.ws?.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(buildMqttSubscribe(this.pktId++, topic));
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

  close() {
    this.closed = true;
    this.connected = false;
    clearInterval(this.pingTimer);
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(new Uint8Array([0xe0, 0x00])); // DISCONNECT
        }
        this.ws.close();
      } catch { /* noop */ }
      this.ws = null;
    }
  }
}
