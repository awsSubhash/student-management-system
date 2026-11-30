let manualModal;
let currentPage = 1, currentDate = '', currentStatus = '', currentSearch = '';
let editAttendanceId = null;
let manualStudent = null;

document.addEventListener('DOMContentLoaded', () => {
  buildLayout({
    active: 'attendance.html',
    title: 'Attendance',
    subtitle: 'Track daily check-ins and check-outs'
  });

  manualModal = new bootstrap.Modal(document.getElementById('manualModal'));

  /* Default to today */
  const today = new Date().toISOString().slice(0, 10);
  document.getElementById('dateFilter').value = today;
  currentDate = today;
  document.getElementById('manualDate').value = today;

  /* Filters */
  document.getElementById('dateFilter').addEventListener('change', (e) => {
    currentDate = e.target.value; currentPage = 1; loadList();
  });
  document.getElementById('searchInput').addEventListener('input', debounce((e) => {
    currentSearch = e.target.value.trim(); currentPage = 1; loadList();
  }, 350));
  document.getElementById('statusFilter').addEventListener('change', (e) => {
    currentStatus = e.target.value; currentPage = 1; loadList();
  });
  document.getElementById('clearFiltersBtn').addEventListener('click', () => {
    document.getElementById('dateFilter').value = today;
    document.getElementById('searchInput').value = '';
    document.getElementById('statusFilter').value = '';
    currentDate = today; currentSearch = ''; currentStatus = ''; currentPage = 1;
    loadList();
  });

  document.getElementById('manualBtn').addEventListener('click', () => openManualModal());
  document.getElementById('manualForm').addEventListener('submit', saveManual);

  /* Manual search autocomplete */
  document.getElementById('manualStudentSearch').addEventListener('input', debounce(async (e) => {
    const q = e.target.value.trim();
    const box = document.getElementById('manualStudentResults');
    if (!q) { box.classList.add('d-none'); return; }
    try {
      const res = await apiRequest(`/students?search=${encodeURIComponent(q)}&status=Active&limit=8`);
      box.innerHTML = res.data.length ? res.data.map(s => `
        <div class="manual-option d-flex align-items-center gap-2 p-2"
             style="cursor:pointer;border-bottom:1px solid var(--border)"
             data-id="${s.id}" data-name="${escapeHtml(s.name)}" data-code="${escapeHtml(s.student_code)}">
          ${avatarHtml(s.photo, s.name)}
          <div>
            <div style="font-size:.86rem;font-weight:600">${escapeHtml(s.name)}</div>
            <small style="color:var(--text-muted)">${escapeHtml(s.student_code)}</small>
          </div>
        </div>`).join('')
        : `<div class="p-3" style="font-size:.85rem;color:var(--text-muted)">No students found</div>`;
      box.classList.remove('d-none');
      box.querySelectorAll('.manual-option').forEach(opt => {
        opt.addEventListener('click', () => selectManualStudent(opt.dataset));
      });
      refreshIcons();
    } catch { /* silent */ }
  }, 300));

  document.addEventListener('click', (e) => {
    const box = document.getElementById('manualStudentResults');
    if (!box.contains(e.target) && e.target.id !== 'manualStudentSearch') {
      box.classList.add('d-none');
    }
  });

  loadList();
  loadToday();
});

/* ================= LOAD ================= */
async function loadToday() {
  try {
    const t = await apiRequest('/attendance/today');
    document.getElementById('statPresent').textContent = t.counts.present;
    document.getElementById('statIn').textContent = t.counts.checkedIn;
    document.getElementById('statOut').textContent = t.counts.checkedOut;
  } catch { /* silent */ }
}

async function loadList() {
  const body = document.getElementById('attendanceBody');
  body.innerHTML = `<tr><td colspan="8"><div class="skeleton"></div></td></tr>`;

  try {
    const qs = new URLSearchParams({
      date: currentDate, status: currentStatus,
      search: currentSearch, page: currentPage, limit: 10
    });
    const res = await apiRequest('/attendance?' + qs);

    document.getElementById('resultCount').textContent =
      `${res.pagination.total} record${res.pagination.total !== 1 ? 's' : ''}`;

    if (!res.data.length) {
      body.innerHTML = `<tr><td colspan="8">
        <div class="empty-state"><i data-lucide="calendar-check"></i>
        <p>No attendance records for this filter.</p></div></td></tr>`;
      document.getElementById('pagination').innerHTML = '';
      refreshIcons();
      return;
    }

    body.innerHTML = res.data.map(a => `
      <tr>
        <td>
          <div class="d-flex align-items-center gap-2">
            ${avatarHtml(a.student_photo, a.student_name)}
            <div>
              <div style="font-weight:600">${escapeHtml(a.student_name)}</div>
              <small style="color:var(--text-muted)">${escapeHtml(a.student_code)}</small>
            </div>
          </div>
        </td>
        <td>
          <div>${escapeHtml(a.batch_name || '—')}</div>
          <small style="color:var(--text-muted)">
            ${a.batch_start_time ? `${formatTime(a.batch_start_time)}–${formatTime(a.batch_end_time)}` : ''}
          </small>
        </td>
        <td style="color:var(--text-muted)">${formatDate(a.date)}</td>
        <td>
          <span style="font-weight:600">${formatTime(a.check_in_time)}</span>
          ${a.notification_sent_in ? '<i data-lucide="message-check" title="WhatsApp sent" style="width:13px;height:13px;color:var(--success);vertical-align:-2px;margin-left:4px"></i>' : ''}
        </td>
        <td>
          ${a.check_out_time
            ? `<span style="font-weight:600">${formatTime(a.check_out_time)}</span>
               ${a.notification_sent_out ? '<i data-lucide="message-check" title="WhatsApp sent" style="width:13px;height:13px;color:var(--success);vertical-align:-2px;margin-left:4px"></i>' : ''}`
            : '<span style="color:var(--text-muted)">—</span>'}
        </td>
        <td>${a.status === 'CheckedOut'
              ? '<span class="badge-soft neutral">Checked Out</span>'
              : '<span class="badge-soft success">Currently In</span>'}</td>
        <td>
          ${a.parent_mobile
            ? `<div style="font-size:.82rem">${escapeHtml(a.parent_name || 'Parent')}</div>
               <small style="color:var(--text-muted)">${escapeHtml(a.parent_mobile)}</small>`
            : '<span class="badge-soft warning">No parent number</span>'}
        </td>
        <td class="text-end">
          <button class="btn-icon" title="Resend WhatsApp"
                  onclick="resendNotification(${a.id})"
                  style="color:var(--info)">
            <i data-lucide="send"></i>
          </button>
          <button class="btn-icon edit" title="Edit times"
                  onclick="editAttendance(${a.id})">
            <i data-lucide="pencil"></i>
          </button>
          <button class="btn-icon delete" title="Delete"
                  onclick="deleteAttendance(${a.id})">
            <i data-lucide="trash-2"></i>
          </button>
        </td>
      </tr>`).join('');

    renderPagination('pagination', res.pagination, (p) => { currentPage = p; loadList(); });
    refreshIcons();
  } catch (err) {
    body.innerHTML = `<tr><td colspan="8"><div class="empty-state"><p>${escapeHtml(err.message)}</p></div></td></tr>`;
    toast(err.message, 'error');
  }
}

/* ================= MANUAL / EDIT ================= */
function openManualModal() {
  editAttendanceId = null;
  manualStudent = null;
  document.getElementById('manualForm').reset();
  document.getElementById('manualModalTitle').textContent = 'Manual Attendance';
  document.getElementById('manualSelectedStudent').innerHTML = '';
  document.getElementById('manualStudentSearch').value = '';
  document.getElementById('manualDate').value = new Date().toISOString().slice(0, 10);
  document.getElementById('manualError').classList.add('d-none');
  document.getElementById('studentSearchWrap').style.display = '';
  document.getElementById('batchWrap').style.display = '';
  document.getElementById('manualBatch').innerHTML = '<option value="">— Select batch —</option>';
  manualModal.show();
}

function selectManualStudent({ id, name, code }) {
  manualStudent = { id: parseInt(id, 10), name, code };
  document.getElementById('manualStudentSearch').value = name;
  document.getElementById('manualSelectedStudent').innerHTML = `
    <div class="d-flex align-items-center gap-2 p-2"
         style="background:rgba(99,102,241,.1);border-radius:11px;border:1px solid rgba(99,102,241,.3)">
      <i data-lucide="check-circle" style="width:16px;height:16px;color:var(--primary)"></i>
      <strong style="font-size:.87rem">${escapeHtml(name)}</strong>
      <span class="badge-soft neutral">${escapeHtml(code)}</span>
    </div>`;
  document.getElementById('manualStudentResults').classList.add('d-none');
  refreshIcons();
  loadBatchesForStudent(id);
}

async function loadBatchesForStudent(studentId) {
  try {
    /* Get student's active enrolments via student detail */
    const s = await apiRequest(`/students/${studentId}`);
    const active = (s.enrolments || []).filter(e => e.status === 'Active');
    const sel = document.getElementById('manualBatch');

    if (!active.length) {
      sel.innerHTML = '<option value="">No active enrolments</option>';
      return;
    }
    /* Fetch all batches to get ids (student detail has batch_code but not batch_id) */
    const batches = await apiRequest('/batches?limit=100');
    const idByCode = Object.fromEntries(batches.data.map(b => [b.batch_code, b.id]));

    sel.innerHTML = '<option value="">— Select batch —</option>' + active.map(e => {
      const batchId = idByCode[e.batch_code];
      return batchId
        ? `<option value="${batchId}">${escapeHtml(e.batch_name)} (${escapeHtml(e.batch_code)})</option>`
        : '';
    }).join('');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function saveManual(e) {
  e.preventDefault();
  const errBox = document.getElementById('manualError');
  errBox.classList.add('d-none');
  const fail = (msg) => { errBox.textContent = msg; errBox.classList.remove('d-none'); };

  const batchId = document.getElementById('manualBatch').value;
  const date = document.getElementById('manualDate').value;
  const inTime = document.getElementById('manualIn').value;
  const outTime = document.getElementById('manualOut').value;

  if (!manualStudent) return fail('Please select a student.');
  if (!batchId) return fail('Please select a batch.');
  if (!date) return fail('Please select a date.');
  if (!inTime) return fail('Please enter a check-in time.');

  const btn = document.getElementById('manualSaveBtn');
  btn.disabled = true; btn.textContent = 'Saving…';

  try {
    await apiRequest('/attendance/manual', {
      method: 'POST',
      body: {
        student_id: manualStudent.id,
        batch_id: parseInt(batchId, 10),
        date, check_in_time: inTime,
        check_out_time: outTime || null
      }
    });
    toast('Attendance recorded');
    manualModal.hide();
    loadList(); loadToday();
  } catch (err) {
    fail(err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Save';
  }
}

async function editAttendance(id) {
  try {
    const a = await apiRequest(`/attendance?date=&limit=100`).catch(() => null);
    /* Simpler: fetch the whole page again and find it — or just open a small prompt modal */
    /* Use a lightweight approach: fetch via student history is overkill. We'll just prompt via a small modal */
    const found = await findAttendanceById(id);
    if (!found) return toast('Record not found', 'error');

    const newIn = prompt('Check-In time (HH:MM)', found.check_in_time || '');
    if (newIn === null) return;
    const newOut = prompt('Check-Out time (HH:MM, blank to clear)', found.check_out_time || '');
    if (newOut === null) return;

    await apiRequest(`/attendance/${id}`, {
      method: 'PATCH',
      body: {
        check_in_time: newIn || undefined,
        check_out_time: newOut || ''
      }
    });
    toast('Attendance updated');
    loadList(); loadToday();
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function findAttendanceById(id) {
  try {
    const res = await apiRequest(`/attendance?date=${currentDate}&limit=100`);
    return res.data.find(a => a.id === id) || null;
  } catch { return null; }
}

async function resendNotification(id) {
  const ok = await confirmDialog({
    title: 'Resend WhatsApp?',
    message: 'This will send the parent the check-in or check-out message again.',
    confirmText: 'Resend',
    variant: 'primary'
  });
  if (!ok) return;
  try {
    const r = await apiRequest(`/attendance/${id}/resend-notification`, { method: 'POST' });
    toast(r.ok ? 'WhatsApp sent' : `Failed: ${r.error || 'Unknown error'}`,
          r.ok ? 'success' : 'error');
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function deleteAttendance(id) {
  const ok = await confirmDialog({
    title: 'Delete attendance?',
    message: 'This will permanently delete this attendance record.',
    confirmText: 'Delete',
    variant: 'danger'
  });
  if (!ok) return;
  try {
    await apiRequest(`/attendance/${id}`, { method: 'DELETE' });
    toast('Attendance deleted');
    loadList(); loadToday();
  } catch (err) {
    toast(err.message, 'error');
  }
}
