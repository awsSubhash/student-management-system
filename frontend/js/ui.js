/* ============================================================
   Shared UI helpers: toasts, confirms, formatters, debounce
   ============================================================ */

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function refreshIcons() {
  if (window.lucide) lucide.createIcons();
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (isNaN(d)) return value;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatTime(t) {
  if (!t) return '—';
  const [h, m] = String(t).split(':');
  const d = new Date();
  d.setHours(+h, +m || 0, 0, 0);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}

function formatCurrency(n) {
  const num = Number(n || 0);
  return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function initials(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).slice(0, 2).map(w => w[0].toUpperCase()).join('');
}

function debounce(fn, delay = 350) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), delay); };
}

function avatarHtml(photo, name, sizeClass = '') {
  const url = photoUrl(photo);
  if (url) {
    return `<img src="${escapeHtml(url)}" alt="${escapeHtml(name)}" class="avatar ${sizeClass}" style="object-fit:cover">`;
  }
  return `<div class="avatar ${sizeClass}">${escapeHtml(initials(name))}</div>`;
}

function statusBadge(status) {
  const map = {
    Active: 'success', Inactive: 'neutral', Graduated: 'info',
    Upcoming: 'info', Ongoing: 'warning', Completed: 'neutral', Cancelled: 'danger'
  };
  return `<span class="badge-soft ${map[status] || 'neutral'}">${escapeHtml(status)}</span>`;
}

/* ---------- Toast ---------- */
function toast(message, type = 'success') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const icons = { success: 'check-circle', error: 'alert-circle', info: 'info', warning: 'alert-triangle' };
  const colors = { success: '#10b981', error: '#ef4444', info: '#0ea5e9', warning: '#f59e0b' };

  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'alert');
  el.innerHTML = `
    <div class="toast-body">
      <i data-lucide="${icons[type] || 'info'}" style="color:${colors[type] || colors.info};width:18px;height:18px;flex-shrink:0"></i>
      <span>${escapeHtml(message)}</span>
    </div>`;
  container.appendChild(el);
  refreshIcons();
  const t = new bootstrap.Toast(el, { delay: 3200 });
  t.show();
  el.addEventListener('hidden.bs.toast', () => el.remove());
}

/* ---------- Confirm dialog ---------- */
function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', variant = 'danger' }) {
  return new Promise((resolve) => {
    const el = document.createElement('div');
    el.className = 'modal fade';
    el.innerHTML = `
      <div class="modal-dialog modal-dialog-centered modal-sm">
        <div class="modal-content">
          <div class="modal-body text-center py-4">
            <div style="width:56px;height:56px;border-radius:16px;margin:0 auto 16px;display:grid;place-items:center;
                        background:${variant === 'danger' ? 'rgba(239,68,68,.12)' : 'rgba(99,102,241,.12)'}">
              <i data-lucide="alert-triangle" style="width:26px;height:26px;color:${variant === 'danger' ? '#ef4444' : '#6366f1'}"></i>
            </div>
            <h6 class="mb-2" style="font-weight:800">${escapeHtml(title)}</h6>
            <p class="mb-0" style="font-size:.85rem;color:var(--text-muted)">${escapeHtml(message)}</p>
          </div>
          <div class="modal-footer justify-content-center border-0 pt-0">
            <button class="btn btn-light" data-bs-dismiss="modal" style="border-radius:11px;font-weight:600">Cancel</button>
            <button class="btn btn-${variant}" id="confirmBtn" style="border-radius:11px;font-weight:600">${escapeHtml(confirmText)}</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(el);
    refreshIcons();
    const modal = new bootstrap.Modal(el);
    modal.show();
    el.querySelector('#confirmBtn').addEventListener('click', () => { modal.hide(); resolve(true); });
    el.addEventListener('hidden.bs.modal', () => { el.remove(); resolve(false); });
  });
}

/* ---------- Pagination renderer ---------- */
function renderPagination(containerId, pagination, onPage) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const { page, pages } = pagination;
  if (pages <= 1) { el.innerHTML = ''; return; }

  const btn = (label, p, disabled = false, active = false) =>
    `<li class="page-item ${disabled ? 'disabled' : ''} ${active ? 'active' : ''}">
       <a class="page-link" href="#" data-page="${p}">${label}</a>
     </li>`;

  let html = btn('Prev', page - 1, page === 1);
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) {
      html += btn(i, i, false, i === page);
    } else if (Math.abs(i - page) === 2) {
      html += `<li class="page-item disabled"><span class="page-link">…</span></li>`;
    }
  }
  html += btn('Next', page + 1, page === pages);

  el.innerHTML = `<ul class="pagination justify-content-end">${html}</ul>`;
  el.querySelectorAll('a[data-page]').forEach(a => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const p = parseInt(a.dataset.page, 10);
      if (p >= 1 && p <= pages && p !== page) onPage(p);
    });
  });
}
