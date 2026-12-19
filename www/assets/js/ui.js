import { icon } from './icons.js';
import { esc, $$ } from './utils.js';

const modalStack = [];

function focusableNodes(root) {
  return $$('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', root)
    .filter((el) => el.offsetParent !== null || el === document.activeElement);
}

function trapFocus(event, modal) {
  if (event.key !== 'Tab') return;
  const nodes = focusableNodes(modal);
  if (!nodes.length) {
    event.preventDefault();
    modal.focus();
    return;
  }
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === modal)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

export function toast(message, type = 'info', options = {}) {
  const stack = document.getElementById('toastStack');
  if (!stack) return null;
  const iconName = type === 'success' ? 'check-circle'
    : type === 'error' ? 'alert-circle'
      : type === 'warning' ? 'alert-triangle'
        : 'info';
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `
    <span class="toast-icon">${icon(iconName)}</span>
    <div class="toast-message">${esc(message)}</div>
    <button type="button" class="toast-close" aria-label="关闭提示">${icon('x')}</button>
  `;
  stack.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-open'));
  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    el.classList.remove('is-open');
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 220);
  };
  const timer = setTimeout(remove, options.duration || (type === 'error' ? 6000 : 3600));
  el.querySelector('.toast-close').addEventListener('click', () => {
    clearTimeout(timer);
    remove();
  });
  while (stack.children.length > 4) stack.removeChild(stack.firstElementChild);
  return { close: remove, element: el };
}

export function openDialog(options = {}) {
  const {
    title = '',
    titleHtml = null,
    subtitle = '',
    iconName = '',
    body = null,
    footer = null,
    size = 'md',
    className = '',
    dismissible = true,
    onMount = null,
    onClose = null,
    initialFocus = null
  } = options;
  const root = document.getElementById('modalRoot') || document.body;
  const overlay = document.createElement('div');
  overlay.className = 'modal-backdrop';
  const modal = document.createElement('div');
  modal.className = `modal modal-${size}${className ? ' ' + className : ''}`;
  modal.tabIndex = -1;
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  if (title) modal.setAttribute('aria-label', title);
  modal.innerHTML = `
    <div class="modal-head">
      <div class="modal-heading">
        ${iconName ? `<span class="modal-icon">${icon(iconName)}</span>` : ''}
        <div class="modal-titles">
          <h2 class="modal-title">${titleHtml !== null ? titleHtml : esc(title)}</h2>
          ${subtitle ? `<p class="modal-subtitle">${esc(subtitle)}</p>` : ''}
        </div>
      </div>
      <button type="button" class="btn-icon modal-close" aria-label="关闭对话框">${icon('x')}</button>
    </div>
    <div class="modal-body"></div>
    <div class="modal-foot" hidden></div>
  `;
  const bodyEl = modal.querySelector('.modal-body');
  const footEl = modal.querySelector('.modal-foot');
  const fill = (target, content) => {
    target.innerHTML = '';
    if (content === null || content === undefined) return;
    if (typeof content === 'string') target.innerHTML = content;
    else target.appendChild(content);
  };
  fill(bodyEl, body);
  if (footer !== null && footer !== undefined) {
    footEl.hidden = false;
    fill(footEl, footer);
  }
  overlay.appendChild(modal);
  root.appendChild(overlay);

  const previousFocus = document.activeElement;
  let closed = false;
  const entry = { handle: null, dismissible };

  function close() {
    if (closed) return;
    closed = true;
    overlay.classList.remove('is-open');
    const index = modalStack.indexOf(entry);
    if (index >= 0) modalStack.splice(index, 1);
    document.removeEventListener('keydown', onKeyDown, true);
    if (!modalStack.length) document.body.classList.remove('modal-open');
    setTimeout(() => overlay.remove(), 180);
    try { if (typeof onClose === 'function') onClose(); } catch (e) { console.error(e); }
    if (previousFocus && typeof previousFocus.focus === 'function' && document.contains(previousFocus)) {
      setTimeout(() => {
        try { previousFocus.focus({ preventScroll: true }); } catch (e) {}
      }, 0);
    }
  }

  const handle = {
    overlay,
    modal,
    body: bodyEl,
    footer: footEl,
    close,
    setFooter(content) {
      footEl.hidden = content === null || content === undefined;
      fill(footEl, content);
    },
    get closed() { return closed; }
  };
  entry.handle = handle;
  modalStack.push(entry);

  function onKeyDown(event) {
    const top = modalStack[modalStack.length - 1];
    if (!top || top.handle !== handle) return;
    if (event.key === 'Escape' && dismissible) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    trapFocus(event, modal);
  }
  document.addEventListener('keydown', onKeyDown, true);

  modal.querySelector('.modal-close').addEventListener('click', close);
  overlay.addEventListener('mousedown', (event) => {
    if (event.target === overlay && dismissible) close();
  });
  document.body.classList.add('modal-open');

  requestAnimationFrame(() => overlay.classList.add('is-open'));

  if (typeof onMount === 'function') {
    try { onMount(handle); } catch (e) { console.error(e); }
  }

  let target = null;
  if (initialFocus) target = typeof initialFocus === 'string' ? modal.querySelector(initialFocus) : initialFocus;
  if (!target) {
    const focusables = focusableNodes(modal);
    target = focusables.find((el) => !el.classList.contains('modal-close')) || modal;
  }
  setTimeout(() => {
    if (!closed && target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    }
  }, 30);

  return handle;
}

export function closeTopDialog() {
  const top = modalStack[modalStack.length - 1];
  if (top) top.handle.close();
}

export function closeAllDialogs() {
  while (modalStack.length) {
    const top = modalStack[modalStack.length - 1];
    top.handle.close();
  }
}

export function confirmDialog(options = {}) {
  const {
    title = '请确认',
    messageHtml = '',
    confirmText = '确定',
    cancelText = '取消',
    danger = false,
    iconName = danger ? 'alert-triangle' : 'help-circle'
  } = options;
  return new Promise((resolve) => {
    let settled = false;
    let handleRef = null;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const footer = `
      <button type="button" class="btn btn-outline" data-dialog-cancel>${esc(cancelText)}</button>
      <button type="button" class="btn ${danger ? 'btn-danger-solid' : 'btn-primary'}" data-dialog-confirm>
        ${icon(danger ? 'trash' : 'check')}<span>${esc(confirmText)}</span>
      </button>
    `;
    handleRef = openDialog({
      title,
      size: 'sm',
      iconName,
      className: danger ? 'dialog-danger' : '',
      body: `<div class="confirm-message">${messageHtml}</div>`,
      footer,
      onMount(handle) {
        handleRef = handle;
        handle.footer.querySelector('[data-dialog-cancel]').addEventListener('click', () => handle.close());
        handle.footer.querySelector('[data-dialog-confirm]').addEventListener('click', () => {
          finish(true);
          handle.close();
        });
      },
      onClose() {
        finish(false);
      }
    });
  });
}

export function setButtonBusy(button, busy, busyText = '处理中…') {
  if (!button) return;
  if (busy) {
    if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.classList.add('is-busy');
    button.innerHTML = `<span class="spinner spinner-sm" aria-hidden="true"></span><span>${esc(busyText)}</span>`;
  } else {
    button.disabled = false;
    button.classList.remove('is-busy');
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }
}

export function loadingBlock(text = '加载中…') {
  return `<div class="loading-block"><span class="spinner" aria-hidden="true"></span><span>${esc(text)}</span></div>`;
}

export function errorBlock(message, retryAction = '') {
  return `
    <div class="error-block" role="alert">
      <span class="error-block-icon">${icon('alert-triangle')}</span>
      <div>
        <strong>加载失败</strong>
        <p>${esc(message || '请求未能完成，请稍后重试。')}</p>
        ${retryAction ? `<button type="button" class="btn btn-outline btn-sm" data-action="${esc(retryAction)}">${icon('refresh')}<span>重试</span></button>` : ''}
      </div>
    </div>
  `;
}

export function emptyBlock({ iconName = 'inbox', title = '暂无数据', description = '', actionsHtml = '' } = {}) {
  return `
    <div class="empty-block">
      <span class="empty-icon">${icon(iconName)}</span>
      <h3>${esc(title)}</h3>
      ${description ? `<p>${esc(description)}</p>` : ''}
      ${actionsHtml ? `<div class="empty-actions">${actionsHtml}</div>` : ''}
    </div>
  `;
}

export function pageHead({ title, description = '', actionsHtml = '' }) {
  return `
    <div class="page-head">
      <div class="page-head-copy">
        <h2 class="page-title">${esc(title)}</h2>
        ${description ? `<p class="page-desc">${esc(description)}</p>` : ''}
      </div>
      ${actionsHtml ? `<div class="page-actions">${actionsHtml}</div>` : ''}
    </div>
  `;
}

export function pill(text, tone = 'neutral', options = {}) {
  const dot = options.dot ? '<i class="pill-dot"></i>' : '';
  return `<span class="pill pill-${esc(tone)}${options.className ? ' ' + options.className : ''}">${dot}${esc(text)}</span>`;
}
