import { pageHead, errorBlock, emptyBlock, pill } from '../ui.js';
import { icon } from '../icons.js';
import { codecLabel, esc, formatBytes, formatCount, formatDuration, formatRate, toNumber } from '../utils.js';
import { openProxyDialog } from '../proxy-dialog.js';

function statusMeta(proxy) {
  const status = toNumber(proxy.status, 0);
  const text = String(proxy.status_str || '').toLowerCase();
  if (status === 0 || /playing|success|running/.test(text)) return { label: '播放中', tone: 'green', playing: true };
  if (/connect|retry|wait|pending/.test(text)) return { label: proxy.status_str || '连接中', tone: 'amber', playing: false };
  if (/fail|error|close|stop|timeout/.test(text)) return { label: proxy.status_str || '连接失败', tone: 'red', playing: false };
  return { label: proxy.status_str || '等待中', tone: 'amber', playing: false };
}

function proxyTuple(proxy) {
  const src = proxy.src || {};
  let vhost = src.vhost || '__defaultVhost__';
  let app = src.app || '';
  let stream = src.stream || '';
  if ((!app || !stream) && proxy.key) {
    const parts = String(proxy.key).split('/').filter(Boolean);
    if (parts.length >= 3) {
      vhost = parts[0];
      app = parts[1];
      stream = parts.slice(2).join('/');
    }
  }
  return { vhost, app, stream };
}

function proxyToStream(proxy) {
  const tuple = proxyTuple(proxy);
  const tracks = Array.isArray(proxy.tracks) ? proxy.tracks : [];
  return {
    key: proxy.key,
    vhost: tuple.vhost,
    app: tuple.app,
    stream: tuple.stream,
    displayName: `${tuple.app}/${tuple.stream}`,
    schemas: ['rtsp', 'rtmp', 'ts', 'fmp4'],
    tracks,
    video: tracks.find((t) => Number(t.codec_type) === 0) || null,
    audio: tracks.find((t) => Number(t.codec_type) === 1) || null,
    originTypeStr: 'pull',
    originType: 4,
    originUrl: proxy.url || '',
    readers: toNumber(proxy.totalReaderCount, 0),
    bytesSpeed: toNumber(proxy.bytesSpeed, 0),
    aliveSecond: toNumber(proxy.liveSecs, 0),
    isRecordingMP4: false,
    isRecordingHLS: true,
    isVod: false
  };
}

function tracksSummary(proxy) {
  const tracks = Array.isArray(proxy.tracks) ? proxy.tracks : [];
  if (!tracks.length) return '尚未解析到轨道';
  return tracks.map((t) => {
    if (Number(t.codec_type) === 0) {
      const size = t.width && t.height ? ` ${t.width}×${t.height}` : '';
      return `${codecLabel(t.codec_id_name)}${size}`;
    }
    return codecLabel(t.codec_id_name);
  }).join(' · ');
}

export function mount(root, ctx) {
  const state = {
    proxies: [],
    config: ctx.getConfigSnapshot() || {},
    loading: false,
    loadedOnce: false
  };

  root.innerHTML = `
    <div class="page-enter">
      ${pageHead({
        title: '拉流代理',
        description: '把 RTSP、RTMP、HLS 等外部源持续拉入 ZLMediaKit，并自动转成多种可播放协议。',
        actionsHtml: `<button type="button" class="btn btn-primary" data-action="add-proxy">${icon('plus')}<span>添加拉流</span></button>`
      })}
      <div class="streams-summary" id="proxySummary" style="margin:0 0 14px">正在读取拉流代理…</div>
      <div id="proxyList" class="proxy-list">
        <div class="skeleton" style="height:210px;border-radius:17px"></div>
        <div class="skeleton" style="height:210px;border-radius:17px"></div>
      </div>
    </div>
  `;
  const listEl = root.querySelector('#proxyList');
  const summaryEl = root.querySelector('#proxySummary');

  root.addEventListener('click', async (event) => {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    const key = actionEl.dataset.key || '';
    const proxy = state.proxies.find((p) => p.key === key);
    if (action === 'add-proxy') {
      openProxyDialog(ctx);
    } else if (action === 'proxy-retry') {
      load(true);
    } else if (action === 'play') {
      if (proxy) ctx.openPlayer(proxyToStream(proxy));
    } else if (action === 'copy-url') {
      if (!proxy) return;
      const ok = await ctx.copy(proxy.url || '');
      ctx.toast(ok ? '来源地址已复制' : '复制失败，请手动选择地址', ok ? 'success' : 'error');
    } else if (action === 'delete') {
      if (proxy) deleteProxy(proxy, actionEl);
    } else if (action === 'goto-streams') {
      ctx.navigate('#/streams');
    }
  });

  async function deleteProxy(proxy, button) {
    const tuple = proxyTuple(proxy);
    const confirmed = await ctx.confirm({
      title: '删除拉流代理',
      messageHtml: `确定要停止并删除 <strong>${esc(tuple.app)}/${esc(tuple.stream)}</strong> 的拉流代理吗？<br><br>代理停止后，来源流将不再自动重连；正在观看该流的连接也会随之关闭。`,
      confirmText: '删除代理',
      danger: true
    });
    if (!confirmed) return;
    if (button) button.disabled = true;
    try {
      await ctx.api.get('delStreamProxy', { key: proxy.key });
      ctx.toast('拉流代理已删除', 'success');
      await load(false);
    } catch (err) {
      ctx.toast(err && err.message ? err.message : '删除失败', 'error');
      if (button) button.disabled = false;
    }
  }

  function renderCards() {
    if (!state.proxies.length) {
      listEl.innerHTML = emptyBlock({
        iconName: 'proxy',
        title: '还没有拉流代理',
        description: '将一个摄像机 RTSP 地址、RTMP 地址或 HLS 地址交给 ZLMediaKit，它会持续拉流并转成 RTSP、RTMP、HLS、FLV 与 WebRTC。',
        actionsHtml: `<button type="button" class="btn btn-primary" data-action="add-proxy">${icon('plus')}<span>添加第一个拉流</span></button><button type="button" class="btn btn-outline" data-action="goto-streams">${icon('broadcast')}<span>查看直播流</span></button>`
      });
      return;
    }
    listEl.innerHTML = state.proxies.map((proxy) => {
      const tuple = proxyTuple(proxy);
      const status = statusMeta(proxy);
      const playing = status.playing;
      return `
        <article class="proxy-card" data-key="${esc(proxy.key)}">
          <div class="proxy-head">
            <div class="proxy-main">
              <span class="proxy-icon">${icon('proxy')}</span>
              <div style="min-width:0">
                <h3 class="proxy-title">${esc(tuple.app)}/${esc(tuple.stream)}</h3>
                <div class="proxy-key" title="${esc(proxy.key)}">${esc(proxy.key)}</div>
              </div>
            </div>
            <div class="proxy-status">
              ${pill(status.label, status.tone, { dot: true })}
              ${proxy.rePullCount ? pill(`已重试 ${proxy.rePullCount} 次`, 'neutral') : ''}
            </div>
          </div>
          <div class="proxy-url" title="${esc(proxy.url || '')}">
            ${icon('link')}
            <code>${esc(proxy.url || '—')}</code>
            <button type="button" class="btn-icon" data-action="copy-url" data-key="${esc(proxy.key)}" title="复制来源地址" aria-label="复制来源地址">${icon('copy')}</button>
          </div>
          <div class="proxy-stats">
            <span class="proxy-stat">${icon('clock')}运行 <strong>${esc(formatDuration(proxy.liveSecs))}</strong></span>
            <span class="proxy-stat">${icon('users')}观看 <strong>${formatCount(proxy.totalReaderCount || 0)}</strong></span>
            <span class="proxy-stat">${icon('activity')}接收 <strong>${esc(formatRate(proxy.bytesSpeed || 0))}</strong></span>
            <span class="proxy-stat">${icon('download')}累计 <strong>${esc(formatBytes(proxy.totalBytes || 0))}</strong></span>
          </div>
          <div class="proxy-foot">
            <div class="proxy-tracks">
              ${tracksSummary(proxy).split(' · ').filter(Boolean).map((t) => `<span class="proto">${esc(t)}</span>`).join('')}
            </div>
            <div class="inline-actions">
              <button type="button" class="btn btn-soft btn-sm" data-action="play" data-key="${esc(proxy.key)}"${playing ? '' : ' disabled title="代理尚未播放，暂时无法预览"'}>${icon('play')}<span>预览</span></button>
              <button type="button" class="btn-icon" data-action="delete" data-key="${esc(proxy.key)}" title="删除代理" aria-label="删除代理" style="color:var(--danger)">${icon('trash')}</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  async function load(initial = false) {
    if (state.loading) return;
    state.loading = true;
    if (initial) {
      listEl.innerHTML = '<div class="skeleton" style="height:210px;border-radius:17px"></div><div class="skeleton" style="height:210px;border-radius:17px"></div>';
    }
    try {
      const [proxyResult, config] = await Promise.all([
        ctx.api.get('listStreamProxy'),
        ctx.ensureConfig(true)
      ]);
      state.config = config || ctx.getConfigSnapshot() || {};
      state.proxies = proxyResult && Array.isArray(proxyResult.data) ? proxyResult.data : [];
      state.loadedOnce = true;
      const playing = state.proxies.filter((p) => statusMeta(p).playing).length;
      const readers = state.proxies.reduce((sum, p) => sum + toNumber(p.totalReaderCount), 0);
      summaryEl.innerHTML = `共 <strong>${formatCount(state.proxies.length)}</strong> 个代理 · <strong>${formatCount(playing)}</strong> 个播放中 · 当前观看 <strong>${formatCount(readers)}</strong> 人`;
      renderCards();
    } catch (err) {
      if (!state.loadedOnce) {
        listEl.innerHTML = errorBlock(err && err.message ? err.message : '无法读取拉流代理。', 'proxy-retry');
        summaryEl.textContent = '读取失败';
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
