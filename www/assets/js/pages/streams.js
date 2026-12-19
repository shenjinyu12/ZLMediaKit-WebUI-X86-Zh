import { pageHead, errorBlock, emptyBlock, loadingBlock, openDialog, confirmDialog, pill } from '../ui.js';
import { icon } from '../icons.js';
import {
  codecLabel, debounce, esc, formatBytes, formatCount, formatDuration, formatRate, groupMedia,
  hashHue, originLabel, streamProtocols, toNumber
} from '../utils.js';
import { buildStreamUrls } from '../urls.js';
import { openProxyDialog } from '../proxy-dialog.js';

const SORTS = {
  readers: (a, b) => (b.readers - a.readers) || (b.bytesSpeed - a.bytesSpeed) || a.displayName.localeCompare(b.displayName),
  name: (a, b) => a.displayName.localeCompare(b.displayName, 'zh-CN'),
  bitrate: (a, b) => (b.bytesSpeed - a.bytesSpeed) || (b.readers - a.readers),
  alive: (a, b) => (b.aliveSecond - a.aliveSecond)
};

function streamSignature(groups) {
  return JSON.stringify(groups.map((g) => [
    g.key, g.schemas.join(','), g.bytesSpeed, g.readers, g.aliveSecond,
    g.isRecordingMP4, g.isRecordingHLS, g.originTypeStr, g.originUrl,
    g.video ? [g.video.codec_id_name, g.video.width, g.video.height, g.video.fps] : null,
    g.audio ? [g.audio.codec_id_name, g.audio.sample_rate] : null
  ]));
}

export function mount(root, ctx) {
  const state = {
    groups: [],
    allGroups: [],
    config: ctx.getConfigSnapshot() || {},
    query: '',
    appFilter: 'all',
    sort: 'readers',
    signature: '',
    groupMap: new Map(),
    loading: false
  };

  root.innerHTML = `
    <div class="page-enter">
      ${pageHead({
        title: '直播流',
        description: '查看当前所有在线流、可用协议与观看人数，直接预览或获取推拉流地址。',
        actionsHtml: `<button type="button" class="btn btn-primary" data-action="add-proxy">${icon('plus')}<span>添加拉流</span></button>`
      })}
      <div class="streams-toolbar">
        <div class="search-box">
          ${icon('search')}
          <input id="streamSearch" type="search" placeholder="搜索应用名、流 ID 或来源地址…" autocomplete="off" spellcheck="false" aria-label="搜索直播流">
        </div>
        <select class="select-sm" id="streamApp" aria-label="按应用筛选">
          <option value="all">全部应用</option>
        </select>
        <select class="select-sm" id="streamSort" aria-label="排序方式">
          <option value="readers">按观看人数排序</option>
          <option value="bitrate">按码率排序</option>
          <option value="alive">按运行时间排序</option>
          <option value="name">按名称排序</option>
        </select>
        <div class="streams-summary" id="streamSummary">正在读取流列表…</div>
      </div>
      <div id="streamGrid" class="stream-grid">
        <div class="skeleton skeleton-card"></div>
        <div class="skeleton skeleton-card"></div>
        <div class="skeleton skeleton-card"></div>
      </div>
    </div>
  `;

  const grid = root.querySelector('#streamGrid');
  const summaryEl = root.querySelector('#streamSummary');
  const searchInput = root.querySelector('#streamSearch');
  const appSelect = root.querySelector('#streamApp');
  const sortSelect = root.querySelector('#streamSort');

  searchInput.addEventListener('input', debounce(() => {
    state.query = searchInput.value.trim();
    renderList(false);
  }, 160));
  appSelect.addEventListener('change', () => {
    state.appFilter = appSelect.value;
    renderList(false);
  });
  sortSelect.addEventListener('change', () => {
    state.sort = sortSelect.value;
    renderList(false);
  });

  root.addEventListener('click', async (event) => {
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'add-proxy') {
      openProxyDialog(ctx);
    } else if (action === 'play') {
      const group = state.groupMap.get(actionEl.dataset.key || '');
      if (group) ctx.openPlayer(group);
    } else if (action === 'show-urls') {
      const group = state.groupMap.get(actionEl.dataset.key || '');
      if (group) showUrlDialog(group);
    } else if (action === 'close-stream') {
      const group = state.groupMap.get(actionEl.dataset.key || '');
      if (group) closeStream(group, actionEl);
    } else if (action === 'clear-filters') {
      state.query = '';
      state.appFilter = 'all';
      searchInput.value = '';
      appSelect.value = 'all';
      renderList(true);
    } else if (action === 'streams-retry') {
      load(true);
    } else if (action === 'open-proxies') {
      ctx.navigate('#/proxies');
    }
  });

  root.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const target = event.target.closest('[data-action="play"]');
    if (!target) return;
    event.preventDefault();
    const group = state.groupMap.get(target.dataset.key || '');
    if (group) ctx.openPlayer(group);
  });

  function showUrlDialog(group) {
    const cfg = ctx.getConfigSnapshot() || state.config || {};
    const urls = buildStreamUrls(cfg, group.app, group.stream, group.vhost);
    const section = (title, items) => {
      if (!items || !items.length) return '';
      return `
        <div class="section-label">${esc(title)}</div>
        <div class="url-dialog-list">
          ${items.map((item) => `
            <div class="url-dialog-item">
              <span class="url-dialog-kind">${esc(item.label)}</span>
              <div class="url-dialog-copy">
                <strong>${esc(item.kind || '')}</strong>
                <code title="${esc(item.url)}">${esc(item.url)}</code>
              </div>
              <button type="button" class="btn-icon" data-copy-url="${esc(item.url)}" aria-label="复制 ${esc(item.label)} 地址">${icon('copy')}</button>
            </div>
          `).join('')}
        </div>
      `;
    };
    const body = document.createElement('div');
    body.innerHTML = `
      <div class="inline-actions" style="margin-bottom:14px">
        ${pill(originLabel(group.originTypeStr), 'neutral')}
        ${group.readers ? pill(`${formatCount(group.readers)} 人观看`, 'blue') : ''}
        ${group.isRecordingMP4 ? pill('MP4 录制中', 'red', { dot: true }) : ''}
      </div>
      ${section('播放地址', urls.play)}
      ${section('推流地址', urls.push)}
      <p class="form-note"><svg class="icon"><use href="#i-info"></use></svg><span>这些地址根据当前服务器配置与访问地址生成。局域网访问时，请把 127.0.0.1 替换为服务器 IP。</span></p>
    `;
    const handle = openDialog({
      title: `${group.app}/${group.stream}`,
      subtitle: '播放与推流地址',
      iconName: 'link',
      size: 'lg',
      body,
      footer: `<button type="button" class="btn btn-outline" data-dialog-close>关闭</button>`,
      onMount(h) {
        h.footer.querySelector('[data-dialog-close]').addEventListener('click', () => h.close());
        h.body.addEventListener('click', async (event) => {
          const btn = event.target.closest('[data-copy-url]');
          if (!btn) return;
          const ok = await ctx.copy(btn.dataset.copyUrl);
          ctx.toast(ok ? '地址已复制' : '复制失败，请手动选择地址', ok ? 'success' : 'error');
        });
      }
    });
    return handle;
  }

  async function closeStream(group, button) {
    const confirmed = await confirmDialog({
      title: '关闭直播流',
      messageHtml: `确定要关闭 <strong>${esc(group.app)}/${esc(group.stream)}</strong> 吗？<br><br>该操作会关闭此流在所有协议下的媒体源，并断开正在观看的连接。如果它来自拉流代理，代理可能会重新拉起该流。`,
      confirmText: '关闭流',
      cancelText: '取消',
      danger: true
    });
    if (!confirmed) return;
    if (button) button.disabled = true;
    try {
      const result = await ctx.api.get('close_streams', {
        vhost: group.vhost || '__defaultVhost__',
        app: group.app,
        stream: group.stream,
        force: 1
      });
      const closed = result && result.count_closed !== undefined ? result.count_closed : 0;
      ctx.toast(closed ? `已关闭 ${closed} 个媒体源` : '关闭指令已发出', 'success');
      await load(false);
    } catch (err) {
      ctx.toast(err && err.message ? err.message : '关闭流失败', 'error');
    } finally {
      if (button) button.disabled = false;
    }
  }

  function renderCard(group) {
    const protocols = streamProtocols(group, state.config);
    const videoLabel = group.video
      ? [codecLabel(group.video.codec_id_name), group.video.width && group.video.height ? `${group.video.width}×${group.video.height}` : '', group.video.fps ? `${Math.round(group.video.fps)}fps` : ''].filter(Boolean).join(' · ')
      : '无视频轨';
    const audioLabel = group.audio ? [codecLabel(group.audio.codec_id_name), group.audio.sample_rate ? `${group.audio.sample_rate}Hz` : ''].filter(Boolean).join(' · ') : '无音频轨';
    const origin = originLabel(group.originTypeStr);
    const originTitle = group.originUrl ? `${origin} · ${group.originUrl}` : origin;
    const originIcon = group.originTypeStr === 'pull' ? 'proxy' : group.isVod ? 'film' : 'arrow-up-right';
    return `
      <article class="stream-card" data-key="${esc(group.key)}">
        <div class="stream-thumb" style="--hue:${hashHue(group.key)}" role="button" tabindex="0" data-action="play" data-key="${esc(group.key)}" aria-label="播放 ${esc(group.displayName)}">
          <div class="stream-thumb-top">
            <span class="stream-badge live"><i></i>LIVE</span>
            <span class="stream-badge">${group.isRecordingMP4 ? 'REC · MP4' : esc(origin)}</span>
          </div>
          <span class="stream-play-orb">${icon('play')}</span>
          <div class="stream-thumb-bottom">
            <span>${icon('clock')}${formatDuration(group.aliveSecond)}</span>
            <span>${icon('users')}${formatCount(group.readers)} 人观看</span>
          </div>
        </div>
        <div class="stream-body">
          <div class="stream-title-row">
            <h3 class="stream-title" title="${esc(group.displayName)}"><span class="stream-app">${esc(group.app)} /</span> ${esc(group.stream)}</h3>
            ${group.isRecordingMP4 ? '<span class="record-dot"><i></i> 录制中</span>' : ''}
          </div>
          <div class="stream-origin" title="${esc(originTitle)}">
            ${icon(originIcon)}<span>${esc(origin)}${group.originUrl ? ` · ${esc(group.originUrl)}` : ''}</span>
          </div>
          <div class="proto-row">
            ${protocols.slice(0, 7).map((p) => `<span class="proto${['WebRTC', 'HTTP-FLV', 'HLS', 'HTTP-FMP4'].includes(p) ? ' hot' : ''}">${esc(p)}</span>`).join('')}
            ${protocols.length > 7 ? `<span class="proto">+${protocols.length - 7}</span>` : ''}
          </div>
          <div class="stream-stats">
            <div class="stream-stat" title="${esc(videoLabel)}">${icon('video')}<span>${esc(videoLabel)}</span></div>
            <div class="stream-stat" title="${esc(audioLabel)}">${icon('volume-2')}<span>${esc(audioLabel)}</span></div>
            <div class="stream-stat" title="实时入站速率">${icon('activity')}<span><strong>${esc(formatRate(group.bytesSpeed))}</strong></span></div>
            <div class="stream-stat" title="累计流量">${icon('download')}<span>累计 <strong>${esc(formatBytes(group.totalBytes))}</strong></span></div>
          </div>
          <div class="stream-actions">
            <button type="button" class="btn btn-primary" data-action="play" data-key="${esc(group.key)}">${icon('play')}<span>播放</span></button>
            <span class="spacer"></span>
            <button type="button" class="btn-icon" data-action="show-urls" data-key="${esc(group.key)}" title="查看推流 / 播放地址" aria-label="查看 ${esc(group.displayName)} 的地址">${icon('link')}</button>
            <button type="button" class="btn-icon danger" data-action="close-stream" data-key="${esc(group.key)}" title="关闭直播流" aria-label="关闭 ${esc(group.displayName)}">${icon('x')}</button>
          </div>
        </div>
      </article>
    `;
  }

  function filteredGroups() {
    const q = state.query.toLowerCase();
    let list = state.allGroups.filter((g) => {
      if (state.appFilter !== 'all' && g.app !== state.appFilter) return false;
      if (!q) return true;
      const hay = [
        g.app, g.stream, g.vhost, g.originTypeStr, g.originUrl,
        ...(g.schemas || []), ...streamProtocols(g, state.config)
      ].join(' ').toLowerCase();
      return hay.includes(q);
    });
    const sorter = SORTS[state.sort] || SORTS.readers;
    list = [...list].sort(sorter);
    return list;
  }

  function updateAppOptions() {
    const apps = Array.from(new Set(state.allGroups.map((g) => g.app))).sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const current = state.appFilter;
    appSelect.innerHTML = `<option value="all">全部应用</option>${apps.map((app) => `<option value="${esc(app)}">${esc(app)}</option>`).join('')}`;
    appSelect.value = apps.includes(current) ? current : 'all';
    if (!apps.includes(current)) state.appFilter = 'all';
  }

  function renderList(force = false) {
    state.groups = filteredGroups();
    state.groupMap = new Map(state.groups.map((g) => [g.key, g]));
    const total = state.allGroups.length;
    const filtered = state.groups.length;
    const readers = state.groups.reduce((sum, g) => sum + (g.readers || 0), 0);
    summaryEl.innerHTML = total
      ? `共 <strong>${formatCount(total)}</strong> 路流${filtered !== total ? `，筛选出 <strong>${formatCount(filtered)}</strong> 路` : ''} · 当前观看 <strong>${formatCount(readers)}</strong> 人`
      : '暂无在线流';

    if (total === 0) {
      grid.innerHTML = emptyBlock({
        iconName: 'broadcast',
        title: '还没有直播流',
        description: '添加一个拉流代理，或用 OBS / FFmpeg 推流到本机 RTMP / RTSP 服务。新流上线后会自动出现在这里。',
        actionsHtml: `
          <button type="button" class="btn btn-primary" data-action="add-proxy">${icon('plus')}<span>添加拉流代理</span></button>
          <button type="button" class="btn btn-outline" data-action="open-proxies">${icon('proxy')}<span>管理拉流代理</span></button>
        `
      });
      return;
    }
    if (filtered === 0) {
      grid.innerHTML = emptyBlock({
        iconName: 'filter',
        title: '没有匹配的直播流',
        description: `没有找到与“${state.query}”匹配的流。可以尝试更换关键词或清除筛选条件。`,
        actionsHtml: `<button type="button" class="btn btn-outline" data-action="clear-filters">${icon('undo')}<span>清除筛选</span></button>`
      });
      return;
    }
    grid.innerHTML = state.groups.map(renderCard).join('');
  }

  async function load(initial = false) {
    if (state.loading) return;
    state.loading = true;
    if (initial) {
      grid.innerHTML = '<div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div><div class="skeleton skeleton-card"></div>';
    }
    try {
      const [mediaResult, config] = await Promise.all([
        ctx.api.get('getMediaList'),
        ctx.ensureConfig(true)
      ]);
      state.config = config || ctx.getConfigSnapshot() || {};
      state.allGroups = groupMedia(mediaResult && mediaResult.data ? mediaResult.data : []);
      ctx.updateNavBadges({ streams: state.allGroups.length });
      updateAppOptions();
      const signature = streamSignature(state.allGroups);
      if (initial || signature !== state.signature) {
        state.signature = signature;
        renderList(true);
      } else {
        renderList(false);
      }
    } catch (err) {
      if (!state.allGroups.length) {
        grid.innerHTML = errorBlock(err && err.message ? err.message : '无法读取直播流列表。', 'streams-retry');
        summaryEl.textContent = '读取失败';
      }
    } finally {
      state.loading = false;
    }
  }

  load(true);

  return {
    refresh: () => load(false),
    autoRefresh: true,
    onVersionChange() {}
  };
}
