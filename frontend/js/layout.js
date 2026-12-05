/* ============================================================
   Injects sidebar + topbar on every page, handles theme & menu
   ============================================================ */
const NAV_ITEMS = [
  { href: 'dashboard.html',  icon: 'layout-dashboard', label: 'Dashboard' },
  { href: 'students.html',   icon: 'users',            label: 'Students' },
  { href: 'courses.html',    icon: 'book-open',        label: 'Courses' },
  { href: 'batches.html',    icon: 'layers',           label: 'Batches' },
  { href: 'enrolments.html', icon: 'clipboard-list',   label: 'Enrolments' },
  { href: 'attendance.html', icon: 'calendar-check',   label: 'Attendance' },
  
  // Simplified Fee Management
  { href: 'fees.html',       icon: 'credit-card',      label: 'Fee Collection' },
  { href: 'fee-master.html', icon: 'settings',         label: 'Fee Master (Rates)' }
];

function applyTheme(theme) {
  document.documentElement.setAttribute('data-bs-theme', theme);
  localStorage.setItem('sms_theme', theme);
  const icon = document.getElementById('themeIcon');
  if (icon) {
    icon.setAttribute('data-lucide', theme === 'dark' ? 'sun' : 'moon');
    refreshIcons();
  }
}

function initTheme() {
  const saved = localStorage.getItem('sms_theme') ||
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  applyTheme(saved);
}

function buildLayout({ active, title, subtitle }) {
  if (!Auth.requireLogin()) return;

  const admin = Auth.getAdmin() || { name: 'Administrator', email: '' };

  /* ---- Sidebar ---- */
  const sidebar = document.getElementById('sidebar');
  sidebar.innerHTML = `
    <div class="sidebar-brand">
      <div class="logo"><i data-lucide="graduation-cap"></i></div>
      <div>
        <h5>vipraalearning</h5>
        <span>Admin Console</span>
      </div>
    </div>
    <nav class="sidebar-nav">
      <div class="nav-label">Main Menu</div>
      ${NAV_ITEMS.map(item => `
        <a href="${item.href}" class="${active === item.href ? 'active' : ''}">
          <i data-lucide="${item.icon}"></i><span>${item.label}</span>
        </a>`).join('')}
    </nav>
    <div class="sidebar-footer">
      <div class="sidebar-user">
        <div class="avatar">${escapeHtml(initials(admin.name))}</div>
        <div class="info">
          <strong>${escapeHtml(admin.name)}</strong>
          <small>${escapeHtml(admin.email || '')}</small>
        </div>
      </div>
    </div>`;

  /* ---- Topbar ---- */
  const topbar = document.getElementById('topbar');
  topbar.innerHTML = `
    <button class="icon-btn d-lg-none" id="menuToggle" aria-label="Menu">
      <i data-lucide="menu"></i>
    </button>
    <div>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(subtitle || '')}</p>
    </div>
    <div class="topbar-actions">
      <button class="icon-btn" id="themeToggle" title="Toggle theme">
        <i data-lucide="moon" id="themeIcon"></i>
      </button>
      <button class="icon-btn" id="logoutBtn" title="Logout">
        <i data-lucide="log-out"></i>
      </button>
    </div>`;

  /* ---- Theme ---- */
  initTheme();
  document.getElementById('themeToggle').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-bs-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  /* ---- Logout ---- */
  document.getElementById('logoutBtn').addEventListener('click', async () => {
    const ok = await confirmDialog({
      title: 'Log out?',
      message: 'You will need to sign in again to access the dashboard.',
      confirmText: 'Log out',
      variant: 'danger'
    });
    if (ok) Auth.logout();
  });

  /* ---- Mobile sidebar ---- */
  const backdrop = document.createElement('div');
  backdrop.className = 'sidebar-backdrop';
  backdrop.id = 'sidebarBackdrop';
  document.body.appendChild(backdrop);

  const toggle = document.getElementById('menuToggle');
  if (toggle) {
    toggle.addEventListener('click', () => {
      sidebar.classList.add('open');
      backdrop.classList.add('show');
    });
  }
  backdrop.addEventListener('click', () => {
    sidebar.classList.remove('open');
    backdrop.classList.remove('show');
  });

  refreshIcons();
}
