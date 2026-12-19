export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export function esc(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function toNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function formatCount(value) {
  const n = toNumber(value, 0);
  try {
    return new Intl.NumberFormat('zh-CN').format(n);
  } catch (e) {
    return String(n);
  }
}

export function formatBytes(bytes, decimals = 1) {
  let n = toNumber(bytes, 0);
  if (n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  const d = i === 0 ? 0 : (n >= 100 ? 0 : decimals);
  return `${n.toFixed(d)} ${units[i]}`;
}

export function formatRate(bytesPerSecond) {
  return `${formatBytes(bytesPerSecond)}/s`;
}

export function formatBitrate(bytesPerSecond) {
  const bps = Math.max(0, toNumber(bytesPerSecond, 0)) * 8;
  if (bps <= 0) return '0 bps';
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(2)} Gbps`;
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(2)} Mbps`;
  if (bps >= 1e3) return `${(bps / 1e3).toFixed(0)} kbps`;
  return `${bps.toFixed(0)} bps`;
}

export function formatDuration(seconds) {
  const sec = Math.floor(toNumber(seconds, 0));
  if (!Number.isFinite(sec) || sec < 0) return '—';
  if (sec < 1) return '刚刚';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d > 0) return `${d} 天 ${h} 小时`;
  if (h > 0) return `${h} 小时 ${m} 分`;
  if (m > 0) return `${m} 分 ${s} 秒`;
  return `${s} 秒`;
}

export function formatDateTimeText(value) {
  if (!value) return '—';
  const text = String(value);
  const m = text.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}:\d{2})/);
  if (m) return `${m[1]} ${m[2]}`;
  return text;
}

export function formatDateTimeFromFilename(name) {
  const m = String(name || '').match(/^(\d{4}-\d{2}-\d{2})-(\d{2})-(\d{2})-(\d{2})/);
  if (!m) return '';
  return `${m[1]} ${m[2]}:${m[3]}:${m[4]}`;
}

export function formatPercent(value) {
  return `${Math.round(clamp(toNumber(value, 0), 0, 100))}%`;
}

export function codecLabel(name) {
  const raw = String(name || '').trim();
  if (!raw) return '未知编码';
  const map = {
    'h264': 'H.264',
    'h265': 'H.265',
    'hevc': 'H.265',
    'mpeg4-generic': 'AAC',
    'aac': 'AAC',
    'opus': 'Opus',
    'pcma': 'G.711 A',
    'pcmu': 'G.711 μ',
    'g711a': 'G.711 A',
    'g711u': 'G.711 μ',
    'mp3': 'MP3',
    'mpa': 'MP3',
    'l16': 'L16',
    'jpeg': 'JPEG',
    'av1': 'AV1',
    'vp8': 'VP8',
    'vp9': 'VP9',
    'mp4v-es': 'MPEG-4',
    'amr': 'AMR'
  };
  return map[raw.toLowerCase()] || raw;
}

export function originLabel(value) {
  const raw = String(value || '').trim();
  if (!raw) return '未知来源';
  const map = {
    'unknown': '未知来源',
    'rtmp_push': 'RTMP 推流',
    'rtsp_push': 'RTSP 推流',
    'pull': '拉流代理',
    'push': '推流',
    'mp4_vod': 'MP4 点播',
    'rtp_push': 'RTP 推流',
    'webrtc_push': 'WebRTC 推流',
    'srt_push': 'SRT 推流',
    'rtsp_pull': 'RTSP 拉流',
    'rtmp_pull': 'RTMP 拉流',
    'hls_pull': 'HLS 拉流',
    'ffmpeg': 'FFmpeg 拉流'
  };
  return map[raw.toLowerCase()] || raw;
}

export function sessionTypeLabel(typeid) {
  const raw = String(typeid || '');
  if (/HttpSession/.test(raw)) return 'HTTP';
  if (/WebRtcSession/i.test(raw)) return 'WebRTC';
  if (/RtspSession/i.test(raw)) return 'RTSP';
  if (/RtmpSession/i.test(raw)) return 'RTMP';
  if (/SrtSession/i.test(raw)) return 'SRT';
  if (/ShellSession/i.test(raw)) return 'Shell';
  if (/UdpSession/i.test(raw)) return 'UDP';
  if (/TcpSession/i.test(raw)) return 'TCP';
  return raw.replace(/^class\s+/, '').replace(/^mediakit::/, '') || '连接';
}

export function sessionTone(typeid) {
  const label = sessionTypeLabel(typeid);
  if (label === 'HTTP') return 'blue';
  if (label === 'RTMP') return 'violet';
  if (label === 'RTSP') return 'teal';
  if (label === 'WebRTC') return 'amber';
  if (label === 'SRT') return 'rose';
  return 'neutral';
}

export function isDefaultVhost(vhost) {
  return !vhost || vhost === '__defaultVhost__';
}

export function hashHue(text) {
  let h = 2166136261;
  const value = String(text || '');
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 196 + (Math.abs(h) % 84);
}

export function groupKey(vhost, app, stream) {
  // Encode each segment so the key is unique, URL-like and safe to place in DOM data attributes.
  return `${encodeURIComponent(vhost || '__defaultVhost__')}/${encodeURIComponent(app)}/${encodeURIComponent(stream)}`;
}

function maxOf(items, pick) {
  let max = 0;
  for (const item of items) {
    const n = toNumber(pick(item), 0);
    if (n > max) max = n;
  }
  return max;
}

/**
 * getMediaList returns one entry per protocol/schema for the same source.
 * Collapse those entries into one logical live stream for display.
 */
export function groupMedia(mediaList) {
  const list = Array.isArray(mediaList) ? mediaList : [];
  const map = new Map();
  for (const item of list) {
    if (!item || !item.app || !item.stream) continue;
    const vhost = item.vhost || '__defaultVhost__';
    const key = groupKey(vhost, item.app, item.stream);
    let group = map.get(key);
    if (!group) {
      group = {
        key,
        vhost,
        app: item.app,
        stream: item.stream,
        entries: [],
        schemas: []
      };
      map.set(key, group);
    }
    group.entries.push(item);
    if (item.schema) group.schemas.push(String(item.schema));
  }

  const result = [];
  for (const group of map.values()) {
    group.schemas = Array.from(new Set(group.schemas));
    const rep = group.entries.find((e) => e.schema === 'rtsp')
      || group.entries.find((e) => e.schema === 'rtmp')
      || group.entries.find((e) => e.schema === 'fmp4')
      || group.entries[0];
    group.rep = rep;
    group.tracks = group.entries.map((e) => e.tracks).find((t) => Array.isArray(t) && t.length) || [];
    group.video = group.tracks.find((t) => Number(t.codec_type) === 0) || null;
    group.audio = group.tracks.find((t) => Number(t.codec_type) === 1) || null;
    group.readers = maxOf(group.entries, (e) => e.totalReaderCount !== undefined ? e.totalReaderCount : e.readerCount);
    group.readerCount = maxOf(group.entries, (e) => e.readerCount);
    group.bytesSpeed = maxOf(group.entries, (e) => e.bytesSpeed);
    group.totalBytes = maxOf(group.entries, (e) => e.totalBytes);
    group.aliveSecond = maxOf(group.entries, (e) => e.aliveSecond);
    group.originType = rep.originType;
    group.originTypeStr = rep.originTypeStr || '';
    group.originUrl = rep.originUrl || '';
    group.isRecordingMP4 = group.entries.some((e) => !!e.isRecordingMP4);
    group.isRecordingHLS = group.entries.some((e) => !!e.isRecordingHLS);
    group.originSock = rep.originSock || null;
    group.isVod = group.originTypeStr === 'mp4_vod';
    const stamps = group.entries.map((e) => toNumber(e.createStamp, 0)).filter((n) => n > 0);
    group.createStamp = stamps.length ? Math.min(...stamps) : 0;
    group.displayName = `${group.app}/${group.stream}`;
    result.push(group);
  }
  return result;
}

export function streamProtocols(stream, config) {
  const cfg = config || {};
  const schemas = new Set((stream.schemas || []).map((s) => String(s).toLowerCase()));
  const available = new Set();
  if (schemas.has('rtsp')) available.add('RTSP');
  if (schemas.has('rtmp')) available.add('RTMP');
  if (schemas.has('ts')) available.add('HTTP-TS');
  if (schemas.has('fmp4')) available.add('HTTP-FMP4');
  if (schemas.has('hls')) available.add('HLS');
  if (schemas.has('hls.fmp4')) available.add('HLS-FMP4');
  if (cfg['protocol.enable_hls'] === '1' || stream.isRecordingHLS) available.add('HLS');
  if (cfg['protocol.enable_rtmp'] === '1') available.add('HTTP-FLV');
  if (cfg['protocol.enable_rtsp'] === '1') available.add('WebRTC');
  const order = ['RTSP', 'RTMP', 'HLS', 'HTTP-FLV', 'WebRTC', 'HTTP-TS', 'HTTP-FMP4', 'HLS-FMP4'];
  return order.filter((name) => available.has(name));
}

export function resolveHostName() {
  const host = location.hostname;
  if (host.includes(':') && !host.startsWith('[')) return `[${host}]`;
  return host;
}

export function parseStreamNameFromUrl(rawUrl) {
  let value = String(rawUrl || '').trim();
  if (!value) return '';
  try {
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `rtsp://${value}`;
    const u = new URL(withScheme);
    value = u.pathname;
  } catch (e) {
    value = value.split(/[?#]/)[0];
  }
  const parts = value.split('/').map((p) => p.trim()).filter(Boolean);
  let last = parts.length ? parts[parts.length - 1] : '';
  try { last = decodeURIComponent(last); } catch (e) {}
  last = last.replace(/\.[A-Za-z0-9]{1,8}$/i, '');
  last = last.replace(/[^A-Za-z0-9_.-]+/g, '_').replace(/^_+|_+$/g, '');
  if (!last) last = `stream_${Math.random().toString(36).slice(2, 7)}`;
  return last.slice(0, 48);
}

export async function copyText(text) {
  const value = String(text === undefined || text === null ? '' : text);
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch (e) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    return false;
  }
}

const scriptPromises = new Map();
export function loadScriptOnce(src) {
  if (scriptPromises.has(src)) return scriptPromises.get(src);
  const promise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-zlm-src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === '1') resolve();
      else {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error(`无法加载 ${src}`)), { once: true });
      }
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.zlmSrc = src;
    script.addEventListener('load', () => { script.dataset.loaded = '1'; resolve(); }, { once: true });
    script.addEventListener('error', () => {
      scriptPromises.delete(src);
      script.remove();
      reject(new Error(`无法加载 ${src}`));
    }, { once: true });
    document.head.appendChild(script);
  });
  scriptPromises.set(src, promise);
  return promise;
}

export function debounce(fn, wait = 150) {
  let timer = null;
  return function debounced(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), wait);
  };
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function safeJsonParse(text, fallback = null) {
  try { return JSON.parse(text); } catch (e) { return fallback; }
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
