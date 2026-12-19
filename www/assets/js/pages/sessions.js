import { pageHead, errorBlock, emptyBlock, pill } from '../ui.js';
import { icon } from '../icons.js';
import {
  debounce, esc, formatCount, sessionTone, sessionTypeLabel, toNumber
} from '../utils.js';

function signatureOf(sessions) {
  return JSON.stringify(sessions.map((s) => [s.id, s.typeid, s.local_port, s.peer_ip, s.peer_port]));
}

export function mount(root, ctx) {
  const state = {
    sessions: [],
    query: '',
    typeFilter: 'all',
    signature: '',
    loading: false,
    loadedOnce: false
  };

  root.innerHTML = `
    <div class="page-enter">
      ${pageHead({
        title: '会话连接',
        description: '查看当前所有 TCP / UDP 会话，定位播放与推流客户端，并在需要时断开指定连接。'
      })}
      <div class="session-summary" id="sessionChips"></div>
      <div class="table-toolbar">
        <div class="search-box">
          ${icon('search')}
          <input id="sessionSearch" type="search" placeholder="搜索会话标识、类型或 IP…" autocomplete="off" spellcheck="false" aria-label="搜索会话">
        </div>
        <select class="select-sm" id="sessionType" aria-label="按类型筛选">
          <option value="all">全部类型</option>
        </select>
        <div class="streams-summary" id="sessionSummary" style="margin-left:auto">正在读取会话…</div>
      </div>
      <div id="sessionTableWrap" class="table-wrap">
        <div class="loading-block"><span class="spinner"></span><span>正在读取会话…</span></div>
      </div>
      <p class="form-note" style="margin-top:12px"><svg class="icon"><use href="#i-info"></use></svg><span>为避免断开当前控制台，HTTP 会话不提供单独断开按钮；如需断开其他客户端，可按类型或 IP 精确识别后操作。</span></p>
    </div>
  `;

  const chipsEl = root.querySelector('#sessionChips');
  const tableWrap = root.querySelector('#sessionTableWrap');
  const summaryEl = root.querySelector('#sessionSummary');
  const typeSelect = root.querySelector('#sessionType');
  const searchInput = root.querySelector('#sessionSearch');

  searchInput.addEventListener('input', debounce(() => {
    state.query = searchInput.value.trim();
    renderTable();
  }, 160));
  typeSelect.addEventListener('change', () => {
    state.typeFilter = typeSelect.value;
    renderChips();
    renderTable();
  });

  root.addEventListener('click', async (event) => {
    const chip = event.target.closest('[data-type-filter]');
    if (chip) {
      state.typeFilter = chip.dataset.typeFilter;
      typeSelect.value = state.typeFilter;
      renderChips();
      renderTable();
      return;
    }
    const actionEl = event.target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'session-retry') {
      load(true);
    } else if (action === 'kick') {
      const session = state.sessions.find((s) => s.id === actionEl.dataset.id);
      if (!session) return;
      const label = sessionTypeLabel(session.typeid);
      const confirmed = await ctx.confirm({
        title: '断开会话',
        messageHtml: `确定要断开 <strong>${esc(label)}</strong> 会话 <code>${esc(session.id)}</code> 吗？<br><br>对端地址：${esc(session.peer_ip || '—')}:${esc(session.peer_port || '—')}<br>如果该会话正在推流或播放，连接会立即中断。`,
        confirmText: '断开连接',
        danger: true
      });
      if (!confirmed) return;
      actionEl.disabled = true;
      try {
        await ctx.api.get('kick_session', { id: session.id });
        ctx.toast('会话已断开', 'success');
        await load(false);
      } catch (err) {
        ctx.toast(err && err.message ? err.message : '断开会话失败', 'error');
        actionEl.disabled = false;
      }
    }
  });

  function updateTypeOptions() {
    const counts = new Map();
    for (const s of state.sessions) {
      const label = sessionTypeLabel(s.typeid);
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    const options = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
    const current = state.typeFilter;
    typeSelect.innerHTML = `<option value="all">全部类型</option>${options.map(([label, count]) => `<option value="${esc(label)}">${esc(label)}（${count}）</option>`).join('')}`;
    typeSelect.value = Array.from(counts.keys()).includes(current) ? current : 'all';
    if (typeSelect.value !== current) state.typeFilter = 'all';
  }

  function renderChips() {
    const counts = new Map();
    for (const s of state.sessions) {
      const label = sessionTypeLabel(s.typeid);
      counts.set(label, (counts.get(label) || 0) + 1);
    }
    const chips = [
      `<button type="button" class="filter-chip${state.typeFilter === 'all' ? ' active' : ''}" data-type-filter="all">全部 ${formatCount(state.sessions.length)}</button>`
    ];
    for (const [label, count] of Array.from(counts.entries()).sort((a, b) => b[1] - a[1])) {
      chips.push(`<button type="button" class="filter-chip${state.typeFilter === label ? ' active' : ''}" data-type-filter="${esc(label)}">${esc(label)} ${formatCount(count)}</button>`);
    }
    chipsEl.innerHTML = chips.join('');
  }

  function filteredSessions() {
    const q = state.query.toLowerCase();
    return state.sessions.filter((s) => {
      const label = sessionTypeLabel(s.typeid);
      if (state.typeFilter !== 'all' && label !== state.typeFilter) return false;
      if (!q) return true;
      return [s.id, s.identifier, s.type, s.typeid, label, s.local_ip, s.local_port, s.peer_ip, s.peer_port].join(' ').toLowerCase().includes(q);
    });
  }

  function renderTable() {
    const filtered = filteredSessions();
    const total = state.sessions.length;
    summaryEl.innerHTML = total
      ? `共 <strong>${formatCount(total)}</strong> 个会话${filtered.length !== total ? `，显示 <strong>${formatCount(filtered.length)}</strong> 个` : ''}`
      : '暂无会话';
    if (total === 0) {
      tableWrap.innerHTML = emptyBlock({ iconName: 'plug', title: '当前没有会话', description: '当有客户端通过 HTTP API、RTSP、RTMP、WebRTC 或 SRT 连接时，会话会实时出现在这里。' });
      return;
    }
    if (!filtered.length) {
      tableWrap.innerHTML = emptyBlock({ iconName: 'filter', title: '没有匹配的会话', description: '可以调整类型筛选或搜索关键词。' });
      return;
    }
    tableWrap.innerHTML = `
      <table class="data-table">
        <thead>
          <tr>
            <th>会话</th>
            <th>类型</th>
            <th>协议 / 本地监听</th>
            <th>对端地址</th>
            <th style="text-align:right">操作</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map((s) => {
            const label = sessionTypeLabel(s.typeid);
            const isHttp = label === 'HTTP';
            const typeid = String(s.typeid || '').replace(/^class\s+/, '');
            return `
              <tr>
                <td>
                  <div class="cell-main">${esc(s.id || '—')}</div>
                  <div class="cell-sub">${esc(s.identifier || '')}</div>
                </td>
                <td>${pill(label, sessionTone(s.typeid))}</td>
                <td>
                  <div class="cell-main">${esc(s.type ? s.type.toUpperCase() : '—')}</div>
                  <div class="cell-sub">${esc(s.local_ip || '—')}:${esc(s.local_port || '—')}</div>
                </td>
                <td>
                  <div class="cell-main">${esc(s.peer_ip || '—')}</div>
                  <div class="cell-sub">端口 ${esc(s.peer_port || '—')}</div>
                </td>
                <td class="cell-actions">
                  <button type="button" class="btn-icon" data-action="kick" data-id="${esc(s.id)}" title="${isHttp ? 'HTTP 会话可能包含当前控制台，已禁用' : '断开这个会话'}" aria-label="断开会话 ${esc(s.id)}"${isHttp ? ' disabled style="opacity:.35;cursor:not-allowed"' : ''}>${icon('x')}</button>
                  <div class="cell-sub" title="${esc(typeid)}" style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-left:auto">${esc(typeid)}</div>
                </td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
  }

  async function load(initial = false) {
    if (state.loading) return;
    state.loading = true;
    if (initial) tableWrap.innerHTML = '<div class="loading-block"><span class="spinner"></span><span>正在读取会话…</span></div>';
    try {
      const result = await ctx.api.get('getAllSession');
      state.sessions = result && Array.isArray(result.data) ? result.data : [];
      state.loadedOnce = true;
      ctx.updateNavBadges({ sessions: state.sessions.length });
      updateTypeOptions();
      renderChips();
      const sig = signatureOf(state.sessions);
      if (initial || sig !== state.signature) {
        state.signature = sig;
        renderTable();
      } else {
        renderTable();
      }
    } catch (err) {
      if (!state.loadedOnce) {
        tableWrap.innerHTML = errorBlock(err && err.message ? err.message : '无法读取会话列表。', 'session-retry');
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
