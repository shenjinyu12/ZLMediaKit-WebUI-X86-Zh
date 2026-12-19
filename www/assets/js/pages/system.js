import { pageHead, loadingBlock, errorBlock, pill } from '../ui.js';
import { icon } from '../icons.js';
import { esc, formatCount, formatDateTimeText } from '../utils.js';

const STAT_LABELS = {
  MediaSource: '媒体源',
  MultiMediaSourceMuxer: '转协议复用器',
  Frame: '媒体帧',
  FrameImp: '帧对象',
  RtpPacket: 'RTP 包',
  RtmpPacket: 'RTMP 包',
  Socket: 'Socket',
  TcpServer: 'TCP 服务',
  TcpSession: 'TCP 会话',
  UdpServer: 'UDP 服务',
  UdpSession: 'UDP 会话',
  TcpClient: 'TCP 客户端',
  Buffer: '缓冲区',
  BufferRaw: '原始缓冲',
  BufferLikeString: '字符串缓冲',
  BufferList: '缓冲列表'
};

const STAT_ORDER = ['MediaSource', 'MultiMediaSourceMuxer', 'TcpSession', 'Socket', 'TcpServer', 'UdpServer', 'TcpClient', 'RtpPacket', 'RtmpPacket', 'Frame', 'Buffer', 'UdpSession'];

function portRow(label, value, hint = '') {
  const port = Number(value);
  const enabled = Number.isFinite(port) && port > 0;
  return `
    <div class="info-row">
      <span class="info-label">${esc(label)}</span>
      <span class="info-value">${enabled ? `<code>${esc(String(port))}</code>` : '<span class="muted">关闭</span>'} ${hint ? `<span class="muted" style="font-size:11px">${esc(hint)}</span>` : ''}</span>
    </div>
  `;
}

export function mount(root, ctx) {
  const state = { version: null, config: null, stats: null, loading: false, loadedOnce: false };

  root.innerHTML = `
    <div class="page-enter">
      ${pageHead({
        title: '系统信息',
        description: '查看 MediaServer 版本、运行对象统计、监听配置与常用文档入口。',
        actionsHtml: `<a class="btn btn-outline" href="/swagger/" target="_blank" rel="noopener">${icon('code')}<span>API 文档</span>${icon('external')}</a>`
      })}
      <div id="systemBody">${loadingBlock('正在读取系统信息…')}</div>
    </div>
  `;
  const body = root.querySelector('#systemBody');

  root.addEventListener('click', (event) => {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    if (actionEl.dataset.action === 'system-retry') load(true);
    else if (actionEl.dataset.action === 'goto-config') ctx.navigate('#/config');
  });

  function renderShell() {
    body.innerHTML = `
      <section class="card system-hero">
        <span class="system-hero-icon">${icon('layers')}</span>
        <div>
          <h3>ZLMediaKit Web Console</h3>
          <p>一套为 ZLMediaKit 深度整合的本地控制台，覆盖直播预览、拉流代理、录像回放、会话排查与配置管理。所有资源随 www 目录离线提供，不依赖外部 CDN。</p>
        </div>
      </section>
      <div class="system-grid">
        <section class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">${icon('server')} 服务器版本</h3>
              <p class="card-desc">当前连接的 MediaServer 实例与构建信息。</p>
            </div>
          </div>
          <div class="card-body" id="sysVersion"></div>
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">${icon('activity')} 运行对象统计</h3>
              <p class="card-desc">来自 getStatistic 的实时对象计数，可辅助定位连接与缓存情况。</p>
            </div>
          </div>
          <div class="card-body" id="sysStats"></div>
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">${icon('link')} 监听端口</h3>
              <p class="card-desc">当前配置下各协议的监听端口，修改请前往配置中心。</p>
            </div>
            <button type="button" class="card-link" data-action="goto-config">配置中心 ${icon('chevron-right')}</button>
          </div>
          <div class="card-body" id="sysPorts"></div>
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">${icon('external')} 文档与资源</h3>
              <p class="card-desc">ZLMediaKit 官方文档与项目资源。</p>
            </div>
          </div>
          <div class="card-body">
            <div class="link-list">
              <a class="link-item" href="/swagger/" target="_blank" rel="noopener">
                ${icon('code')}
                <span class="link-copy"><strong>HTTP API 文档（Swagger）</strong><span>浏览当前服务提供的接口与参数</span></span>
                ${icon('external')}
              </a>
              <a class="link-item" href="https://github.com/ZLMediaKit/ZLMediaKit" target="_blank" rel="noopener">
                ${icon('external')}
                <span class="link-copy"><strong>ZLMediaKit GitHub</strong><span>源码、版本发布与问题反馈</span></span>
                ${icon('external')}
              </a>
              <a class="link-item" href="https://github.com/ZLMediaKit/ZLMediaKit/wiki" target="_blank" rel="noopener">
                ${icon('help-circle')}
                <span class="link-copy"><strong>ZLMediaKit Wiki</strong><span>安装、配置、拉流与推流使用说明</span></span>
                ${icon('external')}
              </a>
              <a class="link-item" href="https://github.com/ZLMediaKit/ZLMediaKit/issues" target="_blank" rel="noopener">
                ${icon('info')}
                <span class="link-copy"><strong>问题反馈</strong><span>反馈 Bug 或查看已知问题</span></span>
                ${icon('external')}
              </a>
            </div>
          </div>
        </section>
      </div>
      <p class="form-note" style="margin-top:18px;justify-content:center">${icon('info')}<span>控制台版本 2.1.0 · 页面与依赖全部位于本地 <code>www</code> 目录，可独立替换使用。</span></p>
    `;
  }

  function updateContent(v) {
    const cfg = v.config || {};
    const version = v.version || {};
    const stats = v.stats || {};
    const versionEl = body.querySelector('#sysVersion');
    if (!versionEl) return;

    versionEl.innerHTML = `
      <div class="info-list">
        <div class="info-row"><span class="info-label">分支</span><span class="info-value mono">${esc(version.branchName || '—')}</span></div>
        <div class="info-row"><span class="info-label">Git 提交</span><span class="info-value mono">${esc(version.commitHash || '—')}</span></div>
        <div class="info-row"><span class="info-label">构建时间</span><span class="info-value">${esc(formatDateTimeText(version.buildTime))}</span></div>
        <div class="info-row"><span class="info-label">媒体服务器 ID</span><span class="info-value mono">${esc(cfg['general.mediaServerId'] || '—')}</span></div>
        <div class="info-row"><span class="info-label">虚拟主机</span><span class="info-value">${cfg['general.enableVhost'] === '1' ? '已启用' : '未启用'}</span></div>
        <div class="info-row"><span class="info-label">当前访问地址</span><span class="info-value mono">${esc(location.origin)}</span></div>
        <div class="info-row"><span class="info-label">API 根路径</span><span class="info-value mono">${esc(location.origin)}/index/api/</span></div>
        <div class="info-row"><span class="info-label">控制台版本</span><span class="info-value">2.1.0</span></div>
      </div>
    `;

    const statsEl = body.querySelector('#sysStats');
    const keys = [...STAT_ORDER.filter((key) => Object.prototype.hasOwnProperty.call(stats, key)), ...Object.keys(stats).filter((key) => !STAT_ORDER.includes(key))];
    statsEl.innerHTML = keys.length
      ? `<div class="stat-object-grid">${keys.map((key) => `
          <div class="stat-object" title="${esc(key)}">
            <span>${esc(STAT_LABELS[key] || key)}</span>
            <strong>${formatCount(stats[key])}</strong>
          </div>
        `).join('')}</div>`
      : '<p class="muted">暂无对象统计。</p>';

    const portsEl = body.querySelector('#sysPorts');
    const featurePills = [
      cfg['protocol.enable_hls'] === '1' ? pill('HLS 已启用', 'green', { dot: true }) : pill('HLS 已关闭', 'neutral'),
      cfg['protocol.enable_mp4'] === '1' ? pill('MP4 录制已启用', 'green', { dot: true }) : pill('MP4 录制未启用', 'neutral'),
      cfg['protocol.enable_rtsp'] === '1' ? pill('RTSP / WebRTC 已启用', 'blue', { dot: true }) : pill('RTSP / WebRTC 已关闭', 'neutral'),
      cfg['protocol.enable_rtmp'] === '1' ? pill('RTMP / FLV 已启用', 'blue', { dot: true }) : pill('RTMP / FLV 已关闭', 'neutral')
    ].join('');
    portsEl.innerHTML = `
      <div class="inline-actions" style="margin-bottom:14px">${featurePills}</div>
      <div class="info-list">
        ${portRow('HTTP', cfg['http.port'], 'API / HLS / FLV / WebRTC')}
        ${portRow('HTTPS', cfg['http.sslport'], 'TLS 加密 Web 服务')}
        ${portRow('RTSP', cfg['rtsp.port'], 'TCP')}
        ${portRow('RTSPS', cfg['rtsp.sslport'])}
        ${portRow('RTMP', cfg['rtmp.port'], 'TCP')}
        ${portRow('RTMPS', cfg['rtmp.sslport'])}
        ${portRow('WebRTC UDP', cfg['rtc.port'], 'ICE 媒体')}
        ${portRow('WebRTC TCP', cfg['rtc.tcpPort'], 'ICE 媒体')}
        ${portRow('SRT', cfg['srt.port'], 'UDP')}
        ${portRow('RTP Proxy', cfg['rtp_proxy.port'], 'UDP')}
        ${portRow('Shell', cfg['shell.port'], '调试通道')}
        ${portRow('ONVIF', cfg['onvif.port'])}
      </div>
    `;
  }

  async function load(initial = false) {
    if (state.loading) return;
    state.loading = true;
    if (initial) body.innerHTML = loadingBlock('正在读取系统信息…');
    try {
      const [versionResult, config, statResult] = await Promise.all([
        ctx.api.get('version').catch(() => null),
        ctx.ensureConfig(true),
        ctx.api.get('getStatistic').catch(() => ({ data: {} }))
      ]);
      const version = versionResult && versionResult.data ? versionResult.data : (ctx.state.version || null);
      if (versionResult && versionResult.data) {
        ctx.state.version = versionResult.data;
        if (typeof ctx.refreshVersionLabel === 'function') ctx.refreshVersionLabel();
      }
      state.version = version;
      state.config = config;
      state.stats = statResult && statResult.data ? statResult.data : {};
      state.loadedOnce = true;
      if (!body.querySelector('.system-grid')) renderShell();
      updateContent({ version, config, stats: state.stats });
    } catch (err) {
      if (!state.loadedOnce) {
        body.innerHTML = errorBlock(err && err.message ? err.message : '无法读取系统信息。', 'system-retry');
      }
    } finally {
      state.loading = false;
    }
  }

  load(true);

  return {
    refresh: () => load(false),
    autoRefresh: true
  };
}
