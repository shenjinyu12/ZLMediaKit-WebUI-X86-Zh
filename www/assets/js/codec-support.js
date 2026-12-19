import { codecLabel } from './utils.js';

/**
 * Browser-side codec compatibility for the protocols this console can play.
 *
 * Why this exists:
 * - flv.js only understands legacy FLV (H.264 + AAC/MP3). ZLMediaKit emits
 *   H.265 in Enhanced-FLV and G.711 (PCMA/PCMU) audio for many cameras.
 * - MSE (used by flv.js and hls.js) cannot decode G.711 PCM audio at all.
 * - WebRTC can carry G.711, but H.265 needs browser/hardware support.
 *
 * Probing the real MSE/WebRTC capabilities lets the UI disable incompatible
 * tabs before a player is initialized instead of letting flv.js throw a
 * CodecUnsupported error for every frame.
 */

const MSE_VIDEO_CODECS = {
  h264: ['video/mp4; codecs="avc1.42E01E"', 'video/mp4; codecs="avc1.4D401F"', 'video/mp4; codecs="avc1.640028"'],
  h265: ['video/mp4; codecs="hvc1.1.6.L153.B0"', 'video/mp4; codecs="hev1.1.6.L153.B0"'],
  av1: ['video/mp4; codecs="av01.0.08M.08"'],
  vp9: ['video/mp4; codecs="vp09.00.10.08"'],
  vp8: ['video/mp4; codecs="vp8"']
};

const MSE_AUDIO_CODECS = {
  aac: ['audio/mp4; codecs="mp4a.40.2"'],
  mp3: ['audio/mp4; codecs="mp4a.40.34"'],
  opus: ['audio/mp4; codecs="opus"']
};

const RTC_VIDEO_MIME = {
  h264: ['video/h264'],
  h265: ['video/h265', 'video/hevc'],
  av1: ['video/av1'],
  vp9: ['video/vp9'],
  vp8: ['video/vp8']
};

const RTC_AUDIO_MIME = {
  pcma: ['audio/pcma'],
  pcmu: ['audio/pcmu'],
  opus: ['audio/opus'],
  g722: ['audio/g722'],
  aac: ['audio/mpeg4-generic', 'audio/aac'],
  mp3: ['audio/mpeg']
};

let rtcCapsCache;
let nativeHlsCache;

function normalize(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function videoCodecKind(name) {
  const n = normalize(name);
  if (!n) return '';
  if (n === 'h264' || n.includes('avc')) return 'h264';
  if (n === 'h265' || n.includes('hevc')) return 'h265';
  if (n === 'av1') return 'av1';
  if (n === 'vp9') return 'vp9';
  if (n === 'vp8') return 'vp8';
  return 'other';
}

export function audioCodecKind(name) {
  const n = normalize(name);
  if (!n) return '';
  if (n === 'aac' || n.includes('mpeg4generic') || n.includes('aac')) return 'aac';
  if (n === 'mp3' || n === 'mpa' || n.includes('mpeg1layer3')) return 'mp3';
  if (n === 'pcma' || n.includes('g711a') || n === 'alaw' || n === 'alwa') return 'pcma';
  if (n === 'pcmu' || n.includes('g711u') || n === 'ulaw' || n === 'mulaw') return 'pcmu';
  if (n === 'opus') return 'opus';
  if (n === 'g722') return 'g722';
  if (n === 'l16' || n === 'pcm' || n === 's16le') return 'pcm';
  if (n === 'amr') return 'amr';
  return 'other';
}

export function isWebRtcSecureContext() {
  if (window.isSecureContext) return true;
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(location.hostname);
}

function mseAvailable() {
  return typeof window.MediaSource !== 'undefined' && typeof window.MediaSource.isTypeSupported === 'function';
}

function mseSupports(mimes) {
  if (!mseAvailable()) return false;
  return (mimes || []).some((mime) => {
    try { return window.MediaSource.isTypeSupported(mime); } catch (e) { return false; }
  });
}

function mseSupportsVideo(kind) {
  if (!kind) return true;
  return mseSupports(MSE_VIDEO_CODECS[kind]);
}

function mseSupportsAudio(kind) {
  if (!kind) return true;
  return mseSupports(MSE_AUDIO_CODECS[kind]);
}

function nativeHlsSupport() {
  if (nativeHlsCache !== undefined) return nativeHlsCache;
  try {
    const video = document.createElement('video');
    nativeHlsCache = !!(video.canPlayType('application/vnd.apple.mpegurl') || '').trim();
  } catch (e) {
    nativeHlsCache = false;
  }
  return nativeHlsCache;
}

function rtcCapabilities() {
  if (rtcCapsCache !== undefined) return rtcCapsCache;
  if (!window.RTCRtpReceiver || typeof window.RTCRtpReceiver.getCapabilities !== 'function') {
    rtcCapsCache = null;
    return rtcCapsCache;
  }
  try {
    const list = (kind) => {
      const caps = window.RTCRtpReceiver.getCapabilities(kind);
      return (caps && caps.codecs ? caps.codecs : []).map((c) => String(c.mimeType || '').toLowerCase());
    };
    rtcCapsCache = { video: list('video'), audio: list('audio') };
  } catch (e) {
    rtcCapsCache = null;
  }
  return rtcCapsCache;
}

function rtcHasMime(caps, mimes) {
  if (!caps) return true;
  return (mimes || []).some((mime) => caps.some((item) => item === mime || item.startsWith(mime + ';') || item.startsWith(mime)));
}

export function analyzeStreamCodecs(stream) {
  const videoName = stream && stream.video ? stream.video.codec_id_name : '';
  const audioName = stream && stream.audio ? stream.audio.codec_id_name : '';
  const videoKind = videoCodecKind(videoName);
  const audioKind = audioCodecKind(audioName);
  const hasVideo = !!videoKind;
  const hasAudio = !!audioKind;
  const videoLabel = hasVideo ? codecLabel(videoName) : '';
  const audioLabel = hasAudio ? codecLabel(audioName) : '';
  const mse = mseAvailable();
  const nativeHls = nativeHlsSupport();
  const caps = rtcCapabilities();
  const webrtcSecure = isWebRtcSecureContext();

  // HLS: when MSE is available, hls.js will be used and its MediaSource
  // capabilities are the source of truth. Native HLS is only relevant when
  // MSE is unavailable (some Safari configurations). Chrome 158+ reports
  // canPlayType('application/vnd.apple.mpegurl') as "maybe" even when its MSE
  // cannot decode HEVC, so trusting that alone would be misleading.
  const hlsVideoOk = !hasVideo || (mse ? mseSupportsVideo(videoKind) : nativeHls);
  const hlsAudioOk = !hasAudio || (mse ? mseSupportsAudio(audioKind) : nativeHls);
  const hlsSupported = mse ? (hasVideo ? hlsVideoOk : hlsAudioOk) : nativeHls;

  const hlsReasons = [];
  if (!hlsSupported) {
    if (!mse && !nativeHls) hlsReasons.push('当前浏览器不支持 Media Source Extensions 或原生 HLS');
    else if (hasVideo && !hlsVideoOk) hlsReasons.push(`当前浏览器无法通过 MSE 解码 ${videoLabel} 视频（请开启硬件加速或改用 H.264）`);
    else if (!hasVideo && hasAudio) hlsReasons.push(`当前浏览器无法解码 ${audioLabel} 音频`);
    else hlsReasons.push('当前浏览器不支持 HLS 播放');
  }

  // FLV: flv.js supports legacy H.264 + AAC/MP3 and requires MSE.
  const flvVideoOk = !hasVideo || videoKind === 'h264';
  const flvAudioKindOk = !hasAudio || audioKind === 'aac' || audioKind === 'mp3';
  const flvAudioOk = !hasAudio || (flvAudioKindOk && mse && mseSupportsAudio(audioKind));
  const flvSupported = mse && flvVideoOk && flvAudioOk;
  const flvReasons = [];
  if (!flvSupported) {
    if (!mse) flvReasons.push('当前浏览器不支持 Media Source Extensions');
    if (!flvVideoOk) {
      flvReasons.push(videoKind === 'h265'
        ? 'flv.js 不支持 Enhanced-FLV 中的 H.265 视频'
        : `flv.js 仅支持 H.264 视频（当前为 ${videoLabel}）`);
    }
    if (!flvAudioOk && mse) {
      if (audioKind === 'aac' || audioKind === 'mp3') flvReasons.push(`当前浏览器无法通过 MSE 解码 ${audioLabel} 音频`);
      else flvReasons.push(`flv.js / MSE 不支持 ${audioLabel} 音频`);
    }
  }

  // WebRTC: needs a secure context and browser codec support.
  const webrtcVideoOk = !hasVideo || (videoKind !== 'other' && (caps ? rtcHasMime(caps.video, RTC_VIDEO_MIME[videoKind]) : true));
  const webrtcAudioOk = !hasAudio || (audioKind !== 'other' && (caps ? rtcHasMime(caps.audio, RTC_AUDIO_MIME[audioKind]) : true));
  const webrtcSupported = webrtcSecure && webrtcVideoOk && (hasVideo || !hasAudio || webrtcAudioOk);
  const webrtcReasons = [];
  if (!webrtcSupported) {
    if (!webrtcSecure) webrtcReasons.push('WebRTC 需要通过 HTTPS 或 localhost 访问');
    if (hasVideo && !webrtcVideoOk) webrtcReasons.push(`当前浏览器/显卡不支持 ${videoLabel} WebRTC 视频`);
    if (!hasVideo && hasAudio && !webrtcAudioOk) webrtcReasons.push(`当前浏览器不支持 ${audioLabel} WebRTC 音频`);
    if (!webrtcReasons.length) webrtcReasons.push('当前浏览器不支持 WebRTC 播放');
  }

  const support = {
    webrtc: webrtcSupported,
    hls: hlsSupported,
    flv: flvSupported
  };
  const preferred = webrtcSupported ? 'webrtc' : (hlsSupported ? 'hls' : (flvSupported ? 'flv' : 'hls'));

  return {
    videoKind,
    audioKind,
    videoLabel,
    audioLabel,
    hasVideo,
    hasAudio,
    mse,
    nativeHls,
    webrtcSecure,
    hls: { supported: hlsSupported, videoOk: hlsVideoOk, audioOk: hlsAudioOk, reasons: hlsReasons },
    flv: { supported: flvSupported, videoOk: flvVideoOk, audioOk: flvAudioOk, reasons: flvReasons },
    webrtc: { supported: webrtcSupported, videoOk: webrtcVideoOk, audioOk: webrtcAudioOk, reasons: webrtcReasons },
    support,
    preferred
  };
}

export function codecSummary(analysis) {
  const parts = [];
  if (analysis.hasVideo) parts.push(analysis.videoLabel);
  if (analysis.hasAudio) parts.push(analysis.audioLabel);
  return parts.join(' + ');
}
