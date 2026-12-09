import { useState, useRef, useEffect } from 'react';
import {
  Download, Music, Film, Link2, ClipboardPaste, X, Sun, Moon,
  Search, CheckCircle2, AlertCircle, Upload, Trash2, Play,
  FileAudio, FileVideo, Image as ImageIcon, RefreshCw, ShieldAlert
} from 'lucide-react';

// ================= PURE-JS AUDIO ENCODERS & DEMUXERS =================

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDuration(sec) {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function sanitizeFilename(raw, fallback = 'media-download') {
  const cleaned = (raw || '')
    .replace(/[?#].*$/, '')
    .replace(/[^a-zA-Z0-9._-\u00C0-\u024F\u1E00-\u1EFF]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return cleaned || fallback;
}

// Encode Web Audio AudioBuffer -> 16-bit PCM WAV Blob (Stereo or Mono)
function audioBufferToWavBlob(audioBuffer, forceMono = false) {
  const srcChannels = audioBuffer.numberOfChannels;
  const outChannels = forceMono ? 1 : Math.min(2, srcChannels);
  const sampleRate = audioBuffer.sampleRate;
  const numFrames = audioBuffer.length;
  const bytesPerSample = 2;
  const blockAlign = outChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numFrames * blockAlign;

  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, outChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  const chData = [];
  for (let c = 0; c < srcChannels; c++) {
    chData.push(audioBuffer.getChannelData(c));
  }

  let offset = 44;
  if (outChannels === 1 && srcChannels > 1) {
    // Clean Mono downmix
    for (let i = 0; i < numFrames; i++) {
      let sum = 0;
      for (let c = 0; c < srcChannels; c++) sum += chData[c][i];
      const sample = Math.max(-1, Math.min(1, sum / srcChannels));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  } else {
    for (let i = 0; i < numFrames; i++) {
      for (let c = 0; c < outChannels; c++) {
        const sample = Math.max(-1, Math.min(1, chData[c][i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

// Pure-JS MPEG-TS Elementary Audio Demuxer (Extracts raw ADTS .aac or .mp3 from HLS .ts segments)
function demuxMpegTsAudio(tsUint8) {
  let syncOffset = 0;
  for (let i = 0; i < Math.min(376, tsUint8.length - 188); i++) {
    if (tsUint8[i] === 0x47 && tsUint8[i + 188] === 0x47) {
      syncOffset = i;
      break;
    }
  }

  let pmtPid = -1;
  let audioPid = -1;
  let audioExt = 'aac';
  const audioChunks = [];

  for (let p = syncOffset; p + 188 <= tsUint8.length; p += 188) {
    if (tsUint8[p] !== 0x47) continue;
    const pusi = (tsUint8[p + 1] & 0x40) !== 0;
    const pid = ((tsUint8[p + 1] & 0x1f) << 8) | tsUint8[p + 2];
    const adapt = (tsUint8[p + 3] >> 4) & 0x03;
    if (adapt === 0 || adapt === 2) continue;

    let pos = p + 4;
    if (adapt === 3) {
      pos += 1 + tsUint8[p + 4];
    }
    if (pos >= p + 188) continue;

    if (pid === 0) {
      if (pusi) pos += 1 + tsUint8[pos];
      if (pos + 8 >= p + 188) continue;
      const secLen = ((tsUint8[pos + 1] & 0x0f) << 8) | tsUint8[pos + 2];
      const end = Math.min(p + 188, pos + 3 + secLen - 4);
      for (let i = pos + 8; i + 4 <= end; i += 4) {
        const progNum = (tsUint8[i] << 8) | tsUint8[i + 1];
        if (progNum !== 0) {
          pmtPid = ((tsUint8[i + 2] & 0x1f) << 8) | tsUint8[i + 3];
        }
      }
    } else if (pid === pmtPid && pmtPid !== -1) {
      if (pusi) pos += 1 + tsUint8[pos];
      if (pos + 12 >= p + 188) continue;
      const secLen = ((tsUint8[pos + 1] & 0x0f) << 8) | tsUint8[pos + 2];
      const progInfoLen = ((tsUint8[pos + 10] & 0x0f) << 8) | tsUint8[pos + 11];
      const end = Math.min(p + 188, pos + 3 + secLen - 4);
      for (let i = pos + 12 + progInfoLen; i + 5 <= end; ) {
        const st = tsUint8[i];
        const ePid = ((tsUint8[i + 1] & 0x1f) << 8) | tsUint8[i + 2];
        const esLen = ((tsUint8[i + 3] & 0x0f) << 8) | tsUint8[i + 4];
        // 0x0f = ADTS AAC, 0x03 / 0x04 = MPEG Audio (MP3)
        if (st === 0x0f || st === 0x03 || st === 0x04) {
          audioPid = ePid;
          audioExt = st === 0x0f ? 'aac' : 'mp3';
        }
        i += 5 + esLen;
      }
    } else if (pid === audioPid && audioPid !== -1) {
      if (pusi && pos + 9 < p + 188 && tsUint8[pos] === 0x00 && tsUint8[pos + 1] === 0x00 && tsUint8[pos + 2] === 0x01) {
        const pesHeaderLen = tsUint8[pos + 8];
        pos += 9 + pesHeaderLen;
      }
      if (pos < p + 188) {
        audioChunks.push(tsUint8.subarray(pos, p + 188));
      }
    }
  }

  const totalLen = audioChunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of audioChunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  return { bytes: merged, ext: audioExt };
}

// Parse HLS Master or Media Playlist (.m3u8)
function parseHlsManifest(manifestText, manifestUrl) {
  const lines = manifestText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const isEncrypted = lines.some(
    (l) => l.startsWith('#EXT-X-KEY:') && !l.includes('METHOD=NONE')
  );

  const variants = [];
  const audioRenditions = [];
  const segments = [];
  let initMapUrl = null;
  let totalDuration = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    if (line.startsWith('#EXT-X-MEDIA:') && line.includes('TYPE=AUDIO') && line.includes('URI="')) {
      const uriMatch = line.match(/URI="([^"]+)"/);
      const nameMatch = line.match(/NAME="([^"]+)"/);
      if (uriMatch) {
        audioRenditions.push({
          name: nameMatch ? nameMatch[1] : 'Audio Track',
          url: new URL(uriMatch[1], manifestUrl).toString()
        });
      }
    }

    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      const resMatch = line.match(/RESOLUTION=(\d+x\d+)/);
      const bwMatch = line.match(/BANDWIDTH=(\d+)/);
      const nextUri = lines[i + 1];
      if (nextUri && !nextUri.startsWith('#')) {
        const bw = bwMatch ? Number(bwMatch[1]) : 0;
        const res = resMatch ? resMatch[1] : 'Auto';
        const height = resMatch ? Number(res.split('x')[1]) : 0;
        variants.push({
          label: `${res} (${(bw / 1000000).toFixed(2)} Mbps)`,
          resolution: res,
          height,
          bandwidth: bw,
          url: new URL(nextUri, manifestUrl).toString()
        });
        i++;
      }
    } else if (line.startsWith('#EXT-X-MAP:')) {
      const m = line.match(/URI="([^"]+)"/);
      if (m) initMapUrl = new URL(m[1], manifestUrl).toString();
    } else if (line.startsWith('#EXTINF:')) {
      const durMatch = line.match(/#EXTINF:([\d.]+)/);
      const segDur = durMatch ? parseFloat(durMatch[1]) : 0;
      const segUri = lines[i + 1];
      if (segUri && !segUri.startsWith('#')) {
        totalDuration += segDur;
        segments.push({
          duration: segDur,
          url: new URL(segUri, manifestUrl).toString()
        });
        i++;
      }
    }
  }

  variants.sort((a, b) => b.height - a.height || b.bandwidth - a.bandwidth);

  return {
    isEncrypted,
    isMaster: variants.length > 0,
    variants,
    audioRenditions,
    initMapUrl,
    segments,
    totalDuration
  };
}

function parseYouTubeId(urlStr) {
  try {
    const u = new URL(urlStr);
    if (u.hostname.includes('youtu.be')) {
      return u.pathname.split('/').filter(Boolean)[0] || null;
    }
    if (u.hostname.includes('youtube.com')) {
      if (u.searchParams.get('v')) return u.searchParams.get('v');
      const parts = u.pathname.split('/').filter(Boolean);
      const sIdx = parts.findIndex((p) => p === 'shorts' || p === 'embed');
      if (sIdx !== -1 && parts[sIdx + 1]) return parts[sIdx + 1];
    }
  } catch {}
  return null;
}

const VERIFIED_SAMPLES = [
  {
    label: 'Phim ngắn Sintel (Có thoại & nhạc - Test Tách Audio)',
    url: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/f/f1/Sintel_movie_4K.webm/Sintel_movie_4K.webm.240p.vp9.webm'
  },
  {
    label: 'Stream HLS Đa Độ Phân Giải (.m3u8 240p–1080p)',
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'
  },
  {
    label: 'Video Ngắn CC0 (.MP4 1.1MB)',
    url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4'
  },
  {
    label: 'File Âm Thanh (.MP3)',
    url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-audio/t-rex-roar.mp3'
  }
];

export default function StandaloneDownloaderApp() {
  const [theme, setTheme] = useState('dark');
  const [activeTab, setActiveTab] = useState('url'); // 'url' | 'local'

  // URL Input & Output Mode
  const [urlInput, setUrlInput] = useState('');
  const [downloadMode, setDownloadMode] = useState('video'); // 'video' | 'audio'
  const [audioFormat, setAudioFormat] = useState('wav-stereo'); // 'wav-stereo' | 'wav-mono' | 'native'

  // Analysis State
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  // HLS options when analysis.kind === 'hls'
  const [selectedVariantUrl, setSelectedVariantUrl] = useState('');
  const [hlsMaxSegments, setHlsMaxSegments] = useState(6); // default 6 segments (~60s) or 0 for full VOD

  // Local Video -> Audio Extractor State
  const localInputRef = useRef(null);
  const [localFile, setLocalFile] = useState(null);

  // Active & Completed Download Jobs Queue
  const [jobs, setJobs] = useState([]);
  const abortMapRef = useRef({});

  useEffect(() => {
    document.documentElement.setAttribute('data-dl-theme', theme);
  }, [theme]);

  const updateJob = (jobId, patch) => {
    setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, ...patch } : j)));
  };

  const triggerBrowserSave = (blobUrl, filename) => {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // Decode any ArrayBuffer (MP4/WebM/AAC/MP3) into WAV PCM 16-bit via Web Audio API
  const decodeBufferToWav = async (arrayBuffer, forceMono) => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const copyBuf = arrayBuffer.slice(0);
      const decoded = await ctx.decodeAudioData(copyBuf);
      return audioBufferToWavBlob(decoded, forceMono);
    } finally {
      try {
        await ctx.close();
      } catch {}
    }
  };

  // Analyze pasted URL
  const handleAnalyzeUrl = async (e, overrideUrl = null) => {
    if (e) e.preventDefault();
    setErrorMsg('');
    setAnalysis(null);

    let target = (overrideUrl ?? urlInput).trim();
    if (!target) {
      setErrorMsg('Vui lòng dán đường dẫn URL cần phân tích.');
      return;
    }
    if (!/^https?:\/\//i.test(target)) {
      target = 'https://' + target;
      setUrlInput(target);
    }

    let parsedUrl;
    try {
      parsedUrl = new URL(target);
    } catch {
      setErrorMsg('Định dạng URL không hợp lệ.');
      return;
    }

    setIsAnalyzing(true);
    const host = parsedUrl.hostname.toLowerCase();
    const pathLower = parsedUrl.pathname.toLowerCase();
    const baseName = sanitizeFilename(parsedUrl.pathname.split('/').pop() || host);

    try {
      // 1. Detect YouTube URL -> Show official oEmbed metadata, embed preview & thumbnail + transparent notice
      const ytId = parseYouTubeId(target);
      if (ytId) {
        let metaTitle = `YouTube Video (${ytId})`;
        let author = 'YouTube';
        try {
          const oembedRes = await fetch(
            `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${ytId}`)}&format=json`
          );
          if (oembedRes.ok) {
            const data = await oembedRes.json();
            metaTitle = data.title || metaTitle;
            author = data.author_name || author;
          }
        } catch {}

        setAnalysis({
          kind: 'youtube',
          url: target,
          videoId: ytId,
          title: metaTitle,
          author,
          embedUrl: `https://www.youtube.com/embed/${ytId}`,
          thumbMax: `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`,
          thumbHq: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
        });
        setIsAnalyzing(false);
        return;
      }

      // 2. Detect VTV watch page (non-direct .mp4/.m3u8 web article/TV page)
      if (
        (host.includes('vtv.vn') || host.includes('vtvgo.vn')) &&
        !pathLower.endsWith('.m3u8') &&
        !pathLower.endsWith('.mp4')
      ) {
        setAnalysis({
          kind: 'platform-page',
          platform: 'VTV / VTVGo',
          url: target,
          title: baseName
        });
        setIsAnalyzing(false);
        return;
      }

      // 3. Detect HLS Playlist (.m3u8)
      if (pathLower.endsWith('.m3u8') || target.toLowerCase().includes('.m3u8')) {
        const res = await fetch(target);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!text.includes('#EXTM3U')) {
          throw new Error('URL không trả về tệp danh sách phát HLS (#EXTM3U) hợp lệ.');
        }

        const parsed = parseHlsManifest(text, target);
        let initialVariant = target;
        let segmentCount = parsed.segments.length;
        let totalDur = parsed.totalDuration;

        if (parsed.isMaster && parsed.variants.length > 0) {
          // Pick middle/480p or 720p variant by default for fast smooth downloading
          const preferred =
            parsed.variants.find((v) => v.height === 480 || v.height === 720) ||
            parsed.variants[0];
          initialVariant = preferred.url;

          try {
            const subRes = await fetch(initialVariant);
            if (subRes.ok) {
              const subParsed = parseHlsManifest(await subRes.text(), initialVariant);
              segmentCount = subParsed.segments.length;
              totalDur = subParsed.totalDuration;
              if (subParsed.isEncrypted) parsed.isEncrypted = true;
            }
          } catch {}
        }

        setSelectedVariantUrl(initialVariant);
        setAnalysis({
          kind: 'hls',
          url: target,
          title: baseName.replace(/\.m3u8$/i, '') || 'hls-stream',
          isEncrypted: parsed.isEncrypted,
          isMaster: parsed.isMaster,
          variants: parsed.variants,
          audioRenditions: parsed.audioRenditions,
          segmentCount,
          totalDuration: totalDur
        });
        setIsAnalyzing(false);
        return;
      }

      // 4. Direct Video or Audio File URL -> Probe HEAD / Range
      let contentType = '';
      let contentLength = 0;

      try {
        const headRes = await fetch(target, { method: 'HEAD' });
        if (headRes.ok) {
          contentType = (headRes.headers.get('content-type') || '').toLowerCase();
          contentLength = Number(headRes.headers.get('content-length') || 0);
        }
      } catch {
        // Some servers block HEAD but allow GET; we verify below
      }

      const isAudioExt = /\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i.test(pathLower);
      const isVideoExt = /\.(mp4|webm|mov|m4v|ogv)$/i.test(pathLower);

      const mediaKind =
        contentType.startsWith('audio/') || isAudioExt
          ? 'direct-audio'
          : contentType.startsWith('video/') || isVideoExt
          ? 'direct-video'
          : 'direct-video';

      setAnalysis({
        kind: mediaKind,
        url: target,
        title: baseName,
        contentType: contentType || (mediaKind === 'direct-audio' ? 'audio/*' : 'video/*'),
        contentLength
      });
    } catch (err) {
      setErrorMsg(
        `Không thể kết nối trực tiếp tới URL này (${err.message || 'Bị chặn CORS từ máy chủ nguồn'}). Trình duyệt chỉ tải trực tiếp được các link Media công khai (.mp4, .webm, .mp3, .m3u8) cho phép truy cập Cross-Origin.`
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Stream-fetch bytes with live progress
  const fetchWithProgress = async (url, signal, onProgress) => {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const total = Number(res.headers.get('content-length') || 0);

    if (!res.body) {
      const buf = await res.arrayBuffer();
      onProgress(buf.byteLength, total || buf.byteLength);
      return buf;
    }

    const reader = res.body.getReader();
    const chunks = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      onProgress(received, total);
    }

    const merged = new Uint8Array(received);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return merged.buffer;
  };

  // Execute Download Job (Video OR Separate Audio!)
  const startDownloadJob = async (targetMode = downloadMode) => {
    if (!analysis) return;

    const jobId = `job-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const controller = new AbortController();
    abortMapRef.current[jobId] = controller;

    const isAudioOnly = targetMode === 'audio';
    const cleanBase = sanitizeFilename(analysis.title.replace(/\.[a-z0-9]{2,4}$/i, ''), 'dnu-media');

    setJobs((prev) => [
      {
        id: jobId,
        name: cleanBase,
        mode: isAudioOnly ? 'AUDIO ONLY' : 'VIDEO',
        status: 'downloading',
        statusText: 'Đang kết nối & tải dữ liệu...',
        progress: 2,
        bytesLoaded: 0,
        blobUrl: '',
        mime: '',
        outFilename: ''
      },
      ...prev
    ]);

    try {
      // CASE A: DIRECT VIDEO OR AUDIO FILE
      if (analysis.kind === 'direct-video' || analysis.kind === 'direct-audio') {
        const rawBuffer = await fetchWithProgress(
          analysis.url,
          controller.signal,
          (loaded, total) => {
            const pct = total > 0 ? Math.min(92, Math.round((loaded / total) * 90)) : 50;
            updateJob(jobId, {
              progress: pct,
              bytesLoaded: loaded,
              statusText:
                total > 0
                  ? `Đang tải: ${formatBytes(loaded)} / ${formatBytes(total)}`
                  : `Đang tải: ${formatBytes(loaded)}`
            });
          }
        );

        // If user wants Separate Audio from a Video (or WAV conversion from Audio)
        if (isAudioOnly) {
          if (analysis.kind === 'direct-audio' && audioFormat === 'native') {
            const origExt = (analysis.url.match(/\.([a-z0-9]{2,4})(?:[?#]|$)/i)?.[1] || 'mp3').toLowerCase();
            const blob = new Blob([rawBuffer], { type: analysis.contentType || 'audio/mpeg' });
            const blobUrl = URL.createObjectURL(blob);
            const outFilename = `${cleanBase}.${origExt}`;
            updateJob(jobId, {
              status: 'done',
              progress: 100,
              bytesLoaded: blob.size,
              statusText: `Hoàn tất Audio gốc (${formatBytes(blob.size)})`,
              blobUrl,
              mime: 'audio',
              outFilename
            });
            triggerBrowserSave(blobUrl, outFilename);
            return;
          }

          updateJob(jobId, {
            progress: 95,
            statusText: 'Đang giải mã & tách riêng kênh âm thanh sang WAV 16-bit...'
          });

          const forceMono = audioFormat === 'wav-mono';
          const wavBlob = await decodeBufferToWav(rawBuffer, forceMono);
          const blobUrl = URL.createObjectURL(wavBlob);
          const outFilename = `${cleanBase}-audio-${forceMono ? 'mono' : 'stereo'}.wav`;

          updateJob(jobId, {
            status: 'done',
            progress: 100,
            bytesLoaded: wavBlob.size,
            statusText: `Đã tách riêng Audio WAV (${formatBytes(wavBlob.size)})`,
            blobUrl,
            mime: 'audio',
            outFilename
          });
          triggerBrowserSave(blobUrl, outFilename);
          return;
        }

        // Otherwise save full original Video
        const origExt = (
          analysis.url.match(/\.([a-z0-9]{2,4})(?:[?#]|$)/i)?.[1] ||
          (analysis.contentType.includes('webm') ? 'webm' : 'mp4')
        ).toLowerCase();
        const videoBlob = new Blob([rawBuffer], { type: analysis.contentType || 'video/mp4' });
        const blobUrl = URL.createObjectURL(videoBlob);
        const outFilename = `${cleanBase}.${origExt}`;

        updateJob(jobId, {
          status: 'done',
          progress: 100,
          bytesLoaded: videoBlob.size,
          statusText: `Hoàn tất tải Video (${formatBytes(videoBlob.size)})`,
          blobUrl,
          mime: analysis.kind === 'direct-audio' ? 'audio' : 'video',
          outFilename
        });
        triggerBrowserSave(blobUrl, outFilename);
        return;
      }

      // CASE B: PUBLIC HLS STREAM (.m3u8)
      if (analysis.kind === 'hls') {
        if (analysis.isEncrypted) {
          throw new Error('Luồng HLS này có khóa mã hóa (#EXT-X-KEY / DRM), không hỗ trợ tải.');
        }

        // If Audio Only & playlist has dedicated #EXT-X-MEDIA:TYPE=AUDIO rendition, prefer it
        const playlistToFetch =
          isAudioOnly && analysis.audioRenditions?.length > 0
            ? analysis.audioRenditions[0].url
            : selectedVariantUrl || analysis.url;

        const plRes = await fetch(playlistToFetch, { signal: controller.signal });
        if (!plRes.ok) throw new Error(`HTTP ${plRes.status}`);
        const plParsed = parseHlsManifest(await plRes.text(), playlistToFetch);

        if (plParsed.isEncrypted) {
          throw new Error('Phân đoạn HLS được mã hóa (#EXT-X-KEY / DRM).');
        }
        if (plParsed.segments.length === 0) {
          throw new Error('Không tìm thấy phân đoạn media (.ts / .m4s) trong playlist.');
        }

        const targetSegments =
          hlsMaxSegments > 0
            ? plParsed.segments.slice(0, hlsMaxSegments)
            : plParsed.segments;

        const segBuffers = [];
        let totalBytes = 0;

        if (plParsed.initMapUrl) {
          const mapRes = await fetch(plParsed.initMapUrl, { signal: controller.signal });
          if (mapRes.ok) {
            const mapArr = new Uint8Array(await mapRes.arrayBuffer());
            segBuffers.push(mapArr);
            totalBytes += mapArr.byteLength;
          }
        }

        for (let idx = 0; idx < targetSegments.length; idx++) {
          const segRes = await fetch(targetSegments[idx].url, { signal: controller.signal });
          if (!segRes.ok) throw new Error(`Lỗi tải đoạn #${idx + 1} (HTTP ${segRes.status})`);
          const segArr = new Uint8Array(await segRes.arrayBuffer());
          segBuffers.push(segArr);
          totalBytes += segArr.byteLength;

          const pct = Math.min(90, Math.round(((idx + 1) / targetSegments.length) * 90));
          updateJob(jobId, {
            progress: pct,
            bytesLoaded: totalBytes,
            statusText: `Đang tải phân đoạn HLS ${idx + 1}/${targetSegments.length} (${formatBytes(totalBytes)})`
          });
        }

        // Concatenate fetched segments
        const fullTs = new Uint8Array(totalBytes);
        let pos = 0;
        for (const arr of segBuffers) {
          fullTs.set(arr, pos);
          pos += arr.byteLength;
        }

        if (isAudioOnly) {
          updateJob(jobId, {
            progress: 94,
            statusText: 'Đang tách luồng âm thanh khỏi MPEG-TS container...'
          });

          const demuxed = demuxMpegTsAudio(fullTs);
          if (demuxed.bytes.byteLength === 0) {
            throw new Error('Không tìm thấy kênh âm thanh AAC/MP3 trong luồng HLS này.');
          }

          if (audioFormat === 'native') {
            const aacBlob = new Blob([demuxed.bytes], {
              type: demuxed.ext === 'aac' ? 'audio/aac' : 'audio/mpeg'
            });
            const blobUrl = URL.createObjectURL(aacBlob);
            const outFilename = `${cleanBase}-audio.${demuxed.ext}`;
            updateJob(jobId, {
              status: 'done',
              progress: 100,
              bytesLoaded: aacBlob.size,
              statusText: `Đã tách riêng Audio .${demuxed.ext.toUpperCase()} gốc (${formatBytes(aacBlob.size)})`,
              blobUrl,
              mime: 'audio',
              outFilename
            });
            triggerBrowserSave(blobUrl, outFilename);
            return;
          }

          // Convert demuxed ADTS AAC/MP3 -> PCM 16-bit WAV
          const forceMono = audioFormat === 'wav-mono';
          const wavBlob = await decodeBufferToWav(demuxed.bytes.buffer, forceMono);
          const blobUrl = URL.createObjectURL(wavBlob);
          const outFilename = `${cleanBase}-hls-audio-${forceMono ? 'mono' : 'stereo'}.wav`;
          updateJob(jobId, {
            status: 'done',
            progress: 100,
            bytesLoaded: wavBlob.size,
            statusText: `Đã tách riêng Audio WAV (${formatBytes(wavBlob.size)})`,
            blobUrl,
            mime: 'audio',
            outFilename
          });
          triggerBrowserSave(blobUrl, outFilename);
          return;
        }

        // Save concatenated HLS Video (.ts)
        const tsBlob = new Blob([fullTs], { type: 'video/mp2t' });
        const blobUrl = URL.createObjectURL(tsBlob);
        const outFilename = `${cleanBase}-stream.ts`;
        updateJob(jobId, {
          status: 'done',
          progress: 100,
          bytesLoaded: tsBlob.size,
          statusText: `Đã ghép ${targetSegments.length} đoạn HLS Video (${formatBytes(tsBlob.size)})`,
          blobUrl,
          mime: 'file',
          outFilename
        });
        triggerBrowserSave(blobUrl, outFilename);
      }
    } catch (err) {
      if (err.name === 'AbortError') {
        updateJob(jobId, {
          status: 'cancelled',
          statusText: 'Đã hủy tải xuống.'
        });
      } else {
        updateJob(jobId, {
          status: 'error',
          statusText: `Lỗi: ${err.message || 'Không thể tải hoặc tách âm thanh (video có thể không chứa track audio).'}`
        });
      }
    }
  };

  // Local Video File -> Separate Audio Extractor
  const handleExtractLocalVideoAudio = async (file) => {
    if (!file) return;
    setLocalFile(file);

    const cleanBase = sanitizeFilename(file.name.replace(/\.[a-z0-9]{2,4}$/i, ''), 'local-video');
    const jobId = `job-local-${Date.now()}`;
    const forceMono = audioFormat === 'wav-mono';

    setJobs((prev) => [
      {
        id: jobId,
        name: file.name,
        mode: 'LOCAL → AUDIO',
        status: 'downloading',
        statusText: 'Đang đọc tệp và tách kênh âm thanh...',
        progress: 40,
        bytesLoaded: file.size,
        blobUrl: '',
        mime: 'audio',
        outFilename: ''
      },
      ...prev
    ]);

    try {
      const arrayBuf = await file.arrayBuffer();
      updateJob(jobId, { progress: 75, statusText: 'Đang kết xuất chuẩn WAV PCM 16-bit...' });
      const wavBlob = await decodeBufferToWav(arrayBuf, forceMono);
      const blobUrl = URL.createObjectURL(wavBlob);
      const outFilename = `${cleanBase}-audio-${forceMono ? 'mono' : 'stereo'}.wav`;

      updateJob(jobId, {
        status: 'done',
        progress: 100,
        bytesLoaded: wavBlob.size,
        statusText: `Đã tách riêng Audio thành công (${formatBytes(wavBlob.size)})`,
        blobUrl,
        mime: 'audio',
        outFilename
      });
      triggerBrowserSave(blobUrl, outFilename);
    } catch {
      updateJob(jobId, {
        status: 'error',
        statusText: 'Không thể tách âm thanh (file không có track audio hoặc codec chưa hỗ trợ).'
      });
    }
  };

  const handleCancelJob = (jobId) => {
    abortMapRef.current[jobId]?.abort();
  };

  return (
    <div className="dl-shell">
      {/* Standalone Minimal Header (Zero coupling to any other tool) */}
      <header className="dl-header">
        <div className="dl-header-inner">
          <div className="dl-brand">
            <div className="dl-brand-icon">
              <Download size={20} />
            </div>
            <div>
              <div className="dl-brand-title">DNU Media & Audio Downloader</div>
              <div className="dl-brand-sub">Công cụ độc lập tải Video & Tách riêng Audio trên trình duyệt</div>
            </div>
          </div>

          <div className="dl-header-right">
            <span className="dl-standalone-tag">STANDALONE APP</span>
            <button
              type="button"
              className="dl-icon-btn"
              title="Đổi giao diện Sáng / Tối"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </div>
      </header>

      <main className="dl-main">
        {/* Primary Input Card */}
        <section className="dl-card">
          <div className="dl-source-tabs">
            <button
              type="button"
              className={`dl-source-tab ${activeTab === 'url' ? 'active' : ''}`}
              onClick={() => setActiveTab('url')}
            >
              <Link2 size={16} />
              <span>Tải Từ Đường Dẫn URL</span>
            </button>
            <button
              type="button"
              className={`dl-source-tab ${activeTab === 'local' ? 'active' : ''}`}
              onClick={() => setActiveTab('local')}
            >
              <FileAudio size={16} />
              <span>Tách Riêng Audio Từ File Video Có Sẵn</span>
            </button>
          </div>

          {activeTab === 'url' ? (
            <>
              <div className="dl-hero-head">
                <h1>Tải Video Trực Tiếp & Tách Riêng Kênh Âm Thanh (Audio Only)</h1>
                <p>
                  Hỗ trợ đường dẫn Media trực tiếp (<code>.mp4</code>, <code>.webm</code>, <code>.mov</code>, <code>.mp3</code>, <code>.wav</code>) và luồng HLS công khai không mã hóa (<code>.m3u8</code>).
                </p>
              </div>

              <form className="dl-url-form" onSubmit={(e) => handleAnalyzeUrl(e)}>
                <div className="dl-url-input-wrap">
                  <Link2 size={18} className="dl-url-icon" />
                  <input
                    id="dl-url-input"
                    type="text"
                    className="dl-url-input"
                    placeholder="Dán link .mp4, .webm, .m3u8, .mp3 hoặc link video cần kiểm tra..."
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                  />
                  <div className="dl-url-inline-actions">
                    {urlInput ? (
                      <button
                        type="button"
                        className="dl-btn-mini"
                        onClick={() => {
                          setUrlInput('');
                          setAnalysis(null);
                          setErrorMsg('');
                        }}
                        title="Xóa URL"
                      >
                        <X size={14} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="dl-btn-mini"
                      onClick={async () => {
                        try {
                          const text = await navigator.clipboard.readText();
                          if (text) {
                            setUrlInput(text);
                            handleAnalyzeUrl(null, text);
                          }
                        } catch {}
                      }}
                    >
                      <ClipboardPaste size={13} /> Dán
                    </button>
                  </div>
                </div>

                <button
                  id="btn-analyze-url"
                  type="submit"
                  className="dl-btn-primary"
                  disabled={isAnalyzing}
                >
                  <Search size={17} />
                  <span>{isAnalyzing ? 'Đang phân tích...' : 'Phân Tích Link'}</span>
                </button>
              </form>

              {/* Mode Selector: Video vs Separate Audio */}
              <div className="dl-mode-bar">
                <div className="dl-mode-group">
                  <span className="dl-mode-label">Chế độ tải mặc định:</span>
                  <button
                    type="button"
                    className={`dl-mode-pill ${downloadMode === 'video' ? 'active-video' : ''}`}
                    onClick={() => setDownloadMode('video')}
                  >
                    <Film size={15} />
                    <span>Tải Video + Audio</span>
                  </button>
                  <button
                    type="button"
                    className={`dl-mode-pill ${downloadMode === 'audio' ? 'active-audio' : ''}`}
                    onClick={() => setDownloadMode('audio')}
                  >
                    <Music size={15} />
                    <span>Chỉ Tải Riêng Audio</span>
                  </button>
                </div>

                {downloadMode === 'audio' && (
                  <div className="dl-audio-options">
                    <span className="dl-mode-label">Định dạng Audio:</span>
                    <select
                      className="dl-select"
                      value={audioFormat}
                      onChange={(e) => setAudioFormat(e.target.value)}
                      aria-label="Định dạng Audio xuất ra"
                    >
                      <option value="wav-stereo">WAV 16-bit (Stereo 2 Kênh)</option>
                      <option value="wav-mono">WAV 16-bit (Mono 1 Kênh - Nhẹ 50%)</option>
                      <option value="native">Audio gốc (.AAC từ HLS / .MP3 gốc)</option>
                    </select>
                  </div>
                )}
              </div>

              {/* 1-Click Verified Open-License Test Links */}
              <div className="dl-samples-row">
                <span className="dl-samples-label">Link mẫu thử nhanh:</span>
                {VERIFIED_SAMPLES.map((sample, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="dl-sample-chip"
                    onClick={() => {
                      setUrlInput(sample.url);
                      handleAnalyzeUrl(null, sample.url);
                    }}
                  >
                    {sample.label}
                  </button>
                ))}
              </div>

              {errorMsg && (
                <div className="dl-notice danger" style={{ marginTop: '1rem' }}>
                  <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{errorMsg}</span>
                </div>
              )}
            </>
          ) : (
            /* TAB 2: LOCAL VIDEO -> SEPARATE AUDIO EXTRACTOR */
            <div>
              <div className="dl-hero-head">
                <h1>Tách Riêng Audio Từ File Video Có Sẵn Trên Máy</h1>
                <p>
                  Chọn bất kỳ tệp Video (<code>.mp4</code>, <code>.webm</code>, <code>.mov</code>) để tách riêng phần âm thanh sang tệp <code>.WAV</code> chất lượng gốc ngay lập tức mà không tải lên máy chủ nào.
                </p>
              </div>

              <div className="dl-mode-bar" style={{ marginBottom: '1.1rem', marginTop: 0 }}>
                <span className="dl-mode-label">Cấu hình kênh âm thanh xuất ra:</span>
                <select
                  className="dl-select"
                  value={audioFormat === 'native' ? 'wav-stereo' : audioFormat}
                  onChange={(e) => setAudioFormat(e.target.value)}
                >
                  <option value="wav-stereo">WAV Lossless 16-bit (Stereo 2 Kênh)</option>
                  <option value="wav-mono">WAV Lossless 16-bit (Mono 1 Kênh - Nhẹ cho giọng nói)</option>
                </select>
              </div>

              <input
                ref={localInputRef}
                type="file"
                accept="video/*,audio/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleExtractLocalVideoAudio(f);
                  e.target.value = '';
                }}
              />

              <div
                className="dl-local-dropzone"
                onClick={() => localInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer?.files?.[0];
                  if (f) handleExtractLocalVideoAudio(f);
                }}
                role="button"
                tabIndex={0}
              >
                <Upload size={32} style={{ color: 'var(--dl-accent)' }} />
                <strong>Nhấn để chọn file Video hoặc kéo thả vào đây</strong>
                <span style={{ fontSize: '0.82rem', color: 'var(--dl-text-muted)' }}>
                  {localFile
                    ? `Vừa xử lý: ${localFile.name} (${formatBytes(localFile.size)})`
                    : 'Hỗ trợ MP4, WebM, MOV, M4V — Tách riêng file Audio ngay trong RAM'}
                </span>
              </div>
            </div>
          )}
        </section>

        {/* Analysis Result & Download Controls Card */}
        {analysis && activeTab === 'url' && (
          <section className="dl-card">
            {/* Direct Video / Audio Result */}
            {(analysis.kind === 'direct-video' || analysis.kind === 'direct-audio') && (
              <div className="dl-result-grid">
                <div className="dl-preview-frame">
                  {analysis.kind === 'direct-video' ? (
                    <video
                      src={analysis.url}
                      controls
                      playsInline
                      preload="metadata"
                      className="dl-preview-video"
                    />
                  ) : (
                    <div className="dl-preview-audio-box">
                      <Music size={36} />
                      <audio src={analysis.url} controls preload="metadata" />
                    </div>
                  )}
                </div>

                <div className="dl-meta-stack">
                  <div className="dl-badge-row">
                    <span className="dl-badge teal">
                      {analysis.kind === 'direct-audio' ? 'DIRECT AUDIO' : 'DIRECT VIDEO'}
                    </span>
                    <span className="dl-badge">{analysis.contentType}</span>
                    {analysis.contentLength > 0 && (
                      <span className="dl-badge blue">{formatBytes(analysis.contentLength)}</span>
                    )}
                  </div>

                  <h2 className="dl-media-title">{analysis.title}</h2>

                  <p style={{ fontSize: '0.85rem', color: 'var(--dl-text-sec)' }}>
                    Nguồn media trực tiếp đã sẵn sàng. Bạn có thể tải nguyên bản Video hoặc chỉ tách riêng kênh Audio về máy.
                  </p>

                  <div className="dl-action-row">
                    {analysis.kind === 'direct-video' && (
                      <button
                        type="button"
                        className="dl-btn-blue"
                        onClick={() => startDownloadJob('video')}
                      >
                        <FileVideo size={17} />
                        <span>Tải Video Đầy Đủ</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className="dl-btn-primary"
                      onClick={() => startDownloadJob('audio')}
                    >
                      <Music size={17} />
                      <span>
                        {analysis.kind === 'direct-audio'
                          ? 'Tải File Audio Về Máy'
                          : 'Tách & Tải Riêng Audio (.WAV)'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* HLS Stream (.m3u8) Result */}
            {analysis.kind === 'hls' && (
              <div className="dl-meta-stack">
                <div className="dl-badge-row">
                  <span className="dl-badge blue">HLS STREAM (.M3U8)</span>
                  {analysis.isMaster && (
                    <span className="dl-badge teal">{analysis.variants.length} mức chất lượng</span>
                  )}
                  {analysis.totalDuration > 0 && (
                    <span className="dl-badge">Thời lượng ~{formatDuration(analysis.totalDuration)}</span>
                  )}
                </div>

                <h2 className="dl-media-title">{analysis.title}</h2>

                {analysis.isEncrypted ? (
                  <div className="dl-notice danger">
                    <ShieldAlert size={19} style={{ flexShrink: 0 }} />
                    <span>
                      Luồng HLS này được bảo vệ bằng khóa mã hóa (<code>#EXT-X-KEY</code> / DRM). Công cụ tuân thủ bảo mật bản quyền nên không tải hoặc giải mã luồng bị khóa.
                    </span>
                  </div>
                ) : (
                  <>
                    <div className="dl-mode-bar" style={{ marginTop: 0 }}>
                      {analysis.isMaster && analysis.variants.length > 0 && (
                        <div className="dl-mode-group">
                          <span className="dl-mode-label">Độ phân giải Video:</span>
                          <select
                            className="dl-select"
                            value={selectedVariantUrl}
                            onChange={(e) => setSelectedVariantUrl(e.target.value)}
                          >
                            {analysis.variants.map((v, i) => (
                              <option key={i} value={v.url}>
                                {v.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="dl-mode-group">
                        <span className="dl-mode-label">Phạm vi đoạn tải:</span>
                        <select
                          className="dl-select"
                          value={hlsMaxSegments}
                          onChange={(e) => setHlsMaxSegments(Number(e.target.value))}
                        >
                          <option value={3}>3 phân đoạn đầu (~30 giây - Tải nhanh)</option>
                          <option value={6}>6 phân đoạn đầu (~1 phút)</option>
                          <option value={18}>18 phân đoạn đầu (~3 phút)</option>
                          <option value={0}>Toàn bộ luồng VOD</option>
                        </select>
                      </div>
                    </div>

                    <div className="dl-action-row">
                      <button
                        type="button"
                        className="dl-btn-blue"
                        onClick={() => startDownloadJob('video')}
                      >
                        <FileVideo size={17} />
                        <span>Tải Video Stream (.TS)</span>
                      </button>

                      <button
                        type="button"
                        className="dl-btn-primary"
                        onClick={() => startDownloadJob('audio')}
                      >
                        <Music size={17} />
                        <span>
                          Tách & Tải Riêng Audio ({audioFormat === 'native' ? '.AAC gốc' : '.WAV 16-bit'})
                        </span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* YouTube Official Embed + Metadata + Transparent Restriction Notice */}
            {analysis.kind === 'youtube' && (
              <div className="dl-result-grid">
                <div className="dl-preview-frame">
                  <iframe
                    src={analysis.embedUrl}
                    title={analysis.title}
                    className="dl-preview-iframe"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>

                <div className="dl-meta-stack">
                  <div className="dl-badge-row">
                    <span className="dl-badge amber">YOUTUBE OEMBED</span>
                    <span className="dl-badge">Kênh: {analysis.author}</span>
                  </div>

                  <h2 className="dl-media-title">{analysis.title}</h2>

                  <div className="dl-notice amber">
                    <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>
                      <strong>Lưu ý kỹ thuật & bản quyền:</strong> Máy chủ YouTube hạn chế tải luồng video/audio trực tiếp theo Điều khoản dịch vụ và chặn truy cập CORS từ ứng dụng trình duyệt. Bạn có thể xem phát nhúng chính thức hoặc mở ảnh bìa gốc bên dưới; để tải video & tách riêng audio trực tiếp, hãy dùng link file media trực tiếp (<code>.mp4</code>, <code>.webm</code>, <code>.mp3</code>, <code>.m3u8</code> công khai).
                    </span>
                  </div>

                  <div className="dl-action-row">
                    <a
                      href={analysis.thumbMax}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="dl-btn-secondary"
                    >
                      <ImageIcon size={16} />
                      <span>Mở Ảnh Bìa MaxRes HD</span>
                    </a>
                    <a
                      href={analysis.thumbHq}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="dl-btn-secondary"
                    >
                      <ImageIcon size={16} />
                      <span>Mở Ảnh Bìa HQ</span>
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* VTV / Protected Broadcast Web Page Notice */}
            {analysis.kind === 'platform-page' && (
              <div className="dl-meta-stack">
                <div className="dl-badge-row">
                  <span className="dl-badge amber">{analysis.platform}</span>
                </div>
                <h2 className="dl-media-title">{analysis.url}</h2>
                <div className="dl-notice amber">
                  <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    Đây là đường dẫn trang web truyền hình có bảo vệ bản quyền và chặn CORS nên trình duyệt không thể trích xuất luồng phim/chương trình trực tiếp. Công cụ chỉ hỗ trợ tải trực tiếp từ các URL tệp media mở (<code>.mp4</code>, <code>.webm</code>, <code>.mp3</code>) hoặc luồng HLS công khai không DRM (<code>.m3u8</code>).
                  </span>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Active & Completed Downloads Queue */}
        {jobs.length > 0 && (
          <section className="dl-card">
            <div className="dl-section-head">
              <h2>Tiến Trình & Lịch Sử Tải Xuống ({jobs.length})</h2>
              <button
                type="button"
                className="dl-btn-mini"
                onClick={() => setJobs((prev) => prev.filter((j) => j.status === 'downloading'))}
              >
                <Trash2 size={13} /> Xóa mục đã xong
              </button>
            </div>

            <div className="dl-queue-list">
              {jobs.map((job) => (
                <div key={job.id} className="dl-job-card">
                  <div className="dl-job-top">
                    <div className="dl-job-title-group">
                      <span className={`dl-badge ${job.mode.includes('AUDIO') ? 'teal' : 'blue'}`}>
                        {job.mode}
                      </span>
                      <span className="dl-job-name" title={job.outFilename || job.name}>
                        {job.outFilename || job.name}
                      </span>
                    </div>

                    <div className="dl-mode-group">
                      {job.status === 'downloading' && (
                        <button
                          type="button"
                          className="dl-btn-mini"
                          onClick={() => handleCancelJob(job.id)}
                        >
                          <X size={13} /> Hủy
                        </button>
                      )}
                      {job.status === 'done' && job.blobUrl && (
                        <button
                          type="button"
                          className="dl-btn-secondary"
                          onClick={() => triggerBrowserSave(job.blobUrl, job.outFilename)}
                        >
                          <Download size={15} />
                          <span>Lưu Lại File</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="dl-progress-track">
                    <div
                      className="dl-progress-fill"
                      style={{
                        width: `${job.progress}%`,
                        background:
                          job.status === 'error'
                            ? 'var(--dl-danger)'
                            : job.mode.includes('AUDIO')
                            ? 'var(--dl-accent)'
                            : 'var(--dl-blue)'
                      }}
                    />
                  </div>

                  <div className="dl-job-meta-row">
                    <span>{job.statusText}</span>
                    <span className="dl-mono">{job.progress}%</span>
                  </div>

                  {job.status === 'done' && job.blobUrl && job.mime === 'audio' && (
                    <audio src={job.blobUrl} controls className="dl-inline-player" />
                  )}
                  {job.status === 'done' && job.blobUrl && job.mime === 'video' && (
                    <video src={job.blobUrl} controls playsInline className="dl-inline-player" />
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
