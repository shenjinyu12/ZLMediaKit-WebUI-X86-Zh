import { openDialog, pill, setButtonBusy, toast } from './ui.js';
import { icon } from './icons.js';
import { copyText, codecLabel, esc, formatCount, loadScriptOnce, originLabel } from './utils.js';
import { buildStreamUrls } from './urls.js';
import { analyzeStreamCodecs, codecSummary, isWebRtcSecureContext } from './codec-support.js';

function scriptUrl(path) {
  return new URL(path, document.baseURI).href;
}

function friendlyPlaybackError(error, fallback) {
  if (!error) return fallback;
  if (typeof error === 'string') return error;
  if (error.message) return error.message;
  return fallback;
}

export function createPlayer(ctx) {
  let dialog = null;
  let video = null;
  let overlay = null;
  let stream = null;
  let options = {};
  let activeTab = 'hls';
  let token = 0;
  let hls = null;
  let flv = null;
  let rtc = null;
  let urls = null;
  let hasError = false;
  let recording = false;
  let elements = {};
  let analysis = null;
  let playRetryCount = 0;

  function cleanupPlayback() {
    token += 1;
    hasError = false;
    playRetryCount = 0;
    try { if (hls) hls.destroy(); } catch (e) {}
    hls = null;
    try {
      if (flv) {
        flv.pause();
        flv.unload();
        flv.detachMediaElement();
        flv.destroy();
      }
    } catch (e) {}
    flv = null;
    try { if (rtc) rtc.close(); } catch (e) {}
    rtc = null;
    if (video) {
      try {
        video.pause();
        video.removeAttribute('src');
        if ('srcObject' in video) video.srcObject = null;
        video.load();
      } catch (e) {}
    }
  }

  function showOverlay(kind, title, message) {
    if (!overlay) return;
    overlay.classList.remove('hidden');
    overlay.dataset.kind = kind;
    if (kind === 'loading') {
      overlay.innerHTML = `
        <span class="spinner" aria-hidden="true"></span>
        <strong>${esc(title)}</strong>
        ${message ? `<p>${esc(message)}</p>` : ''}
      `;
      return;
    }
    if (kind === 'tap') {
      overlay.innerHTML = `
        <span class="overlay-icon">${icon('play')}</span>
        <strong>${esc(title || '点击开始播放')}</strong>
        ${message ? `<p>${esc(message)}</p>` : ''}
        <button type="button" class="btn btn-primary btn-sm" data-player-tap>${icon('play')}<span>播放</span></button>
      `;
      return;
    }
    if (kind === 'blocked') {
      overlay.innerHTML = `
        <span class="overlay-icon">${icon('alert-triangle')}</span>
        <strong>${esc(title || '当前浏览器无法播放此流')}</strong>
        ${message ? `<p>${esc(message)}</p>` : ''}
      `;
      return;
    }
    overlay.innerHTML = `
      <span class="overlay-icon">${icon('alert-triangle')}</span>
      <strong>${esc(title || '播放失败')}</strong>
      ${message ? `<p>${esc(message)}</p>` : ''}
      <button type="button" class="btn btn-primary btn-sm" data-player-retry>${icon('refresh')}<span>重试</span></button>
    `;
  }

  function hideOverlay() {
    if (overlay) overlay.classList.add('hidden');
  }

  function showError(message, title = '播放失败') {
    if (hasError) return;
    hasError = true;
    showOverlay('error', title, message);
  }

  function tryPlay(myToken) {
    if (!video || myToken !== token) return;
    const promise = video.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch((err) => {
        if (myToken !== token) return;
        if (err && err.name === 'NotAllowedError') {
          showOverlay('tap', '点击开始播放', '浏览器阻止了自动播放，点击按钮开始播放。');
        } else if (err && err.name === 'AbortError') {
          // Loading a new media source (or switching protocol) interrupts a
          // pending play() promise. Retry briefly instead of reporting a
          // spurious "无法开始播放" error.
          if (playRetryCount < 2) {
            playRetryCount += 1;
            setTimeout(() => {
              if (myToken === token && video && video.paused && !hasError) tryPlay(myToken);
            }, 320);
          }
        } else if (!hasError) {
          showError(friendlyPlaybackError(err, '无法开始播放，请稍后重试。'), '无法开始播放');
        }
      });
    }
  }

  function updateSegmented() {
    if (!elements.tabs) return;
    elements.tabs.querySelectorAll('[data-player-tab]').forEach((btn) => {
      const active = btn.dataset.playerTab === activeTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function updateUrlBar() {
    if (!urls || !elements.urlBox) return;
    const item = urls.play.find((p) => p.player === activeTab);
    if (!item) return;
    elements.urlBox.textContent = item.url;
    elements.urlBox.title = item.url;
    if (elements.urlKind) elements.urlKind.textContent = item.label;
  }

  function updateHint() {
    if (!elements.hint) return;
    const map = {
      webrtc: 'WebRTC 延迟最低，适合实时预览；需要在 HTTPS 或 localhost 下使用，并要求浏览器允许自动播放。',
      flv: 'HTTP-FLV 基于短连接直播流，延迟较低，仅支持 H.264 + AAC/MP3 编码。',
      hls: 'HLS 兼容性最好，适合通过普通 HTTP 访问；延迟通常在数秒级，切片刚生成时首屏可能需要等待。'
    };
    elements.hint.textContent = map[activeTab] || '';
  }

  function updateNotice() {
    const notice = elements.notice;
    if (!notice) return;
    if (!analysis) {
      notice.hidden = true;
      notice.innerHTML = '';
      return;
    }
    const parts = [];
    let warning = false;
    const summary = codecSummary(analysis);
    const allUnsupported = !analysis.support.webrtc && !analysis.support.hls && !analysis.support.flv;
    if (allUnsupported) {
      warning = true;
      parts.push(`当前流为 ${summary || '未知编码'}，这个浏览器无法解码。请开启浏览器硬件加速，或改用支持 H.265 的 Chrome / Edge；也可以切到摄像头的 H.264 子码流，或在服务端转码为 H.264 + AAC。`);
      if (!isWebRtcSecureContext()) parts.push('WebRTC 还需要通过 HTTPS 或 localhost 访问。');
    } else {
      if (!analysis.flv.supported && summary) {
        parts.push(`当前流为 ${summary}，HTTP-FLV 不可用：${analysis.flv.reasons.join('；')}。`);
      }
      if (activeTab === 'webrtc' && analysis.hasAudio && !analysis.webrtc.audioOk) {
        warning = true;
        parts.push(`当前 WebRTC 连接不会携带 ${analysis.audioLabel} 音频，如需声音建议切换到 HLS。`);
      }
      if (activeTab === 'hls' && analysis.hasAudio && !analysis.hls.audioOk) {
        warning = true;
        parts.push(`HLS 无法携带 ${analysis.audioLabel} 音频，当前仅画面可用；如需声音建议使用 WebRTC。`);
      }
      if (activeTab === 'flv' && analysis.hasAudio && !analysis.flv.audioOk) {
        warning = true;
        parts.push(`HTTP-FLV 无法携带 ${analysis.audioLabel} 音频。`);
      }
    }
    if (!parts.length) {
      notice.hidden = true;
      notice.innerHTML = '';
      return;
    }
    notice.hidden = false;
    notice.className = `player-notice${warning ? ' is-warn' : ''}`;
    notice.innerHTML = `${icon(warning ? 'alert-triangle' : 'info')}<div>${parts.map((part) => esc(part)).join('<br>')}</div>`;
  }

  function tabButton(tab, title, subtitle) {
    const support = analysis && analysis[tab] ? analysis[tab] : { supported: true, reasons: [] };
    const disabled = !support.supported;
    const disabledReason = disabled ? support.reasons.join('；') : '';
    const titleAttr = disabled ? disabledReason : `${title} · ${subtitle}`;
    return `
      <button type="button" class="seg-btn" role="tab" data-player-tab="${tab}"${disabled ? ' disabled aria-disabled="true"' : ''} title="${esc(titleAttr)}">
        <span class="seg-title">${esc(title)}</span><span class="seg-sub">${esc(disabled ? '不兼容' : subtitle)}</span>
      </button>
    `;
  }

  function updateRecordButton() {
    const btn = elements.recordBtn;
    if (!btn) return;
    btn.classList.toggle('is-on', recording);
    btn.innerHTML = `${icon(recording ? 'circle-stop' : 'circle-dot')}<span>${recording ? '停止录制' : '录制 MP4'}</span>`;
    btn.setAttribute('aria-pressed', recording ? 'true' : 'false');
  }

  async function startPlayback(tab) {
    if (analysis && analysis[tab] && !analysis[tab].supported) {
      showError(analysis[tab].reasons.join('；') || '当前协议与流编码不兼容。', '协议不兼容');
      return;
    }
    cleanupPlayback();
    const myToken = token;
    activeTab = tab;
    hasError = false;
    updateSegmented();
    updateUrlBar();
    updateHint();
    updateNotice();
    const loadingCopy = {
      webrtc: ['正在建立 WebRTC 连接…', '正在与 MediaServer 交换 SDP 与 ICE 候选。'],
      hls: ['正在加载 HLS 播放列表…', '首次加载需要等待播放列表生成。'],
      flv: ['正在连接 HTTP-FLV…', '正在等待首个 FLV 媒体数据包。']
    };
    showOverlay('loading', loadingCopy[tab][0], loadingCopy[tab][1]);
    const item = urls.play.find((p) => p.player === tab);
    if (!item) {
      showError('未找到当前协议的播放地址。');
      return;
    }
    const url = item.url;
    try {
      if (tab === 'webrtc') {
        if (!isWebRtcSecureContext()) throw new Error('WebRTC 需要在 HTTPS 或 localhost 环境下播放。');
        await loadScriptOnce(scriptUrl('assets/vendor/ZLMRTCClient.js'));
        if (myToken !== token) return;
        if (!window.ZLMRTCClient) throw new Error('WebRTC 播放组件未能加载。');
        rtc = new window.ZLMRTCClient.Endpoint({
          element: video,
          debug: false,
          zlmsdpUrl: url,
          simulcast: false,
          useCamera: false,
          audioEnable: true,
          videoEnable: true,
          recvOnly: true,
          usedatachannel: false
        });
        const Events = window.ZLMRTCClient.Events;
        rtc.on(Events.WEBRTC_ON_REMOTE_STREAMS, () => {
          if (myToken !== token) return;
          hideOverlay();
          tryPlay(myToken);
        });
        rtc.on(Events.WEBRTC_OFFER_ANWSER_EXCHANGE_FAILED, (ret) => {
          if (myToken !== token) return;
          const message = (ret && (ret.msg || ret.message)) ? (ret.msg || ret.message) : 'SDP 交换失败，请检查流是否存在以及 WebRTC 是否启用。';
          showError(`WebRTC 连接失败：${message}`);
        });
        rtc.on(Events.WEBRTC_ICE_CANDIDATE_ERROR, () => {
          if (myToken !== token) return;
          showError('WebRTC ICE 协商失败，请检查媒体端口和防火墙设置。');
        });
        rtc.on(Events.WEBRTC_ON_CONNECTION_STATE_CHANGE, (state) => {
          if (myToken !== token) return;
          if (state === 'failed') {
            showError('WebRTC 连接失败。请确认服务器 UDP/TCP 媒体端口可访问，或切换 HLS / FLV 播放。');
          } else if (state === 'disconnected') {
            showOverlay('loading', '连接已中断', 'WebRTC 正在尝试恢复连接…');
          } else if (state === 'connected' || state === 'completed') {
            hideOverlay();
            tryPlay(myToken);
          }
        });
        return;
      }

      if (tab === 'hls') {
        await loadScriptOnce(scriptUrl('assets/vendor/hls.min.js'));
        if (myToken !== token) return;
        const HlsLib = window.Hls;
        if (HlsLib && HlsLib.isSupported()) {
          hls = new HlsLib({
            enableWorker: true,
            lowLatencyMode: true,
            backBufferLength: 60,
            liveSyncDurationCount: 2,
            liveMaxLatencyDurationCount: 6,
            maxBufferLength: 12,
            manifestLoadingTimeOut: 12000,
            manifestLoadingMaxRetry: 2,
            levelLoadingTimeOut: 12000,
            fragLoadingTimeOut: 15000
          });
          let networkRetry = 0;
          let mediaRetry = 0;
          hls.on(HlsLib.Events.MANIFEST_PARSED, () => {
            if (myToken === token) tryPlay(myToken);
          });
          hls.on(HlsLib.Events.ERROR, (_event, data) => {
            if (!data || !data.fatal || myToken !== token) return;
            if (data.type === HlsLib.ErrorTypes.NETWORK_ERROR && networkRetry < 1) {
              networkRetry += 1;
              showOverlay('loading', 'HLS 网络重试', '正在重新加载播放列表…');
              hls.startLoad();
              return;
            }
            if (data.type === HlsLib.ErrorTypes.MEDIA_ERROR && mediaRetry < 1) {
              mediaRetry += 1;
              hls.recoverMediaError();
              return;
            }
            const reason = data.details ? `（${data.details}）` : '';
            showError(`HLS 播放失败${reason}。请确认流在线且协议转换已启用。`);
          });
          hls.attachMedia(video);
          hls.loadSource(url);
          return;
        }
        if (video.canPlayType('application/vnd.apple.mpegurl')) {
          video.src = url;
          video.addEventListener('loadedmetadata', () => tryPlay(myToken), { once: true });
          return;
        }
        throw new Error('当前浏览器不支持 HLS 播放。请升级浏览器或使用 FLV / WebRTC。');
      }

      if (tab === 'flv') {
        await loadScriptOnce(scriptUrl('assets/vendor/flv.min.js'));
        if (myToken !== token) return;
        if (!window.flvjs || !window.flvjs.isSupported()) {
          throw new Error('当前浏览器不支持 FLV 播放（需要 Media Source Extensions）。');
        }
        flv = window.flvjs.createPlayer({
          type: 'flv',
          url,
          isLive: !options.vod,
          hasAudio: true,
          hasVideo: true
        }, {
          // flv.js' worker bundle is not compatible with every modern browser engine;
          // decoding on the main thread is reliable for live previews.
          enableWorker: false,
          enableStashBuffer: false,
          stashInitialSize: 128,
          lazyLoad: false,
          autoCleanupSourceBuffer: true,
          fixAudioTimestampGap: false
        });
        flv.on(window.flvjs.Events.ERROR, (type, details) => {
          if (myToken !== token) return;
          const reason = details || type || '未知错误';
          showError(`FLV 播放失败（${reason}）。请确认流在线并已启用 RTMP / FLV 转换。`);
        });
        flv.attachMediaElement(video);
        flv.load();
        tryPlay(myToken);
        return;
      }
    } catch (err) {
      if (myToken !== token) return;
      showError(friendlyPlaybackError(err, '无法开始播放，请稍后重试。'));
    }
  }

  function switchTab(tab, initial = false) {
    if (!urls) return;
    if (tab === activeTab && !initial) return;
    if (!['webrtc', 'hls', 'flv'].includes(tab)) tab = 'hls';
    if (analysis && analysis[tab] && !analysis[tab].supported) {
      toast(`${tab.toUpperCase()} 不兼容当前编码：${analysis[tab].reasons.join('；')}`, 'warning');
      return;
    }
    startPlayback(tab);
  }

  async function toggleRecording() {
    const btn = elements.recordBtn;
    if (!btn || !stream) return;
    const next = !recording;
    setButtonBusy(btn, true, next ? '开始录制…' : '停止录制…');
    try {
      await ctx.api.get(next ? 'startRecord' : 'stopRecord', {
        type: 1,
        vhost: stream.vhost || '__defaultVhost__',
        app: stream.app,
        stream: stream.stream
      });
      recording = next;
      updateRecordButton();
      setButtonBusy(btn, false);
      updateRecordButton();
      toast(recording ? '已开始录制 MP4' : '已停止录制 MP4', 'success');
      if (typeof ctx.refreshCurrent === 'function') ctx.refreshCurrent();
    } catch (err) {
      setButtonBusy(btn, false);
      updateRecordButton();
      toast(err && err.message ? err.message : '录制操作失败', 'error');
    }
  }

  function open(streamArg, playerOptions = {}) {
    if (!streamArg || !streamArg.app || !streamArg.stream) return;
    if (dialog) dialog.close();
    stream = streamArg;
    options = playerOptions || {};
    urls = buildStreamUrls(ctx.getConfigSnapshot ? (ctx.getConfigSnapshot() || {}) : {}, stream.app, stream.stream, stream.vhost);
    recording = !!stream.isRecordingMP4;
    const videoTrack = stream.video || null;
    const audioTrack = stream.audio || null;
    const info = [];
    if (videoTrack) {
      const parts = [codecLabel(videoTrack.codec_id_name)];
      if (videoTrack.width && videoTrack.height) parts.push(`${videoTrack.width}×${videoTrack.height}`);
      if (videoTrack.fps) parts.push(`${Math.round(videoTrack.fps)} fps`);
      info.push(parts.join(' · '));
    }
    if (audioTrack) {
      const parts = [codecLabel(audioTrack.codec_id_name)];
      if (audioTrack.sample_rate) parts.push(`${audioTrack.sample_rate} Hz`);
      info.push(parts.join(' · '));
    }
    const subtitle = [info[0], info[1], originLabel(stream.originTypeStr), `${formatCount(stream.readers || 0)} 人观看`]
      .filter(Boolean).join(' · ');
    analysis = analyzeStreamCodecs(stream);
    const preferredOrder = [options.preferred, analysis.preferred, 'webrtc', 'hls', 'flv'].filter(Boolean);
    activeTab = preferredOrder.find((tab) => ['webrtc', 'hls', 'flv'].includes(tab) && analysis.support[tab]) || 'hls';
    const canRecord = !options.vod && stream.originTypeStr !== 'mp4_vod';
    const noSupportedProtocol = !analysis.support.webrtc && !analysis.support.hls && !analysis.support.flv;

    const body = document.createElement('div');
    body.className = 'player';
    body.innerHTML = `
      <div class="player-toolbar">
        <div class="segmented" role="tablist" aria-label="播放协议">
          ${tabButton('webrtc', 'WebRTC', '亚秒级延迟')}
          ${tabButton('hls', 'HLS', '高兼容性')}
          ${tabButton('flv', 'HTTP-FLV', '低延迟')}
        </div>
        <div class="player-tools">
          ${canRecord ? `<button type="button" class="btn btn-outline btn-sm player-record-btn" data-player-record aria-pressed="false">${icon('circle-dot')}<span>录制 MP4</span></button>` : ''}
          <button type="button" class="btn btn-ghost btn-sm" data-player-retry-top${noSupportedProtocol ? ' disabled' : ''}>${icon('refresh')}<span>重新连接</span></button>
        </div>
      </div>
      <div class="video-shell">
        <video class="player-video" id="zlmPlayerVideo" controls playsinline autoplay preload="auto" muted></video>
        <div class="video-overlay" data-player-overlay></div>
      </div>
      <div class="player-meta">
        ${videoTrack ? pill(info[0], 'blue') : ''}
        ${audioTrack ? pill(info[1], 'teal') : ''}
        ${pill(originLabel(stream.originTypeStr), stream.isVod ? 'violet' : 'neutral')}
        ${stream.isRecordingHLS ? pill('HLS 转换中', 'green', { dot: true }) : ''}
        ${stream.isRecordingMP4 ? pill('MP4 录制中', 'red', { dot: true }) : ''}
      </div>
      <div class="player-notice" data-player-notice hidden></div>
      <div class="player-url-row">
        <span class="url-kind" data-player-url-kind>HLS</span>
        <code data-player-url></code>
        <button type="button" class="btn-icon" data-player-copy-url aria-label="复制播放地址">${icon('copy')}</button>
      </div>
      <div class="player-hint" data-player-hint></div>
    `;

    const handle = openDialog({
      title: options.title || `${stream.app}/${stream.stream}`,
      subtitle,
      iconName: 'play',
      size: 'xl',
      className: 'modal-player',
      body,
      onMount(h) {
        dialog = h;
        elements = {
          tabs: body.querySelector('.segmented'),
          video: body.querySelector('#zlmPlayerVideo'),
          overlay: body.querySelector('[data-player-overlay]'),
          urlBox: body.querySelector('[data-player-url]'),
          urlKind: body.querySelector('[data-player-url-kind]'),
          hint: body.querySelector('[data-player-hint]'),
          notice: body.querySelector('[data-player-notice]'),
          recordBtn: body.querySelector('[data-player-record]')
        };
        video = elements.video;
        overlay = elements.overlay;
        video.muted = true;
        updateRecordButton();

        video.addEventListener('playing', () => {
          hasError = false;
          playRetryCount = 0;
          hideOverlay();
        });
        video.addEventListener('canplay', () => {
          if (!hasError && overlay && overlay.dataset.kind === 'loading' && !overlay.classList.contains('hidden') && video.paused) {
            tryPlay(token);
          }
        });
        video.addEventListener('waiting', () => {
          if (!hasError && token) showOverlay('loading', '缓冲中…', '正在等待媒体数据。');
        });
        video.addEventListener('error', () => {
          if (activeTab === 'webrtc') return;
          const err = video.error;
          if (err) showError(`播放器错误（代码 ${err.code}）。请尝试切换协议或重新连接。`);
        });
        video.addEventListener('ended', () => {
          if (options.vod) showOverlay('tap', '播放结束', '可重新点击播放，或关闭窗口。');
        });

        overlay.addEventListener('click', (event) => {
          if (event.target.closest('[data-player-retry]')) {
            startPlayback(activeTab);
          } else if (event.target.closest('[data-player-tap]')) {
            const promise = video.play();
            if (promise && promise.catch) promise.catch(() => {});
          }
        });

        elements.tabs.addEventListener('click', (event) => {
          const btn = event.target.closest('[data-player-tab]');
          if (!btn || btn.disabled) return;
          const tab = btn.dataset.playerTab;
          if (tab && tab !== activeTab) switchTab(tab);
        });

        body.querySelector('[data-player-retry-top]').addEventListener('click', () => startPlayback(activeTab));
        body.querySelector('[data-player-copy-url]').addEventListener('click', async () => {
          const ok = await copyText(elements.urlBox.textContent);
          toast(ok ? '已复制播放地址' : '复制失败，请手动选择地址', ok ? 'success' : 'error');
        });
        if (elements.recordBtn) elements.recordBtn.addEventListener('click', toggleRecording);

        if (noSupportedProtocol) {
          const codecText = codecSummary(analysis) || '未知编码';
          const details = ['webrtc', 'hls', 'flv']
            .filter((tab) => !analysis.support[tab])
            .map((tab) => `${tab === 'webrtc' ? 'WebRTC' : tab.toUpperCase()}：${analysis[tab].reasons.join('；')}`)
            .join('。');
          elements.urlBox.textContent = '当前浏览器没有可用的播放协议';
          elements.urlKind.textContent = '—';
          updateNotice();
          updateHint();
          showOverlay('blocked', '当前浏览器无法解码此流',
            `流编码：${codecText}。${details}。建议开启浏览器硬件加速，或改用支持 H.265 的 Chrome / Edge；也可以切到摄像头的 H.264 子码流，或在服务端转码为 H.264 + AAC。`);
        } else {
          switchTab(activeTab, true);
        }
      },
      onClose() {
        cleanupPlayback();
        dialog = null;
        video = null;
        overlay = null;
        analysis = null;
        elements = {};
        if (typeof options.onClose === 'function') {
          try { options.onClose(); } catch (e) { console.error(e); }
        }
      }
    });
    return handle;
  }

  function close() {
    if (dialog) dialog.close();
  }

  return {
    open,
    close,
    isOpen() { return !!dialog; }
  };
}
