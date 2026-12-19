import { pageHead, loadingBlock, errorBlock, emptyBlock, setButtonBusy, toast } from '../ui.js';
import { icon } from '../icons.js';
import {
  CONFIG_GROUPS, CONFIG_FIELDS, GROUP_ORDER, fieldLabel, groupLabel, groupMeta
} from '../schema.js';
import { debounce, esc } from '../utils.js';

const READONLY_KEYS = new Set(['api.downloadRoot', 'ffmpeg.bin', 'ffmpeg.snap']);
const DEFAULT_SECRET = '035c73f7-bb6b-4889-a715-d9eb2d1925cc';

// getServerConfig intentionally omits api.secret. Add an always-empty "new secret"
// field so the configuration center can still rotate the API key safely.
function withSecretField(config) {
  const copy = { ...(config || {}) };
  if (!Object.prototype.hasOwnProperty.call(copy, 'api.secret')) copy['api.secret'] = '';
  return copy;
}

function fieldId(key) {
  return 'cfg-' + String(key).replace(/[^A-Za-z0-9_-]/g, '_');
}

function formatValueForDisplay(value) {
  if (value === undefined || value === null) return '';
  return String(value);
}

export function mount(root, ctx) {
  const state = {
    original: null,
    working: null,
    groups: [],
    groupFields: new Map(),
    activeGroup: 'general',
    query: '',
    loading: false,
    saving: false
  };

  root.innerHTML = `
    <div class="page-enter">
      ${pageHead({
        title: '配置中心',
        description: '搜索、修改并保存 config.ini 中的运行参数。保存后立即生效，部分监听端口需要重启 MediaServer。',
        actionsHtml: `<button type="button" class="btn btn-outline" data-action="config-export">${icon('download')}<span>导出 JSON</span></button>`
      })}
      <div id="configBody">${loadingBlock('正在读取服务器配置…')}</div>
    </div>
  `;
  const body = root.querySelector('#configBody');

  let searchInput = null;
  let contentEl = null;
  let navEl = null;
  let saveBar = null;
  let dirtyCountEl = null;
  let searchTimer = null;

  const beforeUnload = (event) => {
    if (countDirty() > 0) {
      event.preventDefault();
      event.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', beforeUnload);

  root.addEventListener('click', async (event) => {
    const groupBtn = event.target.closest('[data-config-group]');
    if (groupBtn) {
      state.activeGroup = groupBtn.dataset.configGroup;
      state.query = '';
      if (searchInput) searchInput.value = '';
      renderNav();
      renderContent();
      return;
    }
    const revealBtn = event.target.closest('[data-action="toggle-secret"]');
    if (revealBtn) {
      const wrap = revealBtn.closest('.cfg-password-wrap');
      const input = wrap ? wrap.querySelector('input') : null;
      if (input) {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        revealBtn.innerHTML = icon(show ? 'eye-off' : 'eye');
        revealBtn.setAttribute('aria-label', show ? '隐藏配置值' : '显示配置值');
      }
      return;
    }
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'save-config') {
      await saveConfig();
    } else if (action === 'reset-config') {
      resetChanges();
    } else if (action === 'config-export') {
      exportConfig();
    } else if (action === 'config-retry') {
      await load(true);
    } else if (action === 'config-search-clear') {
      state.query = '';
      if (searchInput) searchInput.value = '';
      renderContent();
    }
  });

  const onFieldEdit = (event) => {
    const input = event.target.closest('[data-config-key]');
    if (!input) return;
    const key = input.dataset.configKey;
    const type = input.dataset.configType || 'text';
    const value = type === 'switch' ? (input.checked ? '1' : '0') : input.value;
    if (state.working[key] === value) {
      updateFieldDirty(key, input);
      return;
    }
    state.working[key] = value;
    updateFieldDirty(key, input);
    updateDirtyUI();
  };
  root.addEventListener('input', onFieldEdit);
  root.addEventListener('change', (event) => {
    if (event.target.closest('[data-config-key]')) onFieldEdit(event);
  });

  function countDirty() {
    if (!state.working || !state.original) return 0;
    let count = 0;
    Object.keys(state.original).forEach((key) => {
      if (state.working[key] !== state.original[key]) count += 1;
    });
    return count;
  }

  function groupDirtyCount(group) {
    if (!state.groupFields.has(group)) return 0;
    let count = 0;
    for (const key of state.groupFields.get(group) || []) {
      if (state.working[key] !== state.original[key]) count += 1;
    }
    return count;
  }

  function fieldMeta(key) {
    return CONFIG_FIELDS[key] || { label: fieldLabel(key), type: 'text', help: '' };
  }

  function renderField(key) {
    const meta = fieldMeta(key);
    const value = formatValueForDisplay(state.working[key]);
    const dirty = state.working[key] !== state.original[key];
    const id = fieldId(key);
    const type = READONLY_KEYS.has(key) ? 'readonly' : (meta.type || 'text');
    const wide = meta.wide ? ' wide' : '';
    let control = '';
    if (type === 'switch') {
      const checked = value === '1';
      control = `
        <label class="switch" for="${id}">
          <input type="checkbox" id="${id}" data-config-key="${esc(key)}" data-config-type="switch"${checked ? ' checked' : ''}>
          <span class="switch-track"></span>
          <span class="switch-text">${checked ? '已启用' : '已关闭'}</span>
        </label>
      `;
    } else if (type === 'select') {
      const options = Array.isArray(meta.options) ? meta.options : [];
      const hasCurrent = options.some((opt) => String(opt.value) === value);
      control = `
        <select class="input" id="${id}" data-config-key="${esc(key)}" data-config-type="select">
          ${!hasCurrent ? `<option value="${esc(value)}">${esc(value || '（空）')}</option>` : ''}
          ${options.map((opt) => `<option value="${esc(opt.value)}"${String(opt.value) === value ? ' selected' : ''}>${esc(opt.label)}</option>`).join('')}
        </select>
      `;
    } else if (type === 'textarea') {
      control = `<textarea class="input" id="${id}" rows="3" data-config-key="${esc(key)}" data-config-type="text" spellcheck="false">${esc(value)}</textarea>`;
    } else if (type === 'readonly') {
      control = `<input class="input" id="${id}" type="text" value="${esc(value)}" disabled readonly>`;
    } else if (type === 'number') {
      control = `<input class="input" id="${id}" type="number" step="any" value="${esc(value)}" data-config-key="${esc(key)}" data-config-type="text" autocomplete="off">`;
    } else if (type === 'password') {
      control = `
        <div class="cfg-password-wrap">
          <input class="input" id="${id}" type="password" value="${esc(value)}" data-config-key="${esc(key)}" data-config-type="text" autocomplete="new-password" spellcheck="false">
          <button type="button" class="btn-icon cfg-password-eye" data-action="toggle-secret" aria-label="显示配置值">${icon('eye')}</button>
        </div>
      `;
    } else {
      control = `<input class="input" id="${id}" type="text" value="${esc(value)}" data-config-key="${esc(key)}" data-config-type="text" autocomplete="off" spellcheck="false">`;
    }
    const helpClass = type === 'readonly' ? ' is-lock' : '';
    const help = type === 'readonly'
      ? `${meta.help || '该配置项不能通过 API 修改。'}${meta.help ? '' : ' 请直接编辑 config.ini。'}`
      : (meta.help || '');
    return `
      <div class="cfg-field${wide}${dirty ? ' dirty' : ''}" data-field="${esc(key)}">
        <div class="cfg-field-head">
          <label class="cfg-field-label" for="${id}">${esc(meta.label)}</label>
          <code class="cfg-field-key">${esc(key)}</code>
          <span class="cfg-field-dirty"${dirty ? '' : ' hidden'}>已修改</span>
        </div>
        <div class="cfg-field-control">${control}</div>
        ${help ? `<p class="cfg-field-help${helpClass}">${esc(help)}</p>` : ''}
      </div>
    `;
  }

  function renderGroupCard(group, keys, filtered = false) {
    const meta = groupMeta(group);
    return `
      <section class="card config-group" data-config-group-card="${esc(group)}">
        <div class="config-group-head">
          <span class="config-group-icon">${icon(meta.icon || 'sliders')}</span>
          <div>
            <h3 class="config-group-title">${esc(groupLabel(group))}</h3>
            ${meta.description ? `<p class="config-group-desc">${esc(meta.description)}</p>` : ''}
          </div>
          <span class="config-group-count">${filtered ? `${keys.length} 项匹配` : `${keys.length} 项`}</span>
        </div>
        <div class="config-fields">${keys.map(renderField).join('')}</div>
      </section>
    `;
  }

  function renderNav() {
    if (!navEl) return;
    navEl.innerHTML = state.groups.map((group) => {
      const meta = groupMeta(group);
      const keys = state.groupFields.get(group) || [];
      const dirty = groupDirtyCount(group) > 0;
      const active = !state.query && state.activeGroup === group;
      return `
        <button type="button" class="config-nav-item${active ? ' active' : ''}" data-config-group="${esc(group)}">
          ${icon(meta.icon || 'sliders')}
          <span class="config-nav-label">${esc(groupLabel(group))}</span>
          ${dirty ? '<span class="config-nav-dirty" title="有未保存更改"></span>' : ''}
          <span class="config-nav-count">${keys.length}</span>
        </button>
      `;
    }).join('');
  }

  function filterGroups(query) {
    const q = query.toLowerCase();
    const result = [];
    for (const group of state.groups) {
      const keys = (state.groupFields.get(group) || []).filter((key) => {
        const meta = fieldMeta(key);
        const hay = [
          key, meta.label, meta.help || '', state.working[key], state.original[key], groupLabel(group)
        ].join(' ').toLowerCase();
        return hay.includes(q);
      });
      if (keys.length) result.push({ group, keys });
    }
    return result;
  }

  function renderContent() {
    if (!contentEl) return;
    const note = `
      <div class="cfg-note">
        ${icon('info')}
        <div><strong>保存会写入 config.ini 并即时生效。</strong> 端口、监听地址等底层参数可能需要重启 MediaServer；标记为“受保护”的字段只能手动编辑配置文件。出于安全考虑，服务器不会通过配置接口返回当前 <code>api.secret</code>；如需更换密钥，可以在“API 接口”分组中填写新值，或直接编辑配置文件。</div>
      </div>
    `;
    if (state.query) {
      const matched = filterGroups(state.query);
      const count = matched.reduce((sum, item) => sum + item.keys.length, 0);
      if (!count) {
        contentEl.innerHTML = `${note}${emptyBlock({
          iconName: 'search',
          title: '没有匹配的配置项',
          description: `没有找到与“${state.query}”相关的配置。可以尝试配置名称、键名或当前值。`,
          actionsHtml: `<button type="button" class="btn btn-outline" data-action="config-search-clear">${icon('undo')}<span>清除搜索</span></button>`
        })}`;
        return;
      }
      contentEl.innerHTML = `
        ${note}
        <div class="inline-actions" style="margin-bottom:2px"><span class="muted" style="font-size:12px">搜索“${esc(state.query)}”命中 <strong style="color:var(--text)">${count}</strong> 项配置</span><button type="button" class="btn btn-ghost btn-xs" data-action="config-search-clear">${icon('undo')}<span>清除搜索</span></button></div>
        ${matched.map((item) => renderGroupCard(item.group, item.keys, true)).join('')}
      `;
      return;
    }
    const keys = state.groupFields.get(state.activeGroup) || [];
    if (!keys.length) {
      contentEl.innerHTML = `${note}${emptyBlock({ iconName: 'sliders', title: '这个分组没有配置项', description: '请选择其他分组。' })}`;
      return;
    }
    contentEl.innerHTML = `${note}${renderGroupCard(state.activeGroup, keys, false)}`;
  }

  function updateFieldDirty(key, input) {
    const field = input.closest('.cfg-field');
    if (!field) return;
    const dirty = state.working[key] !== state.original[key];
    field.classList.toggle('dirty', dirty);
    const badge = field.querySelector('.cfg-field-dirty');
    if (badge) badge.hidden = !dirty;
    if (input.dataset.configType === 'switch') {
      const text = field.querySelector('.switch-text');
      if (text) text.textContent = input.checked ? '已启用' : '已关闭';
    }
  }

  function updateDirtyUI() {
    const count = countDirty();
    if (saveBar) saveBar.hidden = count === 0;
    if (dirtyCountEl) dirtyCountEl.textContent = String(count);
    if (navEl) {
      navEl.querySelectorAll('.config-nav-item').forEach((item) => {
        const group = item.dataset.configGroup;
        const dirty = groupDirtyCount(group) > 0;
        const marker = item.querySelector('.config-nav-dirty');
        if (marker) marker.hidden = !dirty;
      });
    }
  }

  function resetChanges() {
    if (!state.original) return;
    state.working = { ...state.original };
    renderNav();
    renderContent();
    updateDirtyUI();
    toast('已放弃未保存的更改', 'info');
  }

  function refreshVisibleSwitches() {
    if (!contentEl) return;
    contentEl.querySelectorAll('[data-config-type="switch"]').forEach((input) => {
      const field = input.closest('.cfg-field');
      if (field) input.checked = state.working[input.dataset.configKey] === '1';
    });
  }

  function exportConfig() {
    if (!state.working) return;
    try {
      const blob = new Blob([JSON.stringify(state.working, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `zlmediakit-config-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('配置已导出为 JSON 文件', 'success');
    } catch (err) {
      toast('导出失败：' + (err && err.message ? err.message : '未知错误'), 'error');
    }
  }

  async function saveConfig() {
    if (state.saving || !state.working) return;
    if (Object.prototype.hasOwnProperty.call(state.working, 'api.secret')) {
      const trimmed = String(state.working['api.secret'] || '').trim();
      state.working['api.secret'] = trimmed;
      if (trimmed && trimmed.length < 8) {
        toast('新的 API 密钥至少需要 8 个字符。', 'warning');
        return;
      }
      if (trimmed === DEFAULT_SECRET) {
        toast('不能使用内置默认密钥，请换一个随机字符串。', 'warning');
        return;
      }
    }
    const changed = Object.keys(state.original).filter((key) => state.working[key] !== state.original[key]);
    if (!changed.length) {
      updateDirtyUI();
      return;
    }
    const payload = {};
    changed.forEach((key) => { payload[key] = state.working[key]; });
    const saveBtn = saveBar ? saveBar.querySelector('[data-action="save-config"]') : null;
    state.saving = true;
    setButtonBusy(saveBtn, true, '正在保存…');
    try {
      const result = await ctx.api.post('setServerConfig', payload, {}, { timeoutMs: 30000 });
      const count = result && result.changed !== undefined ? result.changed : changed.length;
      if (Object.prototype.hasOwnProperty.call(payload, 'api.secret')) {
        const nextSecret = String(payload['api.secret'] || '').trim();
        if (nextSecret && typeof ctx.setSecret === 'function') {
          ctx.setSecret(nextSecret);
          if (typeof ctx.setConfigSecret === 'function') ctx.setConfigSecret(nextSecret);
        }
      }
      const fresh = await ctx.ensureConfig(true);
      const augmented = withSecretField(fresh);
      state.original = { ...augmented };
      state.working = { ...augmented };
      state.groups = buildGroups(state.original);
      state.groupFields = buildGroupFields(state.original, state.groups);
      renderNav();
      renderContent();
      updateDirtyUI();
      setButtonBusy(saveBtn, false);
      toast(`已保存 ${count} 项配置。部分监听端口需要重启 MediaServer 后生效。`, 'success', { duration: 4800 });
    } catch (err) {
      setButtonBusy(saveBtn, false);
      toast(err && err.message ? err.message : '保存配置失败', 'error');
    } finally {
      state.saving = false;
    }
  }

  function buildGroups(config) {
    const present = new Set();
    Object.keys(config || {}).forEach((key) => present.add(key.split('.')[0]));
    const known = GROUP_ORDER.filter((g) => present.has(g));
    const unknown = Array.from(present).filter((g) => !GROUP_ORDER.includes(g) && g !== 'onvif');
    unknown.sort();
    return [...known, ...unknown];
  }

  function buildGroupFields(config, groups) {
    const map = new Map(groups.map((g) => [g, []]));
    Object.keys(config || {}).forEach((key) => {
      const group = key.split('.')[0];
      if (!map.has(group)) map.set(group, []);
      map.get(group).push(key);
    });
    for (const [group, keys] of map.entries()) {
      keys.sort((a, b) => {
        const ai = Object.keys(CONFIG_FIELDS).indexOf(a);
        const bi = Object.keys(CONFIG_FIELDS).indexOf(b);
        if (ai === -1 && bi === -1) return a.localeCompare(b);
        if (ai === -1) return 1;
        if (bi === -1) return -1;
        return ai - bi;
      });
      map.set(group, keys);
    }
    return map;
  }

  function renderShell() {
    body.innerHTML = `
      <div class="config-toolbar card">
        <div class="search-box">
          ${icon('search')}
          <input id="configSearch" type="search" placeholder="搜索配置名称、键名或当前值…" autocomplete="off" spellcheck="false" aria-label="搜索配置">
        </div>
        <div class="config-summary" id="configSummary"></div>
      </div>
      <div class="config-layout">
        <aside class="card config-nav" id="configNav" aria-label="配置分组"></aside>
        <div class="config-content" id="configContent"></div>
      </div>
      <div class="save-bar" id="configSaveBar" hidden>
        <div class="save-bar-copy">${icon('alert-triangle')}<span>有 <strong id="configDirtyCount">0</strong> 项未保存更改</span></div>
        <div class="save-bar-actions">
          <button type="button" class="btn btn-outline btn-sm" data-action="reset-config">${icon('undo')}<span>放弃更改</span></button>
          <button type="button" class="btn btn-primary btn-sm" data-action="save-config">${icon('save')}<span>保存并应用</span></button>
        </div>
      </div>
    `;
    searchInput = body.querySelector('#configSearch');
    contentEl = body.querySelector('#configContent');
    navEl = body.querySelector('#configNav');
    saveBar = body.querySelector('#configSaveBar');
    dirtyCountEl = body.querySelector('#configDirtyCount');
    const summaryEl = body.querySelector('#configSummary');
    const totalFields = Object.keys(state.original || {}).length;
    summaryEl.innerHTML = `共 <strong>${state.groups.length}</strong> 组 · <strong>${totalFields}</strong> 项配置`;
    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.query = searchInput.value.trim();
        renderNav();
        renderContent();
      }, 160);
    });
  }

  async function load(initial = false) {
    if (state.loading) return;
    if (!initial && countDirty() > 0) {
      toast('存在未保存的更改，已跳过快照刷新。请先保存或放弃更改。', 'warning');
      return;
    }
    state.loading = true;
    if (initial || !state.original) body.innerHTML = loadingBlock('正在读取服务器配置…');
    try {
      const config = await ctx.ensureConfig(true);
      const augmented = withSecretField(config);
      state.original = { ...augmented };
      state.working = { ...augmented };
      state.groups = buildGroups(state.original);
      state.groupFields = buildGroupFields(state.original, state.groups);
      if (!state.groups.includes(state.activeGroup)) state.activeGroup = state.groups.includes('general') ? 'general' : (state.groups[0] || 'general');
      renderShell();
      renderNav();
      renderContent();
      updateDirtyUI();
    } catch (err) {
      if (!state.original) {
        body.innerHTML = errorBlock(err && err.message ? err.message : '无法读取服务器配置。', 'config-retry');
      } else {
        toast(err && err.message ? err.message : '刷新配置失败', 'error');
      }
    } finally {
      state.loading = false;
    }
  }

  load(true);

  return {
    refresh: () => load(false),
    isDirty: () => countDirty() > 0,
    unmount: () => {
      window.removeEventListener('beforeunload', beforeUnload);
    },
    autoRefresh: false
  };
}
