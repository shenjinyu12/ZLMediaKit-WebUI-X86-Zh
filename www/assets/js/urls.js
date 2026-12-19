import { isDefaultVhost, resolveHostName } from './utils.js';

function portOf(config, key, fallback) {
  const value = config ? Number(config[key]) : NaN;
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function vhostQuery(vhost) {
  return isDefaultVhost(vhost) ? '' : `vhost=${encodeURIComponent(vhost)}`;
}

/**
 * Build all public endpoint URLs for a stream.
 * Web/HTTP URLs intentionally use location.origin so the console keeps working
 * behind a reverse proxy or on a non-default HTTP port.
 */
export function buildStreamUrls(config, app, stream, vhost) {
  const cfg = config || {};
  const host = resolveHostName();
  const origin = location.origin;
  const appPart = encodeURIComponent(app || 'live');
  const streamPart = encodeURIComponent(stream || 'test');
  const vq = vhostQuery(vhost);
  const vqSuffix = vq ? `?${vq}` : '';
  const vqAmp = vq ? `&${vq}` : '';

  const rtmpPort = portOf(cfg, 'rtmp.port', 1935);
  const rtmpSslPort = portOf(cfg, 'rtmp.sslport', 0);
  const rtspPort = portOf(cfg, 'rtsp.port', 554);
  const rtspSslPort = portOf(cfg, 'rtsp.sslport', 0);

  const rtmp = `rtmp://${host}:${rtmpPort}/${appPart}/${streamPart}${vqSuffix}`;
  const rtsp = `rtsp://${host}:${rtspPort}/${appPart}/${streamPart}${vqSuffix}`;
  const rtmps = rtmpSslPort ? `rtmps://${host}:${rtmpSslPort}/${appPart}/${streamPart}${vqSuffix}` : '';
  const rtsps = rtspSslPort ? `rtsps://${host}:${rtspSslPort}/${appPart}/${streamPart}${vqSuffix}` : '';
  const hls = `${origin}/${appPart}/${streamPart}/hls.m3u8${vqSuffix}`;
  const hlsFmp4 = `${origin}/${appPart}/${streamPart}/hls.fmp4.m3u8${vqSuffix}`;
  const flv = `${origin}/${appPart}/${streamPart}.live.flv${vqSuffix}`;
  const fmp4 = `${origin}/${appPart}/${streamPart}.live.mp4${vqSuffix}`;
  const webrtc = `${origin}/index/api/webrtc?app=${appPart}&stream=${streamPart}&type=play${vqAmp}`;

  const play = [
    { id: 'webrtc', label: 'WebRTC', kind: 'API', url: webrtc, hint: '低延迟', player: 'webrtc' },
    { id: 'flv', label: 'HTTP-FLV', kind: '播放', url: flv, hint: '低延迟', player: 'flv' },
    { id: 'hls', label: 'HLS', kind: '播放', url: hls, hint: '高兼容', player: 'hls' },
    { id: 'rtmp', label: 'RTMP', kind: '播放 / 推流', url: rtmp },
    { id: 'rtsp', label: 'RTSP', kind: '播放 / 推流', url: rtsp },
    { id: 'fmp4', label: 'HTTP-FMP4', kind: '播放', url: fmp4 },
    { id: 'hlsFmp4', label: 'HLS-FMP4', kind: '播放', url: hlsFmp4 }
  ].filter((item) => item.url);
  if (rtmps) play.push({ id: 'rtmps', label: 'RTMPS', kind: '播放 / 推流', url: rtmps });
  if (rtsps) play.push({ id: 'rtsps', label: 'RTSPS', kind: '播放 / 推流', url: rtsps });

  const push = [
    { id: 'rtmp', label: 'RTMP 推流', kind: '推流', url: rtmp },
    { id: 'rtsp', label: 'RTSP 推流', kind: '推流', url: rtsp }
  ];
  if (rtmps) push.push({ id: 'rtmps', label: 'RTMPS 推流', kind: '推流', url: rtmps });
  if (rtsps) push.push({ id: 'rtsps', label: 'RTSPS 推流', kind: '推流', url: rtsps });

  return {
    rtmp, rtsp, rtmps, rtsps, hls, hlsFmp4, flv, fmp4, webrtc,
    play: play.filter((item) => item.id !== 'hlsFmp4'),
    push,
    enabled: {
      hls: cfg['protocol.enable_hls'] !== '0',
      flv: cfg['protocol.enable_rtmp'] !== '0',
      fmp4: cfg['protocol.enable_fmp4'] !== '0',
      webrtc: cfg['protocol.enable_rtsp'] !== '0'
    }
  };
}
