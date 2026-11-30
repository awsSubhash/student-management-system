/* Full-screen kiosk for entrance tablet — no sidebar, no nav */
let currentLookup = null;
let busy = false;

document.addEventListener('DOMContentLoaded', () => {
  if (!Auth.requireLogin()) return;

  /* Apply saved theme */
  document.documentElement.setAttribute(
    'data-bs-theme',
    localStorage.getItem('sms_theme') ||
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  );

  refreshIcons();

  const input = document.getElementById('codeInput');
  input.focus();
  input.addEventListener('input', debounce(lookupStudent, 500));
  document.getElementById('kioskForm').addEventListener('submit', onSubmit);

  /* Keep focus */
  setInterval(() => { if (!busy && document.activeElement !== input) input.focus(); }, 3000);

  document.addEventListener('click', (e) => {
    if (!busy && !e.target.closest('button')) input.focus();
  });
});

async function lookupStudent() {
  const val = document.getElementById('codeInput').value.trim();
  const btn = document.getElementById('actionBtn');
  const btnText = document.getElementById('actionBtnText');

  if (!val) {
    currentLookup = null;
    btn.className = 'kiosk-btn in';
    btnText.textContent = 'Continue';
    return;
  }

  try {
    const data = await apiRequest(`/attendance/lookup?q=${encodeURIComponent(val)}`);
    currentLookup = data;

    if (data.action === 'check_in') {
      btn.className = 'kiosk-btn in';
      btnText.textContent = `Check In — ${data.student.name}`;
    } else if (data.action === 'check_out') {
      btn.className = 'kiosk-btn out';
      btnText.textContent = `Check Out — ${data.student.name}`;
    } else {
      btn.className = 'kiosk-btn in';
      btnText.textContent = `${data.student.name} — already checked out`;
    }
  } catch {
    currentLookup = null;
    btn.className = 'kiosk-btn in';
    btnText.textContent = 'Continue';
  }
}

async function onSubmit(e) {
  e.preventDefault();
  if (busy) return;
  const code = document.getElementById('codeInput').value.trim();
  if (!code) return;

  busy = true;
  const btn = document.getElementById('actionBtn');
  btn.disabled = true;

  try {
    if (!currentLookup) {
      await lookupStudent();
      if (!currentLookup) {
        showOverlay('error', 'Student not found', `No student matches "${code}"`, 'search-x');
        return;
      }
    }

    if (currentLookup.action === 'done') {
      showOverlay('info', 'Already Done',
        `${currentLookup.student.name} has already checked out today.`, 'check-circle');
      return;
    }

    const endpoint = currentLookup.action === 'check_in' ? '/attendance/check-in' : '/attendance/check-out';
    const res = await apiRequest(endpoint, {
      method: 'POST',
      body: { student_code: code }
    });

    /* Show why WhatsApp failed instead of just "not sent" */
    const wa = res.notification?.ok
      ? '✓ Parent notified via WhatsApp'
      : (res.notification?.error
          ? `⚠ WhatsApp not sent: ${res.notification.error}`
          : '⚠ WhatsApp not sent');

    if (currentLookup.action === 'check_in') {
      showOverlay('success', 'Welcome!',
        `${res.student.name}\nCheck-in: ${formatTime(res.attendance.check_in_time)}\n${wa}`, 'check-circle');
    } else {
      showOverlay('success', 'Goodbye!',
        `${res.student.name}\nCheck-out: ${formatTime(res.attendance.check_out_time)}\n${wa}`, 'log-out');
    }
  } catch (err) {
    showOverlay('error', 'Something went wrong', err.message, 'alert-circle');
  } finally {
    btn.disabled = false;
  }
}

function showOverlay(type, title, message, icon) {
  const overlay = document.getElementById('overlay');
  overlay.className = `kiosk-overlay ${type}`;
  overlay.innerHTML = `
    <div>
      <div class="big-icon"><i data-lucide="${icon}" style="width:48px;height:48px"></i></div>
      <h1>${escapeHtml(title)}</h1>
      <p class="msg" style="white-space:pre-line">${escapeHtml(message)}</p>
    </div>`;
  overlay.classList.remove('d-none');
  refreshIcons();

  setTimeout(() => {
    overlay.classList.add('d-none');
    document.getElementById('codeInput').value = '';
    document.getElementById('actionBtn').className = 'kiosk-btn in';
    document.getElementById('actionBtnText').textContent = 'Continue';
    currentLookup = null;
    busy = false;
    document.getElementById('codeInput').focus();
  }, 3500);
}
