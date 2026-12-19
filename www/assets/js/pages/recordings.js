import { pageHead, emptyBlock, loadingBlock, pill } from '../ui.js';
import { icon } from '../icons.js';
import {
  debounce, esc, formatDateTimeFromFilename, groupMedia, uid
} from '../utils.js';

export function mount(root, ctx) {
  const state = {
    groups: [],
    groupMap: new Map(),
    app: '',
    stream: '',
    dirs: [],
    files: [],
    activeDate: '',
    baseRoot: '',
    fileRoot: '',
    dirSeq: 0,
    fileSeq: 0,
    loading: false,
    loadedOnce: false,
    vodStreams: new Set()
  };

  root.innerHTML = `
    <div class="page-enter">
      ${pageHead({
        title: '录像回放',
        description: '按应用与流检索服务器上的 MP4 录像，在线预览或清理历史文件。',
        actionsHtml: `<button type="button" class="btn btn-outline" data-action="refresh-recordings">${icon('refresh')}<span>刷新</span></button>`
      })}
      <section class="card" style="margin-bottom:16px">
        <div class="card-body">
          <div class="rec-picker">
            <div class="field-inline" style="max-width:280px">
              <label for="recOnline">从在线流选择</label>
              <select class="input" id="recOnline">
                <option value="">手动输入 app / stream</option>
              </select>
            </div>
            <div class="field-inline">
              <label for="recApp">应用名 app</label>
              <input class="input" id="recApp" type="text" autocomplete="off" spellcheck="false" placeholder="live">
            </div>
            <div class="field-inline">
              <label for="recStream">流 ID stream</label>
              <input class="input" id="recStream" type="text" autocomplete="off" spellcheck="false" placeholder="camera01">
            </div>
            <button type="button" class="btn btn-primary" data-action="load-recordings">${icon('search')}<span>加载录像</span></button>
          </div>
          <div class="rec-quick" id="recQuick"></div>
        </div>
      </section>
      <div class="rec-layout">
        <aside class="card rec-dates" id="recDates" aria-label="录像日期"></aside>
        <section class="card rec-files" id="recFilesCard">
          <div class="rec-file-head">
            <h3 class="rec-file-title" id="recFileTitle">${icon('film')} 录像文件</h3>
            <button type="button" class="btn btn-danger btn-sm" data-action="delete-date" id="recDeleteDate" hidden>${icon('trash')}<span>删除当天</span></button>
          </div>
          <div class="rec-root" id="recRoot"></div>
          <div class="rec-files-list" id="recFiles">
            ${emptyBlock({ iconName: 'film', title: '选择一路流开始查看', description: '从上方在线流中选择，或输入 app 与 stream 后加载录像目录。' })}
          </div>
        </section>
      </div>
      <p class="form-note" style="margin-top:14px"><svg class="icon"><use href="#i-info"></use></svg><span>出于安全考虑，录像文件默认保存在 <code>mp4_root</code> 下，不直接暴露在 HTTP 目录中。点击播放时，控制台会通过 <code>loadMP4File</code> 临时把录像加载为 FLV 流预览，关闭后自动释放。</span></p>
    </div>
  `;

  const onlineSelect = root.querySelector('#recOnline');
  const appInput = root.querySelector('#recApp');
  const streamInput = root.querySelector('#recStream');
  const quickEl = root.querySelector('#recQuick');
  const datesEl = root.querySelector('#recDates');
  const filesEl = root.querySelector('#recFiles');
  const fileTitle = root.querySelector('#recFileTitle');
  const rootEl = root.querySelector('#recRoot');
  const deleteDateBtn = root.querySelector('#recDeleteDate');

  root.addEventListener('click', async (event) => {
    const chip = event.target.closest('[data-rec-stream]');
    if (chip) {
      const group = state.groupMap.get(chip.dataset.recStream);
      if (group) {
        applyScope(group.app, group.stream);
        await loadDirs();
      }
      return;
    }
    const dateBtn = event.target.closest('[data-date]');
    if (dateBtn) {
      await selectDate(dateBtn.dataset.date);
      return;
    }
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'load-recordings' || action === 'refresh-recordings') {
      if (action === 'load-recordings') applyInputs();
      else if (!state.app && !state.stream) applyInputs();
      await loadDirs(action === 'load-recordings');
    } else if (action === 'play-file') {
      await playFile(actionEl.dataset.file, actionEl);
    } else if (action === 'copy-file') {
      const ok = await ctx.copy(actionEl.dataset.path);
      ctx.toast(ok ? '文件路径已复制' : '复制失败', ok ? 'success' : 'error');
    } else if (action === 'delete-file') {
      await deleteFile(actionEl.dataset.file, actionEl);
    } else if (action === 'delete-date') {
      await deleteDate();
    } else if (action === 'reload-dirs') {
      await loadDirs();
    }
  });

  onlineSelect.addEventListener('change', async () => {
    const group = state.groupMap.get(onlineSelect.value);
    if (group) {
      applyScope(group.app, group.stream);
      await loadDirs();
    }
  });

  appInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyInputs();
      loadDirs(true);
    }
  });
  streamInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      applyInputs();
      loadDirs(true);
    }
  });

  function applyInputs() {
    state.app = appInput.value.trim();
    state.stream = streamInput.value.trim();
  }

  function applyScope(app, stream) {
    state.app = app || '';
    state.stream = stream || '';
    appInput.value = state.app;
    streamInput.value = state.stream;
    const key = `${app}/${stream}`;
    const match = Array.from(state.groupMap.entries()).find(([, g]) => g.app === app && g.stream === stream);
    onlineSelect.value = match ? match[0] : '';
  }

  function renderOnlineStreams() {
    const currentValue = onlineSelect.value;
    const options = state.groups.map((g) => `<option value="${esc(g.key)}">${esc(g.displayName)}</option>`).join('');
    onlineSelect.innerHTML = `<option value="">手动输入 app / stream</option>${options}`;
    if (currentValue && state.groupMap.has(currentValue)) onlineSelect.value = currentValue;
    quickEl.innerHTML = state.groups.length
      ? `<span class="rec-quick-label">在线流快捷选择</span>${state.groups.slice(0, 8).map((g) => `<button type="button" class="rec-chip" data-rec-stream="${esc(g.key)}">${esc(g.displayName)}</button>`).join('')}`
      : '<span class="rec-quick-label">当前没有在线流，可手动输入已有录像的 app / stream。</span>';
  }

  function renderDates() {
    if (!state.dirs.length) {
      datesEl.innerHTML = state.app && state.stream
        ? `<div class="cfg-empty">没有找到录像目录</div>`
        : `<div class="cfg-empty">选择流后加载录像</div>`;
      return;
    }
    datesEl.innerHTML = state.dirs.map((date) => `
      <button type="button" class="rec-date${date === state.activeDate ? ' active' : ''}" data-date="${esc(date)}">
        ${icon('calendar')}<span>${esc(date)}</span>${icon('chevron-right')}
      </button>
    `).join('');
  }

  function renderFiles() {
    deleteDateBtn.hidden = !state.activeDate;
    rootEl.textContent = state.fileRoot || state.baseRoot || '';
    if (!state.activeDate) {
      filesEl.innerHTML = emptyBlock({ iconName: 'calendar', title: '还没有选择日期', description: '从左侧日期列表中选择一天，查看当天生成的 MP4 录像。' });
      fileTitle.innerHTML = `${icon('film')} 录像文件`;
      return;
    }
    fileTitle.innerHTML = `${icon('film')} 录像文件 <small>${esc(state.activeDate)}</small>`;
    if (!state.files.length) {
      filesEl.innerHTML = emptyBlock({ iconName: 'film', title: '当天没有录像文件', description: '可能是该流当天没有开启 MP4 录制，或文件已经被清理。' });
      return;
    }
    filesEl.innerHTML = state.files.map((file) => {
      const path = joinPath(state.fileRoot, file);
      const time = formatDateTimeFromFilename(file);
      const parts = [];
      if (time) parts.push(time);
      if (file.endsWith('.mp4')) parts.push('MP4 录像');
      return `
        <div class="rec-file">
          <span class="rec-file-icon">${icon('film')}</span>
          <div class="rec-file-info">
            <div class="rec-file-name" title="${esc(file)}">${esc(file)}</div>
            <div class="rec-file-meta">${parts.map((p) => `<span>${esc(p)}</span>`).join('')}</div>
          </div>
          <div class="rec-file-actions">
            <button type="button" class="btn btn-soft btn-sm" data-action="play-file" data-file="${esc(file)}">${icon('play')}<span>播放</span></button>
            <button type="button" class="btn-icon" data-action="copy-file" data-path="${esc(path)}" title="复制完整路径" aria-label="复制完整路径">${icon('copy')}</button>
            <button type="button" class="btn-icon" data-action="delete-file" data-file="${esc(file)}" title="删除此录像" aria-label="删除 ${esc(file)}" style="color:var(--danger)">${icon('trash')}</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function joinPath(base, name) {
    const left = String(base || '').replace(/\\/g, '/');
    const right = String(name || '').replace(/^\/+/, '');
    return left.endsWith('/') ? left + right : `${left}/${right}`;
  }

  async function loadDirs(showSpinner = false) {
    applyInputs();
    state.dirSeq += 1;
    state.fileSeq += 1;
    const seq = state.dirSeq;
    if (!state.app || !state.stream) {
      ctx.toast('请先选择在线流，或填写 app 和 stream。', 'warning');
      return;
    }
    state.activeDate = '';
    state.dirs = [];
    state.files = [];
    state.baseRoot = '';
    state.fileRoot = '';
    datesEl.innerHTML = loadingBlock('读取录像目录…');
    filesEl.innerHTML = loadingBlock('读取录像目录…');
    deleteDateBtn.hidden = true;
    try {
      const result = await ctx.api.get('getMP4RecordFile', {
        vhost: '__defaultVhost__', app: state.app, stream: state.stream, period: ''
      });
      if (seq !== state.dirSeq) return;
      const data = (result && result.data) || {};
      state.dirs = Array.isArray(data.paths) ? data.paths : [];
      state.baseRoot = data.rootPath || '';
      state.loadedOnce = true;
      if (state.dirs.length) {
        await selectDate(state.dirs[0]);
      } else {
        renderDates();
        renderFiles();
        filesEl.innerHTML = emptyBlock({
          iconName: 'film',
          title: '没有找到录像目录',
          description: '该流还没有写入任何 MP4 录像。可先在“直播流”中播放并开启 MP4 录制，或在配置中心启用 protocol.enable_mp4。',
          actionsHtml: `<button type="button" class="btn btn-outline" data-action="refresh-recordings">${icon('refresh')}<span>重新检查</span></button>`
        });
      }
    } catch (err) {
      if (seq !== state.dirSeq) return;
      datesEl.innerHTML = '';
      filesEl.innerHTML = `<div class="error-block" role="alert"><span class="error-block-icon">${icon('alert-triangle')}</span><div><strong>读取录像失败</strong><p>${esc(err && err.message ? err.message : '无法读取录像目录。')}</p><button type="button" class="btn btn-outline btn-sm" data-action="reload-dirs">${icon('refresh')}<span>重试</span></button></div></div>`;
    }
  }

  async function selectDate(date) {
    state.activeDate = date || '';
    state.files = [];
    renderDates();
    renderFiles();
    if (!state.activeDate) return;
    state.fileSeq += 1;
    const seq = state.fileSeq;
    filesEl.innerHTML = loadingBlock('读取录像文件…');
    try {
      const result = await ctx.api.get('getMP4RecordFile', {
        vhost: '__defaultVhost__', app: state.app, stream: state.stream, period: state.activeDate
      });
      if (seq !== state.fileSeq) return;
      const data = (result && result.data) || {};
      state.files = Array.isArray(data.paths) ? data.paths : [];
      state.fileRoot = data.rootPath || '';
      renderFiles();
    } catch (err) {
      if (seq !== state.fileSeq) return;
      filesEl.innerHTML = `<div class="error-block" role="alert"><span class="error-block-icon">${icon('alert-triangle')}</span><div><strong>读取文件列表失败</strong><p>${esc(err && err.message ? err.message : '无法读取录像文件。')}</p><button type="button" class="btn btn-outline btn-sm" data-action="reload-dirs">${icon('refresh')}<span>重试</span></button></div></div>`;
    }
  }

  async function waitForVodTracks(recordApp, streamId) {
    // loadMP4File registers the media source asynchronously. Poll briefly so
    // the player can run the same codec compatibility checks as live streams.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      try {
        const res = await ctx.api.get('getMediaList', { app: recordApp, stream: streamId }, { timeoutMs: 4000 });
        const list = res && Array.isArray(res.data) ? res.data : [];
        const entry = list.find((item) => Array.isArray(item.tracks) && item.tracks.length) || list[0];
        if (entry) return Array.isArray(entry.tracks) ? entry.tracks : [];
      } catch (e) {}
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return [];
  }

  async function playFile(file, button) {
    if (!file) return;
    const path = joinPath(state.fileRoot, file);
    const cfg = ctx.getConfigSnapshot() || {};
    const recordApp = cfg['record.appName'] || 'record';
    const streamId = `vod_${uid('v')}`;
    if (button) button.disabled = true;
    try {
      const result = await ctx.api.get('loadMP4File', {
        vhost: '__defaultVhost__', app: recordApp, stream: streamId, file_path: path,
        file_repeat: 0, speed: 1
      }, { timeoutMs: 20000 });
      state.vodStreams.add(streamId);
      const duration = result && result.data && result.data.duration_ms ? result.data.duration_ms : 0;
      const tracks = await waitForVodTracks(recordApp, streamId);
      const pseudo = {
        key: `${recordApp}/${streamId}`,
        vhost: '__defaultVhost__',
        app: recordApp,
        stream: streamId,
        displayName: `录像 / ${file}`,
        schemas: ['rtsp', 'rtmp', 'ts', 'fmp4'],
        tracks,
        video: tracks.find((t) => Number(t.codec_type) === 0) || null,
        audio: tracks.find((t) => Number(t.codec_type) === 1) || null,
        originTypeStr: 'mp4_vod',
        originUrl: path,
        readers: 0,
        bytesSpeed: 0,
        aliveSecond: 0,
        isRecordingMP4: false,
        isRecordingHLS: false,
        isVod: true
      };
      ctx.toast(duration ? `已加载录像（${(duration / 1000).toFixed(1)} 秒）` : '已加载录像，正在打开播放器…', 'success');
      ctx.openPlayer(pseudo, {
        preferred: 'flv',
        vod: true,
        title: `录像回放 · ${file}`,
        onClose: async () => {
          state.vodStreams.delete(streamId);
          try {
            await ctx.api.get('close_streams', {
              vhost: '__defaultVhost__', app: recordApp, stream: streamId, force: 1
            });
          } catch (e) {}
        }
      });
    } catch (err) {
      ctx.toast(err && err.message ? err.message : '加载录像失败', 'error');
    } finally {
      if (button) button.disabled = false;
    }
  }

  async function deleteFile(file, button) {
    if (!file) return;
    const confirmed = await ctx.confirm({
      title: '删除录像文件',
      messageHtml: `确定要删除录像 <strong>${esc(file)}</strong> 吗？<br><br>删除后文件将从服务器磁盘移除，无法恢复。`,
      confirmText: '删除文件',
      danger: true
    });
    if (!confirmed) return;
    if (button) button.disabled = true;
    try {
      await ctx.api.get('deleteRecordDirectory', {
        vhost: '__defaultVhost__', app: state.app, stream: state.stream,
        period: state.activeDate, name: file
      });
      ctx.toast('录像文件已删除', 'success');
      await selectDate(state.activeDate);
    } catch (err) {
      ctx.toast(err && err.message ? err.message : '删除失败', 'error');
      if (button) button.disabled = false;
    }
  }

  async function deleteDate() {
    if (!state.activeDate) return;
    const confirmed = await ctx.confirm({
      title: '删除当天全部录像',
      messageHtml: `确定要删除 <strong>${esc(state.app)}/${esc(state.stream)}</strong> 在 <strong>${esc(state.activeDate)}</strong> 的全部 MP4 录像吗？<br><br>这个目录下的所有录像文件都会被移除，无法恢复。`,
      confirmText: '删除当天录像',
      danger: true
    });
    if (!confirmed) return;
    deleteDateBtn.disabled = true;
    try {
      await ctx.api.get('deleteRecordDirectory', {
        vhost: '__defaultVhost__', app: state.app, stream: state.stream, period: state.activeDate
      });
      ctx.toast('当天录像目录已删除', 'success');
      await loadDirs();
    } catch (err) {
      ctx.toast(err && err.message ? err.message : '删除目录失败', 'error');
    } finally {
      deleteDateBtn.disabled = false;
    }
  }

  async function cleanupVods() {
    const streams = Array.from(state.vodStreams);
    state.vodStreams.clear();
    if (!streams.length) return;
    const cfg = ctx.getConfigSnapshot() || {};
    const recordApp = cfg['record.appName'] || 'record';
    await Promise.allSettled(streams.map((streamId) => ctx.api.get('close_streams', {
      vhost: '__defaultVhost__', app: recordApp, stream: streamId, force: 1
    })));
  }

  async function loadOnlineStreams(initial = true) {
    try {
      const [mediaResult, config] = await Promise.all([
        ctx.api.get('getMediaList'),
        ctx.ensureConfig(true)
      ]);
      state.groups = groupMedia(mediaResult && mediaResult.data ? mediaResult.data : []);
      state.groupMap = new Map(state.groups.map((g) => [g.key, g]));
      renderOnlineStreams();
      if (initial && !state.app && !state.stream && state.groups.length) {
        applyScope(state.groups[0].app, state.groups[0].stream);
        await loadDirs();
      }
    } catch (err) {
      if (initial) {
        quickEl.innerHTML = `<span class="rec-quick-label">读取在线流失败，可手动输入 app / stream。${esc(err && err.message ? err.message : '')}</span>`;
      }
    }
  }

  (async () => {
    await loadOnlineStreams(true);
    if (!state.app && !state.stream) {
      datesEl.innerHTML = `<div class="cfg-empty">选择流后加载录像</div>`;
    }
  })();

  return {
    refresh: async () => {
      await loadOnlineStreams(false);
      if (state.app && state.stream) await loadDirs();
    },
    unmount: async () => {
      await cleanupVods();
    },
    autoRefresh: false
  };
}
