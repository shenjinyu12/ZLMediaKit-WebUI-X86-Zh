import { openDialog, setButtonBusy, toast } from './ui.js';
import { esc, parseStreamNameFromUrl } from './utils.js';

function boolDefault(config, key, fallback) {
  if (!config || config[key] === undefined) return fallback ? '1' : '0';
  return String(config[key]) === '1' || String(config[key]).toLowerCase() === 'true' ? '1' : '0';
}

function toggleHtml(id, label, checked) {
  return `
    <label class="form-toggle" for="${id}">
      <span>${esc(label)}</span>
      <span class="switch">
        <input type="checkbox" id="${id}"${checked ? ' checked' : ''}>
        <span class="switch-track"></span>
      </span>
    </label>
  `;
}

export function openProxyDialog(ctx) {
  const cfg = ctx.getConfigSnapshot() || {};
  const defaults = {
    enable_rtsp: boolDefault(cfg, 'protocol.enable_rtsp', true),
    enable_rtmp: boolDefault(cfg, 'protocol.enable_rtmp', true),
    enable_hls: boolDefault(cfg, 'protocol.enable_hls', true),
    enable_mp4: '0',
    enable_ts: boolDefault(cfg, 'protocol.enable_ts', true),
    enable_fmp4: boolDefault(cfg, 'protocol.enable_fmp4', true),
    enable_audio: boolDefault(cfg, 'protocol.enable_audio', true)
  };
  const body = document.createElement('div');
  body.innerHTML = `
    <form id="proxyForm" novalidate>
      <div class="form-grid">
        <div class="form-field wide">
          <label for="proxyUrl">拉流地址 <small>RTSP / RTMP / HLS</small></label>
          <input class="input" id="proxyUrl" name="url" type="text" autocomplete="off" spellcheck="false" placeholder="rtsp://user:pass@192.168.1.20:554/Streaming/Channels/101">
          <p class="help">支持 RTSP、RTMP、HTTP(S)-HLS 等来源。凭据请直接写入地址，例如 <code>rtsp://admin:密码@192.168.1.20/...</code>。</p>
        </div>
        <div class="form-field">
          <label for="proxyApp">应用名 <code>app</code></label>
          <input class="input" id="proxyApp" name="app" type="text" value="live" autocomplete="off" spellcheck="false" placeholder="live">
          <p class="help">拉流成功后，流地址中的第一段路径。</p>
        </div>
        <div class="form-field">
          <label for="proxyStream">流 ID <code>stream</code> <small>留空将从地址自动提取</small></label>
          <input class="input" id="proxyStream" name="stream" type="text" autocomplete="off" spellcheck="false" placeholder="camera01">
          <p class="help">建议使用字母、数字、下划线和短横线。</p>
        </div>
      </div>

      <div class="form-section-title">拉流成功后转换的协议</div>
      <div class="form-toggle-grid">
        ${toggleHtml('proxyRtsp', 'RTSP / WebRTC', defaults.enable_rtsp === '1')}
        ${toggleHtml('proxyRtmp', 'RTMP / HTTP-FLV', defaults.enable_rtmp === '1')}
        ${toggleHtml('proxyHls', 'HLS', defaults.enable_hls === '1')}
        ${toggleHtml('proxyMp4', '同时录制 MP4', defaults.enable_mp4 === '1')}
        ${toggleHtml('proxyTs', 'HTTP-TS', defaults.enable_ts === '1')}
        ${toggleHtml('proxyFmp4', 'HTTP-FMP4', defaults.enable_fmp4 === '1')}
        ${toggleHtml('proxyAudio', '保留音频', defaults.enable_audio === '1')}
      </div>

      <div class="form-error" id="proxyError" hidden></div>

      <details class="advanced">
        <summary><svg class="icon"><use href="#i-chevron-right"></use></svg> 高级选项</summary>
        <div class="form-grid">
          <div class="form-field">
            <label for="proxyVhost">虚拟主机 <code>vhost</code></label>
            <input class="input" id="proxyVhost" type="text" value="__defaultVhost__" autocomplete="off" spellcheck="false">
          </div>
          <div class="form-field">
            <label for="proxyRetry">失败重试次数 <code>retry_count</code></label>
            <input class="input" id="proxyRetry" type="number" value="-1" step="1" min="-1">
            <p class="help">-1 表示无限重试，0 表示不重试。</p>
          </div>
          <div class="form-field">
            <label for="proxyTimeout">建立连接超时 (秒) <code>timeout_sec</code></label>
            <input class="input" id="proxyTimeout" type="number" value="10" step="1" min="1" max="60">
            <p class="help">源站响应较慢时可适当调大。</p>
          </div>
        </div>
      </details>
      <p class="form-note"><svg class="icon"><use href="#i-info"></use></svg><span>添加后 ZLMediaKit 会立即连接源地址。成功时流会出现在“直播流”中；若源站暂时离线，将在后台继续重试。</span></p>
    </form>
  `;

  const footer = document.createElement('div');
  footer.className = 'inline-actions';
  footer.innerHTML = `
    <button type="button" class="btn btn-outline" data-dialog-cancel>取消</button>
    <button type="button" class="btn btn-primary" data-proxy-submit>
      <svg class="icon"><use href="#i-plus"></use></svg><span>开始拉流</span>
    </button>
  `;

  let dialog = null;
  const handle = openDialog({
    title: '添加拉流代理',
    subtitle: '把摄像机、直播源或在线流接入 ZLMediaKit。',
    iconName: 'proxy',
    size: 'lg',
    body,
    footer,
    onMount(h) {
      dialog = h;
      const form = h.body.querySelector('#proxyForm');
      const urlInput = h.body.querySelector('#proxyUrl');
      const appInput = h.body.querySelector('#proxyApp');
      const streamInput = h.body.querySelector('#proxyStream');
      const errorBox = h.body.querySelector('#proxyError');
      const submitBtn = h.footer.querySelector('[data-proxy-submit]');
      let streamTouched = false;

      const showError = (message) => {
        errorBox.textContent = message;
        errorBox.hidden = !message;
      };

      const collect = () => ({
        url: urlInput.value.trim(),
        app: appInput.value.trim() || 'live',
        stream: streamInput.value.trim(),
        vhost: h.body.querySelector('#proxyVhost').value.trim() || '__defaultVhost__',
        retry_count: h.body.querySelector('#proxyRetry').value.trim() || '-1',
        timeout_sec: h.body.querySelector('#proxyTimeout').value.trim() || '10',
        enable_rtsp: h.body.querySelector('#proxyRtsp').checked ? '1' : '0',
        enable_rtmp: h.body.querySelector('#proxyRtmp').checked ? '1' : '0',
        enable_hls: h.body.querySelector('#proxyHls').checked ? '1' : '0',
        enable_mp4: h.body.querySelector('#proxyMp4').checked ? '1' : '0',
        enable_ts: h.body.querySelector('#proxyTs').checked ? '1' : '0',
        enable_fmp4: h.body.querySelector('#proxyFmp4').checked ? '1' : '0',
        enable_audio: h.body.querySelector('#proxyAudio').checked ? '1' : '0'
      });

      const validate = (params) => {
        if (!params.url) return '请填写拉流地址。';
        if (!/^[A-Za-z0-9_.-]+$/.test(params.app)) return '应用名只能包含字母、数字、点、下划线和短横线。';
        if (!/^[A-Za-z0-9_.-]+$/.test(params.stream)) return '流 ID 只能包含字母、数字、点、下划线和短横线。';
        if (!Number.isFinite(Number(params.retry_count)) || Number(params.retry_count) < -1) return '重试次数必须是不小于 -1 的整数。';
        const timeout = Number(params.timeout_sec);
        if (!Number.isFinite(timeout) || timeout <= 0 || timeout > 60) return '连接超时需在 1 到 60 秒之间。';
        return '';
      };

      const syncStreamFromUrl = () => {
        if (streamTouched) return;
        const derived = parseStreamNameFromUrl(urlInput.value);
        if (derived) streamInput.value = derived;
      };

      urlInput.addEventListener('input', syncStreamFromUrl);
      urlInput.addEventListener('blur', syncStreamFromUrl);
      streamInput.addEventListener('input', () => { streamTouched = streamInput.value.trim() !== ''; });
      streamInput.addEventListener('focus', () => { streamTouched = true; });

      const submit = async () => {
        showError('');
        const params = collect();
        if (!params.stream) syncStreamFromUrl();
        const data = collect();
        const validation = validate(data);
        if (validation) {
          showError(validation);
          if (validation.includes('拉流地址')) urlInput.focus();
          else if (validation.includes('应用名')) appInput.focus();
          else if (validation.includes('流 ID')) streamInput.focus();
          return;
        }
        const timeoutMs = Math.min(65000, Math.max(20000, Number(data.timeout_sec) * 1000 + 8000));
        setButtonBusy(submitBtn, true, '正在连接源站…');
        try {
          const result = await ctx.api.get('addStreamProxy', data, { timeoutMs });
          const key = result && result.data && result.data.key;
          handle.close();
          toast(key ? `拉流成功：${key}` : '拉流成功', 'success');
          if (typeof ctx.refreshCurrent === 'function') await ctx.refreshCurrent();
        } catch (err) {
          const message = err && err.message ? err.message : '添加失败，请检查拉流地址与源站网络。';
          showError(message);
          setButtonBusy(submitBtn, false);
        }
      };

      form.addEventListener('submit', (event) => {
        event.preventDefault();
        submit();
      });
      h.footer.querySelector('[data-dialog-cancel]').addEventListener('click', () => h.close());
      submitBtn.addEventListener('click', submit);
    },
    onClose() {
      if (dialog) dialog = null;
    }
  });
  return handle;
}
