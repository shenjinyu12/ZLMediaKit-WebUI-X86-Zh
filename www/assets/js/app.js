import { ApiClient } from './api.js';
import { icon, mountIconSprite } from './icons.js';
import { closeAllDialogs, confirmDialog, errorBlock, openDialog, setButtonBusy, toast } from './ui.js';
import { copyText, esc, loadScriptOnce } from './utils.js';
import { createPlayer } from './player.js';
import * as dashboardPage from './pages/dashboard.js';
import * as streamsPage from './pages/streams.js';
import * as proxiesPage from './pages/proxies.js';
import * as recordingsPage from './pages/recordings.js';
import * as sessionsPage from './pages/sessions.js';
import * as configPage from './pages/config.js';
import * as systemPage from './pages/system.js';

const PAGES = {
  dashboard: { title: '运行概览', nav: '概览', icon: 'dashboard', section: '工作台', mount: dashboardPage.mount },
  streams: { title: '直播流', nav: '直播流', icon: 'broadcast', section: '媒体', mount: streamsPage.mount },
  proxies: { title: '拉流代理', nav: '拉流代理', icon: 'proxy', section: '媒体', mount: proxiesPage.mount },
  recordings: { title: '录像回放', nav: '录像回放', icon: 'film', section: '媒体', mount: recordingsPage.mount },
  sessions: { title: '会话连接', nav: '会话连接', icon: 'users', section: '服务', mount: sessionsPage.mount },
  config: { title: '配置中心', nav: '配置中心', icon: 'sliders', section: '服务', mount: configPage.mount },
  system: { title: '系统信息', nav: '系统信息', icon: 'info', section: '系统', mount: systemPage.mount }
};

const NAV_SECTIONS = [
  { label: '工作台', items: ['dashboard'] },
  { label: '媒体', items: ['streams', 'proxies', 'recordings'] },
  { label: '服务', items: ['sessions', 'config'] },
  { label: '系统', items: ['system'] }
];

const SECRET_KEY = 'zlm.secret';
const THEME_KEY = 'zlm.theme';
const AUTO_KEY = 'zlm.auto';
const REFRESH_MS = 5000;

const api = new ApiClient();
const state = {
  secret: '',
  version: null,
  config: null,
  configPromise: null,
  online: null,
  authVisible: true,
  validatingAuth: false,
  autoRefresh: true,
  badges: { streams: null, sessions: null },
  shellReady: false,
  currentRoute: null,
  pageController: null
};

let player = null;
let ticker = null;
let refreshing = false;
let suppressHashEvent = false;
let appVisible = false;

const ctx = {
  api,
  state,
  toast,
  confirm: confirmDialog,
  copy: copyText,
  navigate(hash) {
    if (location.hash === hash) {
      handleRouteChange();
    } else {
      location.hash = hash;
    }
  },
  refreshCurrent(manual = false) {
    return refreshCurrent(manual);
  },
  getConfigSnapshot() {
    return state.config;
  },
  ensureConfig,
  updateNavBadges(patch = {}) {
    updateNavBadges(patch);
  },
  openPlayer(stream, options) {
    if (!player) player = createPlayer(ctx);
    return player.open(stream, options);
  },
  refreshVersionLabel() {
    updateVersionLabel();
  },
  setSecret(secret) {
    setClientSecret(secret, true);
  }
};

function el(id) {
  return document.getElementById(id);
}

function setClientSecret(secret, persist = false) {
  const value = String(secret || '').trim();
  state.secret = value;
  api.setSecret(value);
  if (persist) {
    try {
      if (value) localStorage.setItem(SECRET_KEY, value);
      else localStorage.removeItem(SECRET_KEY);
    } catch (e) {}
  }
}

function updateThemeButton() {
  const btn = el('themeBtn');
  if (!btn) return;
  const theme = document.documentElement.dataset.theme || 'dark';
  btn.innerHTML = icon(theme === 'dark' ? 'sun' : 'moon');
  const label = theme === 'dark' ? '切换到浅色主题' : '切换到深色主题';
  btn.title = label;
  btn.setAttribute('aria-label', label);
}

function setOnline(online) {
  if (state.online === online) {
    // Still refresh DOM in case the shell was rendered later.
  }
  state.online = online;
  const dot = el('sideStatusDot');
  const text = el('sideStatusText');
  if (!dot || !text) return;
  dot.classList.remove('is-online', 'is-offline', 'is-pending');
  if (online === true) {
    dot.classList.add('is-online');
    text.textContent = '服务在线';
  } else if (online === false) {
    dot.classList.add('is-offline');
    text.textContent = '连接中断';
  } else {
    dot.classList.add('is-pending');
    text.textContent = '正在连接';
  }
}

function updateVersionLabel() {
  const versionEl = el('sideVersion');
  if (!versionEl) return;
  const v = state.version;
  if (v && (v.branchName || v.commitHash)) {
    versionEl.textContent = `${v.branchName || 'master'}${v.commitHash ? ' · ' + v.commitHash : ''}`;
  } else {
    versionEl.textContent = '—';
  }
}

function updateNavBadges(patch = {}) {
  if (patch.streams !== undefined) state.badges.streams = patch.streams;
  if (patch.sessions !== undefined) state.badges.sessions = patch.sessions;
  ['streams', 'sessions'].forEach((name) => {
    const element = el(`navBadge-${name}`);
    if (!element) return;
    const count = state.badges[name];
    if (count === null || count === undefined) {
      element.classList.add('is-zero');
      element.textContent = '0';
    } else {
      element.textContent = count > 999 ? '999+' : String(count);
      element.classList.toggle('is-zero', count <= 0);
    }
  });
}

function updateAutoUi() {
  const btn = el('autoBtn');
  const label = el('autoLabel');
  if (!btn || !label) return;
  btn.classList.toggle('is-paused', !state.autoRefresh);
  btn.setAttribute('aria-pressed', state.autoRefresh ? 'true' : 'false');
  btn.title = state.autoRefresh ? '点击暂停自动刷新' : '点击开启自动刷新（5 秒）';
  label.textContent = state.autoRefresh ? '自动刷新 5s' : '自动刷新已暂停';
}

function setActiveNav(route) {
  const host = el('sidebarHost');
  if (!host) return;
  host.querySelectorAll('.nav-item').forEach((item) => {
    const active = route && item.dataset.route === route;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
}

function renderSidebar() {
  const host = el('sidebarHost');
  if (!host) return;
  const sections = NAV_SECTIONS.map((section) => {
    const items = section.items.map((key) => {
      const page = PAGES[key];
      const badge = key === 'streams' ? '<span class="nav-badge is-zero" id="navBadge-streams">0</span>'
        : key === 'sessions' ? '<span class="nav-badge is-zero" id="navBadge-sessions">0</span>' : '';
      return `
        <a class="nav-item" href="#/${key}" data-route="${key}" title="${esc(page.title)}">
          ${icon(page.icon)}
          <span>${esc(page.nav)}</span>
          ${badge}
        </a>
      `;
    }).join('');
    return `<div class="nav-section">${esc(section.label)}</div>${items}`;
  }).join('');

  host.innerHTML = `
    <aside class="sidebar" id="sidebar" aria-label="主导航">
      <div class="sidebar-head">
        <a class="brand" href="#/dashboard" aria-label="ZLMediaKit 控制台">
          <span class="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 40 40" fill="none">
              <rect width="40" height="40" rx="12" fill="url(#brandGradSide)"/>
              <path d="M14 19.2v1.6M18 16.5v7M22 13.5v13M26 17.5v5" stroke="white" stroke-width="2.2" stroke-linecap="round"/>
              <circle cx="20" cy="20" r="14" stroke="white" stroke-opacity=".28" stroke-width="1.2"/>
              <defs><linearGradient id="brandGradSide" x1="0" y1="0" x2="40" y2="40"><stop stop-color="#5b8cff"/><stop offset="1" stop-color="#22d3ee"/></linearGradient></defs>
            </svg>
          </span>
          <span class="brand-copy"><strong>ZLMediaKit</strong><span>WEB CONSOLE</span></span>
        </a>
      </div>
      <nav class="sidebar-nav" aria-label="页面导航">${sections}</nav>
      <div class="sidebar-foot">
        <div class="sidebar-status">
          <div class="sidebar-status-top"><span class="status-dot is-pending" id="sideStatusDot"></span><span id="sideStatusText">正在连接</span></div>
          <span class="sidebar-status-name">MediaServer</span>
          <div class="sidebar-status-meta"><span>版本</span><code id="sideVersion">—</code></div>
        </div>
        <a class="sidebar-bottom-link" href="/swagger/" target="_blank" rel="noopener">${icon('code')}<span>API 文档</span>${icon('external')}</a>
      </div>
    </aside>
  `;

  const sidebar = el('sidebar');
  const backdrop = el('sidebarBackdrop');
  if (sidebar) {
    sidebar.addEventListener('click', (event) => {
      if (event.target.closest('a.nav-item') || event.target.closest('.brand')) closeMobileSidebar();
    });
  }
  if (backdrop) backdrop.addEventListener('click', closeMobileSidebar);
}

function openMobileSidebar() {
  const sidebar = el('sidebar');
  const backdrop = el('sidebarBackdrop');
  if (sidebar) sidebar.classList.add('is-open');
  if (backdrop) backdrop.classList.add('is-open');
  const btn = el('menuBtn');
  if (btn) btn.setAttribute('aria-expanded', 'true');
}

function closeMobileSidebar() {
  const sidebar = el('sidebar');
  const backdrop = el('sidebarBackdrop');
  if (sidebar) sidebar.classList.remove('is-open');
  if (backdrop) backdrop.classList.remove('is-open');
  const btn = el('menuBtn');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

function renderTopbar() {
  const topbar = el('topbar');
  if (!topbar) return;
  topbar.innerHTML = `
    <div class="topbar-left">
      <button type="button" class="btn-icon menu-btn" id="menuBtn" aria-label="打开导航" aria-expanded="false">${icon('menu')}</button>
      <div class="breadcrumb" aria-label="当前位置">
        <span class="breadcrumb-root">控制台</span>
        <span class="breadcrumb-sep">/</span>
        <span class="breadcrumb-current" id="crumbCurrent">概览</span>
      </div>
    </div>
    <div class="topbar-actions">
      <button type="button" class="top-chip" id="autoBtn" aria-pressed="true" title="点击暂停自动刷新"><span class="status-dot is-online" id="autoDot"></span><span id="autoLabel">自动刷新 5s</span></button>
      <button type="button" class="btn-icon" id="refreshBtn" aria-label="刷新当前页面" title="刷新当前页面">${icon('refresh')}</button>
      <button type="button" class="btn-icon" id="themeBtn" aria-label="切换主题" title="切换主题">${icon('sun')}</button>
      <button type="button" class="btn-icon key-btn" id="keyBtn" aria-label="API 密钥" title="API 密钥">${icon('key')}<span>API 密钥</span></button>
    </div>
  `;
  updateThemeButton();
  updateAutoUi();

  el('menuBtn').addEventListener('click', () => {
    const sidebar = el('sidebar');
    if (sidebar && sidebar.classList.contains('is-open')) closeMobileSidebar();
    else openMobileSidebar();
  });
  el('refreshBtn').addEventListener('click', () => refreshCurrent(true));
  el('themeBtn').addEventListener('click', toggleTheme);
  el('keyBtn').addEventListener('click', openKeyDialog);
  el('autoBtn').addEventListener('click', () => {
    state.autoRefresh = !state.autoRefresh;
    try { localStorage.setItem(AUTO_KEY, state.autoRefresh ? '1' : '0'); } catch (e) {}
    updateAutoUi();
    if (state.autoRefresh) refreshCurrent(false);
  });
}

function toggleTheme() {
  const next = (document.documentElement.dataset.theme || 'dark') === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  updateThemeButton();
}

async function ensureConfig(force = false) {
  if (state.config && !force) return state.config;
  if (state.configPromise && !force) return state.configPromise;
  state.configPromise = api.get('getServerConfig')
    .then((res) => {
      const data = res && res.data;
      const config = Array.isArray(data) ? (data[0] || {}) : (data || {});
      state.config = config;
      return config;
    })
    .finally(() => { state.configPromise = null; });
  return state.configPromise;
}

async function loadVersion() {
  try {
    const res = await api.get('version', {}, { timeoutMs: 8000 });
    if (res && res.data) {
      state.version = res.data;
      updateVersionLabel();
    }
  } catch (err) {
    // Older builds may not expose the version endpoint; the sidebar simply stays at "—".
  }
}

function normalizeRouteHash() {
  const raw = String(location.hash || '').replace(/^#\/?/, '').split(/[?&]/)[0];
  if (!PAGES[raw]) {
    history.replaceState(null, '', '#/dashboard');
  }
}

function getRouteFromHash() {
  const raw = String(location.hash || '').replace(/^#\/?/, '').split(/[?&]/)[0];
  return PAGES[raw] ? raw : 'dashboard';
}

function startTicker() {
  stopTicker();
  ticker = setInterval(() => {
    if (!appVisible || !state.autoRefresh || document.hidden) return;
    const controller = state.pageController;
    if (controller && controller.autoRefresh === false) return;
    refreshCurrent(false);
  }, REFRESH_MS);
}

function stopTicker() {
  if (ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

async function refreshCurrent(manual = false) {
  if (state.authVisible || !appVisible) return;
  const controller = state.pageController;
  if (!controller || typeof controller.refresh !== 'function' || refreshing) return;
  refreshing = true;
  const btn = el('refreshBtn');
  if (manual && btn) btn.classList.add('is-spinning');
  try {
    await controller.refresh();
  } catch (err) {
    if (manual) toast(err && err.message ? err.message : '刷新失败', 'error');
  } finally {
    refreshing = false;
    if (btn) btn.classList.remove('is-spinning');
  }
}

async function handleRouteChange() {
  if (suppressHashEvent) {
    suppressHashEvent = false;
    return;
  }
  if (state.authVisible || !appVisible) return;
  const next = getRouteFromHash();
  if (!state.currentRoute) {
    await activate(next);
    return;
  }
  if (next === state.currentRoute) return;
  const controller = state.pageController;
  if (controller && typeof controller.isDirty === 'function' && controller.isDirty()) {
    const leave = await confirmDialog({
      title: '有未保存的更改',
      messageHtml: '配置中心里还有<strong>未保存的更改</strong>。离开后这些更改将会丢失。<br><br>确定要离开当前页面吗？',
      confirmText: '放弃更改并离开',
      cancelText: '继续编辑',
      iconName: 'alert-triangle'
    });
    if (!leave) {
      suppressHashEvent = true;
      const oldHash = '#/' + state.currentRoute;
      if (location.hash !== oldHash) location.hash = oldHash;
      return;
    }
  }
  await activate(next);
}

async function activate(route) {
  if (!PAGES[route]) route = 'dashboard';
  if (player) player.close();
  closeAllDialogs();
  closeMobileSidebar();
  const old = state.pageController;
  if (old && typeof old.unmount === 'function') {
    try { await old.unmount(); } catch (e) {}
  }
  state.pageController = null;
  state.currentRoute = route;
  const page = PAGES[route];
  const crumb = el('crumbCurrent');
  if (crumb) crumb.textContent = page.nav;
  document.title = `${page.title} · ZLMediaKit 控制台`;
  setActiveNav(route);
  const view = el('view');
  if (!view) return;
  view.innerHTML = '';
  window.scrollTo(0, 0);
  try {
    const controller = page.mount(view, ctx);
    state.pageController = controller || {};
  } catch (err) {
    console.error(err);
    view.innerHTML = `<div class="page-enter">${errorBlock(err && err.message ? err.message : '页面加载失败。')}</div>`;
    state.pageController = { refresh: async () => {} };
  }
}

async function tryConnect(secret, options = {}) {
  const candidate = String(secret || '').trim();
  if (!candidate) {
    return { ok: false, message: '请输入 API Secret。' };
  }
  state.validatingAuth = true;
  api.setSecret(candidate);
  try {
    await api.get('getServerConfig', {}, { timeoutMs: 10000 });
    state.secret = candidate;
    if (options.persist !== false) {
      try { localStorage.setItem(SECRET_KEY, candidate); } catch (e) {}
    }
    state.config = null;
    state.configPromise = null;
    return { ok: true };
  } catch (err) {
    if (err && err.isAuth) {
      try {
        if (localStorage.getItem(SECRET_KEY) === candidate) localStorage.removeItem(SECRET_KEY);
      } catch (e) {}
    }
    return { ok: false, message: authErrorMessage(err), raw: err };
  } finally {
    state.validatingAuth = false;
  }
}

function authErrorMessage(err) {
  if (err && (err.isAuth || /login|secret|密钥/i.test(String(err.message || '')))) {
    return 'API 密钥不正确，或服务器已更换密钥。请查看 config.ini 中 [api] 段的 secret。';
  }
  if (err && (err.code === 'network' || err.code === 'timeout')) {
    return '无法连接到 MediaServer。请确认 MediaServer 已启动，并检查当前访问地址与端口。';
  }
  return (err && err.message) || '连接失败，请稍后重试。';
}

function showAuth(options = {}) {
  const { message = '', prefill = null, focus = true } = options;
  state.authVisible = true;
  appVisible = false;
  const authScreen = el('authScreen');
  const app = el('app');
  if (app) app.hidden = true;
  if (authScreen) authScreen.hidden = false;
  document.body.classList.remove('modal-open');
  const input = el('authInput');
  const errorBox = el('authError');
  if (input) {
    input.value = prefill !== null && prefill !== undefined ? prefill : state.secret;
    input.type = 'password';
  }
  const toggle = el('authToggle');
  if (toggle) {
    toggle.innerHTML = icon('eye');
    toggle.setAttribute('aria-label', '显示密钥');
    toggle.setAttribute('aria-pressed', 'false');
  }
  if (errorBox) {
    errorBox.hidden = !message;
    errorBox.textContent = message || '';
  }
  setButtonBusy(el('authSubmit'), false);
  if (focus && input) {
    setTimeout(() => {
      try { input.focus(); input.select(); } catch (e) {}
    }, 80);
  }
}

function hideAuth() {
  state.authVisible = false;
  const authScreen = el('authScreen');
  const app = el('app');
  if (authScreen) authScreen.hidden = true;
  if (app) app.hidden = false;
}

async function onAuthSubmit(event) {
  if (event) event.preventDefault();
  const input = el('authInput');
  const errorBox = el('authError');
  const submit = el('authSubmit');
  const candidate = input ? input.value.trim() : '';
  if (!candidate) {
    if (errorBox) {
      errorBox.hidden = false;
      errorBox.textContent = '请输入 API Secret。';
    }
    if (input) input.focus();
    return;
  }
  if (errorBox) errorBox.hidden = true;
  setButtonBusy(submit, true, '正在连接 MediaServer…');
  const result = await tryConnect(candidate);
  if (!result.ok) {
    if (errorBox) {
      errorBox.hidden = false;
      errorBox.textContent = result.message;
    }
    if (input) input.focus();
    setButtonBusy(submit, false);
    return;
  }
  setButtonBusy(submit, false);
  await startApp();
}

function markAuthLost(err) {
  if (state.authVisible || state.validatingAuth) return;
  stopTicker();
  if (player) player.close();
  closeAllDialogs();
  try { localStorage.removeItem(SECRET_KEY); } catch (e) {}
  setOnline(false);
  showAuth({ message: authErrorMessage(err), prefill: state.secret });
}

async function startApp() {
  try { localStorage.setItem(SECRET_KEY, state.secret); } catch (e) {}
  hideAuth();
  appVisible = true;
  const controller = state.pageController;
  if (controller && typeof controller.unmount === 'function') {
    try { await controller.unmount(); } catch (e) {}
  }
  state.pageController = null;
  state.currentRoute = null;
  state.config = null;
  state.configPromise = null;
  state.version = null;
  state.badges = { streams: null, sessions: null };
  if (!state.shellReady) {
    renderSidebar();
    renderTopbar();
    state.shellReady = true;
  }
  updateNavBadges({ streams: null, sessions: null });
  updateVersionLabel();
  setOnline(null);
  normalizeRouteHash();
  startTicker();
  ensureConfig().catch(() => {});
  loadVersion();
  await activate(getRouteFromHash());
}

async function logout() {
  stopTicker();
  if (player) player.close();
  closeAllDialogs();
  const controller = state.pageController;
  if (controller && typeof controller.unmount === 'function') {
    try { await controller.unmount(); } catch (e) {}
  }
  state.pageController = null;
  state.currentRoute = null;
  state.secret = '';
  setClientSecret('', false);
  state.config = null;
  state.configPromise = null;
  state.version = null;
  state.badges = { streams: null, sessions: null };
  appVisible = false;
  try { localStorage.removeItem(SECRET_KEY); } catch (e) {}
  const view = el('view');
  if (view) view.innerHTML = '';
  history.replaceState(null, '', location.pathname);
  setOnline(null);
  showAuth({ prefill: '', message: '' });
}

function openKeyDialog() {
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="form-field">
      <label for="keyDialogInput">API Secret</label>
      <div class="cfg-password-wrap">
        <input class="input" id="keyDialogInput" type="password" value="${esc(state.secret)}" autocomplete="off" spellcheck="false">
        <button type="button" class="btn-icon cfg-password-eye" id="keyDialogToggle" aria-label="显示密钥">${icon('eye')}</button>
      </div>
      <p class="help">用于当前浏览器连接 MediaServer。更换后会立即生效，但不会修改服务器 config.ini；如需修改服务端密钥，请直接编辑配置文件。</p>
    </div>
    <div class="form-error" id="keyDialogError" hidden></div>
  `;
  const footer = document.createElement('div');
  footer.className = 'inline-actions';
  footer.style.width = '100%';
  footer.innerHTML = `
    <button type="button" class="btn btn-ghost btn-sm" id="keyLogoutBtn" style="margin-right:auto;color:var(--danger)">${icon('logout')}<span>退出登录</span></button>
    <button type="button" class="btn btn-outline" id="keyCancelBtn">取消</button>
    <button type="button" class="btn btn-primary" id="keySaveBtn">${icon('check')}<span>保存并验证</span></button>
  `;
  openDialog({
    title: 'API 密钥',
    subtitle: '管理当前浏览器保存的连接密钥。',
    iconName: 'key',
    size: 'sm',
    body,
    footer,
    onMount(handle) {
      const input = handle.body.querySelector('#keyDialogInput');
      const toggle = handle.body.querySelector('#keyDialogToggle');
      const errorBox = handle.body.querySelector('#keyDialogError');
      const saveBtn = handle.footer.querySelector('#keySaveBtn');
      handle.footer.querySelector('#keyCancelBtn').addEventListener('click', () => handle.close());
      toggle.addEventListener('click', () => {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        toggle.innerHTML = icon(show ? 'eye-off' : 'eye');
        toggle.setAttribute('aria-label', show ? '隐藏密钥' : '显示密钥');
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          saveBtn.click();
        }
      });
      input.addEventListener('input', () => { errorBox.hidden = true; });
      handle.footer.querySelector('#keyLogoutBtn').addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: '退出登录',
          messageHtml: '确定要清除当前浏览器保存的 API 密钥并退出控制台吗？<br><br>这不会停止 MediaServer，也不会修改服务器配置。',
          confirmText: '退出登录',
          danger: true
        });
        if (!ok) return;
        handle.close();
        logout();
      });
      saveBtn.addEventListener('click', async () => {
        const candidate = input.value.trim();
        if (!candidate) {
          errorBox.hidden = false;
          errorBox.textContent = '请输入 API Secret。';
          input.focus();
          return;
        }
        errorBox.hidden = true;
        setButtonBusy(saveBtn, true, '正在验证…');
        const previous = api.secret;
        state.validatingAuth = true;
        api.setSecret(candidate);
        let success = false;
        let message = '';
        try {
          await api.get('getServerConfig', {}, { timeoutMs: 10000 });
          success = true;
        } catch (err) {
          message = authErrorMessage(err);
        } finally {
          state.validatingAuth = false;
          if (!success) api.setSecret(previous);
          setButtonBusy(saveBtn, false);
        }
        if (!success) {
          errorBox.hidden = false;
          errorBox.textContent = message;
          api.setSecret(previous);
          return;
        }
        state.secret = candidate;
        api.setSecret(candidate);
        try { localStorage.setItem(SECRET_KEY, candidate); } catch (e) {}
        setOnline(true);
        handle.close();
        toast('API 密钥已更新', 'success');
      });
    }
  });
}

function bindAuthUi() {
  const form = el('authForm');
  const input = el('authInput');
  const toggle = el('authToggle');
  if (form) form.addEventListener('submit', onAuthSubmit);
  if (toggle) {
    toggle.addEventListener('click', () => {
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      toggle.innerHTML = icon(show ? 'eye-off' : 'eye');
      toggle.setAttribute('aria-label', show ? '隐藏密钥' : '显示密钥');
      toggle.setAttribute('aria-pressed', show ? 'true' : 'false');
    });
  }
  if (input) input.addEventListener('input', () => {
    const errorBox = el('authError');
    if (errorBox) errorBox.hidden = true;
  });
}

function readInitialSecret() {
  let candidate = '';
  try {
    const url = new URL(location.href);
    const fromUrl = url.searchParams.get('secret');
    if (fromUrl) {
      candidate = fromUrl.trim();
      url.searchParams.delete('secret');
      const next = url.pathname + (url.searchParams.toString() ? '?' + url.searchParams.toString() : '') + (url.hash || '');
      history.replaceState(null, '', next || location.pathname);
    }
  } catch (e) {}
  if (!candidate) {
    try { candidate = (localStorage.getItem(SECRET_KEY) || '').trim(); } catch (e) {}
  }
  return candidate;
}

async function boot() {
  mountIconSprite();
  renderSidebar();
  renderTopbar();
  state.shellReady = true;
  bindAuthUi();
  try { state.autoRefresh = localStorage.getItem(AUTO_KEY) !== '0'; } catch (e) { state.autoRefresh = true; }
  updateAutoUi();
  api.onAuthError = (err) => { markAuthLost(err); };
  api.onSuccess = () => { setOnline(true); };
  api.onNetworkError = () => { setOnline(false); };

  window.addEventListener('hashchange', () => { handleRouteChange(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !state.authVisible && appVisible && state.autoRefresh) refreshCurrent(false);
  });
  window.addEventListener('online', () => { if (!state.authVisible) refreshCurrent(false); });

  const candidate = readInitialSecret();
  if (!candidate) {
    setOnline(state.online);
    showAuth({ focus: true });
    return;
  }
  state.secret = candidate;
  api.setSecret(candidate);
  state.validatingAuth = true;
  const result = await tryConnect(candidate, { persist: false });
  state.validatingAuth = false;
  if (!result.ok) {
    setOnline(false);
    showAuth({ message: result.message, prefill: candidate, focus: true });
    return;
  }
  await startApp();
}

boot().catch((err) => {
  console.error(err);
  showAuth({ message: '控制台初始化失败：' + (err && err.message ? err.message : '未知错误') });
});
