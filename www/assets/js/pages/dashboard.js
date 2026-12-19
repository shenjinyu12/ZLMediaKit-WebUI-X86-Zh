import { pageHead, pill, errorBlock, emptyBlock, loadingBlock } from '../ui.js';
import { icon } from '../icons.js';
import {
  codecLabel, esc, formatBitrate, formatCount, formatDateTimeText, formatDuration,
  formatRate, groupMedia, hashHue, originLabel, toNumber
} from '../utils.js';
import { buildStreamUrls } from '../urls.js';
import { openProxyDialog } from '../proxy-dialog.js';

function portText(value) {
  const port = Number(value);
  return Number.isFinite(port) && port > 0 ? String(port) : '关闭';
}

function average(values) {
  if (!values.length) return 0;
  return values.reduce((sum, n) => sum + toNumber(n), 0) / values.length;
}

function sparkline(history) {
  const width = 300;
  const height = 64;
  const pad = 4;
  if (!history.length) return '';
  const maxValue = Math.max(10, ...history.map((h) => Math.max(h.eventAvg, h.workAvg)));
  const stepX = history.length > 1 ? (width - pad * 2) / (history.length - 1) : 0;
  const points = (key) => history.map((h, i) => {
    const x = pad + i * stepX;
    const y = height - pad - (toNumber(h[key], 0) / maxValue) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const baseY = height - pad;
  const areaPoints = history.length > 1
    ? `${pad},${baseY} ${points('eventAvg')} ${(pad + (history.length - 1) * stepX).toFixed(1)},${baseY}`
    : '';
  return `
    <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
      <line x1="${pad}" y1="${height - pad}" x2="${width - pad}" y2="${height - pad}" stroke="var(--border)" stroke-width="1"/>
      ${areaPoints ? `<polygon points="${areaPoints}" fill="var(--accent-soft)" opacity=".65"></polygon>` : ''}
      <polyline points="${points('eventAvg')}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points="${points('workAvg')}" fill="none" stroke="var(--accent-2)" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="4 4"/>
    </svg>
  `;
}

export function mount(root, ctx) {
  const state = {
    data: null,
    loading: false,
    loadHistory: [],
    groupMap: new Map(),
    addressMode: 'play',
    addressApp: 'live',
    addressStream: 'test',
    addressTimer: null
  };

  root.innerHTML = `
    <div class="page-enter">
      ${pageHead({
        title: '运行概览',
        description: '实时掌握在线流、观看连接与服务器负载，一个页面完成日常巡检。',
        actionsHtml: `<button type="button" class="btn btn-primary" data-action="add-proxy">${icon('plus')}<span>添加拉流</span></button>`
      })}
      <div id="dashBody">${loadingBlock('正在读取服务器状态…')}</div>
    </div>
  `;
  const body = root.querySelector('#dashBody');

  root.addEventListener('click', async (event) => {
    const copyBtn = event.target.closest('[data-copy-url]');
    if (copyBtn) {
      const ok = await ctx.copy(copyBtn.dataset.copyUrl);
      ctx.toast(ok ? '地址已复制' : '复制失败，请手动选择地址', ok ? 'success' : 'error');
      return;
    }
    const modeBtn = event.target.closest('[data-address-mode]');
    if (modeBtn) {
      state.addressMode = modeBtn.dataset.addressMode;
      body.querySelectorAll('[data-address-mode]').forEach((b) => b.classList.toggle('active', b === modeBtn));
      updateAddressList();
      return;
    }
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'add-proxy') {
      openProxyDialog(ctx);
    } else if (action === 'dash-retry') {
      load(true);
    } else if (action === 'goto-streams') {
      ctx.navigate('#/streams');
    } else if (action === 'goto-proxies') {
      ctx.navigate('#/proxies');
    } else if (action === 'dash-play') {
      const group = state.groupMap.get(actionEl.dataset.streamKey || '');
      if (group) ctx.openPlayer(group);
    } else if (action === 'gen-address') {
      updateAddressList();
    }
  });

  root.addEventListener('input', (event) => {
    if (event.target.id === 'dashAddrApp') state.addressApp = event.target.value;
    else if (event.target.id === 'dashAddrStream') state.addressStream = event.target.value;
    else return;
    clearTimeout(state.addressTimer);
    state.addressTimer = setTimeout(updateAddressList, 220);
  });

  async function load(initial = false) {
    if (state.loading) return;
    state.loading = true;
    if (initial && !state.data) body.innerHTML = loadingBlock('正在读取服务器状态…');
    const errors = [];
    const grab = async (promise, fallback) => {
      try { return await promise; } catch (err) { errors.push(err); return fallback; }
    };
    const [mediaResult, proxyResult, threadResult, workThreadResult, statResult, sessionResult, configResult, versionResult] = await Promise.all([
      grab(ctx.api.get('getMediaList'), null),
      grab(ctx.api.get('listStreamProxy'), null),
      grab(ctx.api.get('getThreadsLoad'), null),
      grab(ctx.api.get('getWorkThreadsLoad'), null),
      grab(ctx.api.get('getStatistic'), null),
      grab(ctx.api.get('getAllSession'), null),
      grab(ctx.ensureConfig(true), null),
      grab(ctx.api.get('version'), null)
    ]);
    state.loading = false;

    const fatal = errors.some((e) => e && (e.isAuth || e.code === 'network' || e.code === 'timeout'));
    if (!state.data && (fatal || errors.length >= 4)) {
      const message = fatal ? (errors.find((e) => e && (e.isAuth || e.code === 'network' || e.code === 'timeout')) || errors[0]).message : '无法读取服务器状态，请确认 MediaServer 正在运行。';
      body.innerHTML = errorBlock(message, 'dash-retry');
      return;
    }

    const prev = state.data || {};
    const media = mediaResult ? (mediaResult.data || []) : (prev.media || []);
    const proxies = proxyResult ? (proxyResult.data || []) : (prev.proxies || []);
    const threads = threadResult ? (threadResult.data || []) : (prev.threads || []);
    const workThreads = workThreadResult ? (workThreadResult.data || []) : (prev.workThreads || []);
    const stats = statResult ? (statResult.data || {}) : (prev.stats || {});
    const sessions = sessionResult ? (sessionResult.data || []) : (prev.sessions || []);
    const config = configResult || ctx.getConfigSnapshot() || prev.config || {};
    const version = versionResult && versionResult.data ? versionResult.data : (ctx.state.version || prev.version || null);
    if (versionResult && versionResult.data) {
      ctx.state.version = versionResult.data;
      if (typeof ctx.refreshVersionLabel === 'function') ctx.refreshVersionLabel();
    }

    const groups = groupMedia(media);
    const totalReaders = groups.reduce((sum, g) => sum + (g.readers || 0), 0);
    const totalSpeed = groups.reduce((sum, g) => sum + (g.bytesSpeed || 0), 0);
    const totalSchemas = groups.reduce((sum, g) => sum + g.schemas.length, 0);
    const eventAvg = average(threads.map((t) => t.load));
    const workAvg = average(workThreads.map((t) => t.load));
    const eventMax = Math.max(0, ...threads.map((t) => toNumber(t.load)), 0);
    const workMax = Math.max(0, ...workThreads.map((t) => toNumber(t.load)), 0);
    const eventDelay = Math.max(0, ...threads.map((t) => toNumber(t.delay)), 0);
    state.loadHistory.push({ eventAvg, workAvg, eventMax, workMax, time: Date.now() });
    if (state.loadHistory.length > 24) state.loadHistory.shift();

    state.data = { media, proxies, threads, workThreads, stats, sessions, config, version, groups };
    state.groupMap = new Map(groups.map((g) => [g.key, g]));
    ctx.updateNavBadges({ streams: groups.length, sessions: sessions.length });

    if (!body.querySelector('#dashHero')) renderShell();
    updateDynamic({ groups, totalReaders, totalSpeed, totalSchemas, proxies, threads, workThreads, stats, sessions, config, version, eventAvg, workAvg, eventMax, workMax, eventDelay });
  }

  function renderShell() {
    body.innerHTML = `
      <section class="hero card" id="dashHero">
        <div class="hero-copy">
          <div class="hero-eyebrow"><span class="status-dot is-online"></span> MediaServer 运行正常</div>
          <h2 id="dashHeroTitle">流媒体服务正在稳定运行</h2>
          <p id="dashHeroText">正在汇总实时状态…</p>
          <div class="hero-meta" id="dashHeroMeta"></div>
        </div>
        <div class="hero-art" aria-hidden="true">
          <span class="hero-art-wave"><i></i><i></i><i></i><i></i></span>
          <span class="hero-art-ring">${icon('broadcast')}</span>
        </div>
      </section>

      <div class="stat-grid" id="dashStats"></div>

      <div class="dash-grid">
        <div class="dash-main">
          <section class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">${icon('broadcast')} 直播流</h3>
                <p class="card-desc">当前正在服务中的媒体源，点击即可预览。</p>
              </div>
              <a class="card-link" href="#/streams">查看全部 ${icon('chevron-right')}</a>
            </div>
            <div class="card-body" id="dashStreams"></div>
          </section>

          <section class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">${icon('activity')} 线程负载</h3>
                <p class="card-desc">事件线程与后台线程近 2 分钟的平均负载采样。</p>
              </div>
            </div>
            <div class="card-body" id="dashLoad"></div>
          </section>
        </div>

        <div class="dash-side">
          <section class="card" id="dashAddressCard">
            <div class="card-head">
              <div>
                <h3 class="card-title">${icon('link')} 接入地址</h3>
                <p class="card-desc">输入应用名与流 ID，快速生成推流或播放地址。</p>
              </div>
            </div>
            <div class="card-body">
              <div class="address-generator">
                <div class="field-inline">
                  <label for="dashAddrApp">应用名 app</label>
                  <input class="input" id="dashAddrApp" type="text" value="${esc(state.addressApp)}" spellcheck="false" autocomplete="off" placeholder="live">
                </div>
                <div class="field-inline">
                  <label for="dashAddrStream">流 ID stream</label>
                  <input class="input" id="dashAddrStream" type="text" value="${esc(state.addressStream)}" spellcheck="false" autocomplete="off" placeholder="test">
                </div>
                <button type="button" class="btn btn-outline" data-action="gen-address">${icon('refresh')}<span>生成</span></button>
              </div>
              <div class="address-actions">
                <div class="address-tabs" role="tablist" aria-label="地址类型">
                  <button type="button" class="address-tab${state.addressMode === 'play' ? ' active' : ''}" data-address-mode="play" role="tab">播放地址</button>
                  <button type="button" class="address-tab${state.addressMode === 'push' ? ' active' : ''}" data-address-mode="push" role="tab">推流地址</button>
                </div>
              </div>
              <div class="address-list" id="dashAddressList"></div>
            </div>
          </section>

          <section class="card">
            <div class="card-head">
              <div>
                <h3 class="card-title">${icon('server')} 服务信息</h3>
                <p class="card-desc">当前 MediaServer 实例的版本与监听配置。</p>
              </div>
              <a class="card-link" href="#/system">系统信息 ${icon('chevron-right')}</a>
            </div>
            <div class="card-body" id="dashServer"></div>
          </section>
        </div>
      </div>
    `;
    bindAddressInputs();
    updateAddressList();
  }

  function bindAddressInputs() {
    const appInput = body.querySelector('#dashAddrApp');
    const streamInput = body.querySelector('#dashAddrStream');
    if (!appInput || !streamInput) return;
    appInput.addEventListener('input', () => { state.addressApp = appInput.value; });
    streamInput.addEventListener('input', () => { state.addressStream = streamInput.value; });
  }

  function getAddressConfig() {
    return ctx.getConfigSnapshot() || (state.data && state.data.config) || {};
  }

  function updateAddressList() {
    const list = body.querySelector('#dashAddressList');
    if (!list) return;
    const app = (state.addressApp || 'live').trim() || 'live';
    const stream = (state.addressStream || 'test').trim() || 'test';
    const urls = buildStreamUrls(getAddressConfig(), app, stream);
    const items = state.addressMode === 'push' ? urls.push : urls.play;
    if (!items.length) {
      list.innerHTML = emptyBlock({ iconName: 'link', title: '暂无可用地址', description: '检查 app 和 stream 后重试。' });
      return;
    }
    list.innerHTML = items.map((item) => `
      <div class="address-row">
        <span class="address-label">${esc(item.label)}</span>
        <code title="${esc(item.url)}">${esc(item.url)}</code>
        <button type="button" class="btn-icon" data-copy-url="${esc(item.url)}" aria-label="复制 ${esc(item.label)} 地址">${icon('copy')}</button>
      </div>
    `).join('');
  }

  function updateDynamic(v) {
    const heroText = body.querySelector('#dashHeroText');
    const heroMeta = body.querySelector('#dashHeroMeta');
    const statsEl = body.querySelector('#dashStats');
    const streamsEl = body.querySelector('#dashStreams');
    const loadEl = body.querySelector('#dashLoad');
    const serverEl = body.querySelector('#dashServer');
    if (!heroText) return;

    const activeProxies = v.proxies.filter((p) => Number(p.status) === 0).length;
    const mediaSources = toNumber(v.stats.MediaSource, v.groups.reduce((s, g) => s + g.schemas.length, 0));
    heroText.textContent = `当前共有 ${formatCount(v.groups.length)} 路直播流、${formatCount(v.totalReaders)} 个观看连接和 ${formatCount(v.proxies.length)} 个拉流代理，服务整体运行平稳。`;
    heroMeta.innerHTML = `
      <span>服务器 ID <code>${esc(v.config['general.mediaServerId'] || '—')}</code></span>
      <span>版本 <code>${esc(v.version && v.version.branchName ? v.version.branchName + ' · ' + (v.version.commitHash || 'unknown') : '—')}</code></span>
      <span>媒体源 <code>${formatCount(mediaSources)}</code></span>
      <span>TCP 连接 <code>${formatCount(v.sessions.filter((s) => s.type === 'tcp').length)}</code></span>
    `;

    statsEl.innerHTML = `
      <div class="stat-card">
        <div class="stat-card-top"><span class="stat-label">在线直播流</span><span class="stat-icon">${icon('broadcast')}</span></div>
        <div class="stat-value">${formatCount(v.groups.length)}<small>路</small></div>
        <div class="stat-sub">${formatCount(v.totalSchemas)} 个协议源正在注册</div>
      </div>
      <div class="stat-card teal">
        <div class="stat-card-top"><span class="stat-label">观看连接</span><span class="stat-icon">${icon('users')}</span></div>
        <div class="stat-value">${formatCount(v.totalReaders)}<small>人</small></div>
        <div class="stat-sub">RTSP · RTMP · HLS · FLV · WebRTC</div>
      </div>
      <div class="stat-card violet">
        <div class="stat-card-top"><span class="stat-label">拉流代理</span><span class="stat-icon">${icon('proxy')}</span></div>
        <div class="stat-value">${formatCount(v.proxies.length)}<small>个</small></div>
        <div class="stat-sub">${formatCount(activeProxies)} 个连接中 · ${formatCount(v.proxies.length - activeProxies)} 个待重连</div>
      </div>
      <div class="stat-card amber">
        <div class="stat-card-top"><span class="stat-label">实时带宽</span><span class="stat-icon">${icon('activity')}</span></div>
        <div class="stat-value" style="font-size:24px">${esc(formatBitrate(v.totalSpeed))}</div>
        <div class="stat-sub">入站媒体流量合计 · ${esc(formatRate(v.totalSpeed))}</div>
      </div>
    `;

    if (!v.groups.length) {
      streamsEl.innerHTML = emptyBlock({
        iconName: 'broadcast',
        title: '还没有直播流',
        description: '从摄像机、RTMP 推流或在线地址接入第一路流，ZLMediaKit 会自动转换出多种播放协议。',
        actionsHtml: `<button type="button" class="btn btn-primary" data-action="add-proxy">${icon('plus')}<span>添加拉流代理</span></button>`
      });
    } else {
      const top = [...v.groups].sort((a, b) => (b.readers - a.readers) || (b.bytesSpeed - a.bytesSpeed)).slice(0, 5);
      streamsEl.innerHTML = `<div class="mini-stream-list">${top.map((g) => {
        const videoLabel = g.video ? `${codecLabel(g.video.codec_id_name)}${g.video.width ? ` · ${g.video.width}×${g.video.height}` : ''}` : '仅音频';
        return `
          <div class="mini-stream">
            <div class="mini-thumb" style="--hue:${hashHue(g.key)}" aria-hidden="true">${icon('play')}</div>
            <div class="mini-stream-info">
              <div class="mini-stream-name">
                <strong title="${esc(g.displayName)}">${esc(g.displayName)}</strong>
                ${g.isRecordingMP4 ? '<span class="record-dot"><i></i> 录制中</span>' : ''}
              </div>
              <div class="mini-stream-meta">
                <span>${esc(videoLabel)}</span>
                <span>${esc(originLabel(g.originTypeStr))}</span>
                <span>${formatCount(g.readers)} 人观看</span>
                <span>${esc(formatDuration(g.aliveSecond))}</span>
              </div>
            </div>
            <div class="mini-stream-action">
              <button type="button" class="btn btn-soft btn-sm" data-action="dash-play" data-stream-key="${esc(g.key)}">${icon('play')}<span>播放</span></button>
            </div>
          </div>
        `;
      }).join('')}</div>`;
    }

    const eventList = [...v.threads].sort((a, b) => toNumber(b.load) - toNumber(a.load));
    const workList = [...v.workThreads].sort((a, b) => toNumber(b.load) - toNumber(a.load));
    const topThreads = [...eventList.slice(0, 4), ...workList.slice(0, 4)];
    loadEl.innerHTML = `
      <div class="load-panel">
        <div class="load-overview">
          <div class="load-meter">
            <div class="load-meter-head"><span>事件线程平均负载</span><strong>${v.eventAvg.toFixed(1)}%</strong></div>
            <div class="load-bar"><i style="width:${Math.min(100, v.eventAvg).toFixed(1)}%"></i></div>
            <div class="load-meter-head" style="margin-top:9px;font-size:10.5px;color:var(--faint)"><span>${v.threads.length} 个线程 · 最大延迟 ${v.eventDelay} ms</span></div>
          </div>
          <div class="load-meter">
            <div class="load-meter-head"><span>后台线程平均负载</span><strong>${v.workAvg.toFixed(1)}%</strong></div>
            <div class="load-bar"><i style="width:${Math.min(100, v.workAvg).toFixed(1)}%;background:linear-gradient(90deg,#34d399,#2dd4bf)"></i></div>
            <div class="load-meter-head" style="margin-top:9px;font-size:10.5px;color:var(--faint)"><span>${v.workThreads.length} 个线程 · 最大负载 ${v.workMax.toFixed(1)}%</span></div>
          </div>
        </div>
        <div class="load-spark" title="事件线程与后台线程平均负载趋势">${sparkline(state.loadHistory) || loadingBlock('采样中…')}</div>
        <div class="load-legend"><span><i></i> 事件线程</span><span><i class="teal"></i> 后台线程</span><span style="margin-left:auto;color:var(--faint)">最近 ${state.loadHistory.length} 次采样</span></div>
        <div class="load-thread-grid">
          ${topThreads.map((t) => `
            <div class="load-thread">
              <span class="load-thread-name" title="${esc(t.name)}">${esc(t.name)}</span>
              <span class="load-thread-bar"><i style="width:${Math.min(100, toNumber(t.load)).toFixed(0)}%"></i></span>
              <span class="load-thread-val">${Math.round(toNumber(t.load))}%</span>
            </div>
          `).join('') || '<span class="muted">暂无线程信息</span>'}
        </div>
      </div>
    `;

    const cfg = v.config || {};
    const version = v.version || {};
    serverEl.innerHTML = `
      <div class="info-list">
        <div class="info-row"><span class="info-label">版本分支</span><span class="info-value">${esc(version.branchName || '—')}</span></div>
        <div class="info-row"><span class="info-label">Git 提交</span><span class="info-value mono">${esc(version.commitHash || '—')}</span></div>
        <div class="info-row"><span class="info-label">构建时间</span><span class="info-value">${esc(formatDateTimeText(version.buildTime))}</span></div>
        <div class="info-row"><span class="info-label">媒体服务器 ID</span><span class="info-value mono">${esc(cfg['general.mediaServerId'] || '—')}</span></div>
        <div class="info-row"><span class="info-label">监听端口</span><span class="info-value">HTTP ${portText(cfg['http.port'])} · HTTPS ${portText(cfg['http.sslport'])}<br>RTSP ${portText(cfg['rtsp.port'])} · RTMP ${portText(cfg['rtmp.port'])}</span></div>
        <div class="info-row"><span class="info-label">WebRTC / SRT</span><span class="info-value">${portText(cfg['rtc.port'])} / ${portText(cfg['srt.port'])}</span></div>
        <div class="info-row"><span class="info-label">当前会话</span><span class="info-value">${formatCount(v.sessions.length)} 个连接</span></div>
      </div>
    `;
    updateAddressList();
  }

  load(true);

  return {
    refresh: () => load(false),
    autoRefresh: true
  };
}
