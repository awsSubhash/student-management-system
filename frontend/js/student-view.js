let studentId = null;
let student = null;
let editModal, enrolModal;
let courses = [];

document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  studentId = parseInt(params.get('id'), 10);
  if (!studentId) { window.location.href = 'students.html'; return; }

  buildLayout({
    active: 'students.html',
    title: 'Student Profile',
    subtitle: 'View and manage everything for this student'
  });

  editModal = new bootstrap.Modal(document.getElementById('editStudentModal'));
  enrolModal = new bootstrap.Modal(document.getElementById('addEnrolModal'));

  document.getElementById('editStudentForm').addEventListener('submit', saveEdit);
  document.getElementById('photo').addEventListener('change', previewPhoto);
  document.getElementById('enrolForm').addEventListener('submit', saveEnrolment);
  document.getElementById('courseSelect').addEventListener('change', onCourseChange);
  document.getElementById('course_fee').addEventListener('input', recalcAmount);
  document.getElementById('discount').addEventListener('input', recalcAmount);

  loadStudent().then(() => {
    if (params.get('new') === '1') {
      toast('Student created! Now add their first enrolment below.', 'success');
      setTimeout(() => openEnrolModal(), 600);
    } else if (params.get('enrol') === '1') {
      setTimeout(() => openEnrolModal(), 300);
    } else if (params.get('edit') === '1') {
      setTimeout(() => openEditModal(), 300);
    }
  });
});

/* ============================================================
   LOAD & RENDER
   ============================================================ */
async function loadStudent() {
  try {
    student = await apiRequest(`/students/${studentId}`);
    renderPage();
    refreshIcons();
  } catch (err) {
    document.getElementById('pageBody').innerHTML = `
      <div class="card p-5 text-center">
        <i data-lucide="alert-circle" style="width:40px;height:40px;color:var(--danger);margin-bottom:12px"></i>
        <h5>${escapeHtml(err.message)}</h5>
        <a href="students.html" class="btn btn-primary mt-3">Back to Students</a>
      </div>`;
    refreshIcons();
  }
}

function renderPage() {
  const s = student;
  const enrolments = s.enrolments || [];
  const activeEnrol = enrolments.filter(e => e.status === 'Active').length;
  const gradeLabel = s.grade || s.qualification || '—';

  document.getElementById('pageBody').innerHTML = `
    <div class="d-flex align-items-center gap-2 mb-3 fade-up">
      <a href="students.html" class="btn btn-sm btn-light border">
        <i data-lucide="arrow-left" style="width:14px;height:14px;vertical-align:-2px;margin-right:4px"></i>
        Back to Students
      </a>
      <a href="fees.html" class="btn btn-sm btn-primary ms-auto">
        <i data-lucide="credit-card" style="width:14px;height:14px;vertical-align:-2px;margin-right:4px"></i>
        Collect Fee
      </a>
    </div>

    <!-- Hero card -->
    <div class="card p-4 mb-4 fade-up fade-up-1">
      <div class="d-flex flex-wrap align-items-center gap-4">
        ${avatarHtml(s.photo, s.name, 'avatar-lg')}
        <div class="flex-grow-1" style="min-width:200px">
          <div class="d-flex align-items-center gap-2 flex-wrap mb-1">
            <h3 class="mb-0" style="font-weight:800;letter-spacing:-.5px">${escapeHtml(s.name)}</h3>
            ${statusBadge(s.status)}
          </div>
          <div class="d-flex flex-wrap gap-2" style="font-size:.86rem;color:var(--text-muted)">
            <span><i data-lucide="hash" style="width:13px;height:13px;vertical-align:-2px"></i> ${escapeHtml(s.student_code)}</span>
            <span>·</span>
            <span><i data-lucide="mail" style="width:13px;height:13px;vertical-align:-2px"></i> ${escapeHtml(s.email)}</span>
            <span>·</span>
            <span><i data-lucide="phone" style="width:13px;height:13px;vertical-align:-2px"></i> ${escapeHtml(s.mobile)}</span>
            ${gradeLabel !== '—' ? `
              <span>·</span>
              <span><i data-lucide="graduation-cap" style="width:13px;height:13px;vertical-align:-2px"></i> ${escapeHtml(gradeLabel)}</span>
            ` : ''}
          </div>
        </div>
        <div class="d-flex gap-2 flex-wrap">
          <button class="btn btn-light border" onclick="openEditModal()">
            <i data-lucide="pencil" style="width:15px;height:15px;vertical-align:-3px;margin-right:4px"></i>Edit
          </button>
          <button class="btn btn-light border" style="color:var(--danger);border-color:rgba(239,68,68,.3)" onclick="deleteThisStudent()">
            <i data-lucide="trash-2" style="width:15px;height:15px;vertical-align:-3px;margin-right:4px"></i>Delete
          </button>
        </div>
      </div>
    </div>

    <div class="row g-4">
      <!-- LEFT COLUMN -->
      <div class="col-lg-4">
        <div class="card p-4 fade-up fade-up-2 mb-4">
          <h6 class="mb-3" style="font-weight:700">Personal Details</h6>
          ${infoRow('venus', 'Gender', s.gender)}
          ${infoRow('cake', 'Date of Birth', formatDate(s.dob))}
          ${infoRow('droplet', 'Blood Group', s.blood_group || '—')}
          ${infoRow('calendar', 'Registered On', formatDate(s.registration_date))}
        </div>

        <div class="card p-4 fade-up fade-up-2 mb-4">
          <h6 class="mb-3" style="font-weight:700"><i data-lucide="graduation-cap" style="width:15px;height:15px;vertical-align:-2px;margin-right:4px"></i> Academic</h6>
          ${infoRow('book-marked', 'Grade', gradeLabel)}
          ${infoRow('award', 'Board', s.board || '—')}
          ${infoRow('list', 'Subjects', s.subjects || '—')}
        </div>

        <div class="card p-4 fade-up fade-up-3 mb-4">
          <h6 class="mb-3" style="font-weight:700"><i data-lucide="map-pin" style="width:15px;height:15px;vertical-align:-2px;margin-right:4px"></i> Address</h6>
          ${infoRow('home', 'Society', s.society_name || '—')}
          <label class="form-label">Full Address</label>
          <p style="font-size:.87rem;margin:0;color:var(--text)">${escapeHtml(s.address || 'Not provided')}</p>
        </div>

        <div class="card p-4 fade-up fade-up-3">
          <h6 class="mb-3" style="font-weight:700"><i data-lucide="message-circle" style="width:15px;height:15px;vertical-align:-2px;margin-right:4px;color:#25D366"></i> Contacts</h6>
          ${infoRow('user', 'Parent', s.parent_name || '—')}
          ${infoRow('phone', 'Parent WhatsApp', s.parent_mobile || '—')}
          <hr style="border-color:var(--border)">
          ${infoRow('user', 'Mother Name', s.mother_name || '—')}
          ${infoRow('phone', 'Mother Mobile', s.mother_mobile || '—')}
        </div>
      </div>

      <!-- RIGHT COLUMN -->
      <div class="col-lg-8">
        <div class="card table-card fade-up fade-up-3 mb-4">
          <div class="table-card-header">
            <h6>Enrolments <span class="badge-soft neutral" style="margin-left:6px">${enrolments.length}</span></h6>
            <button class="btn btn-sm btn-primary" onclick="openEnrolModal()">+ Add</button>
          </div>
          ${enrolments.length ? renderEnrolmentsTable(enrolments) : `
            <div class="empty-state"><i data-lucide="clipboard-list"></i><p>No enrolments yet.</p></div>
          `}
        </div>

        <div class="card table-card fade-up fade-up-4 mb-4">
          <div class="table-card-header">
            <h6><i data-lucide="calendar-check" style="width:15px;height:15px;vertical-align:-2px;margin-right:4px"></i> Attendance History</h6>
            <a href="attendance.html" class="btn btn-sm btn-light border">Full Log</a>
          </div>
          <div id="attendanceHistory"><div class="skeleton m-3"></div></div>
        </div>

        <div class="card table-card fade-up fade-up-5">
          <div class="table-card-header">
            <h6><i data-lucide="receipt" style="width:15px;height:15px;vertical-align:-2px;margin-right:4px"></i> Fee History</h6>
            <a href="fees.html" class="btn btn-sm btn-light border">Fee Dashboard</a>
          </div>
          <div id="feesHistory"><div class="skeleton m-3"></div></div>
        </div>
      </div>
    </div>
  `;
  refreshIcons();
  loadAttendanceHistory();
  loadFeesHistory();
}

function renderEnrolmentsTable(enrolments) {
  return `
    <div class="table-responsive">
      <table class="table">
        <thead><tr><th>Course</th><th>Batch</th><th>Date</th><th>Monthly</th><th>Status</th></tr></thead>
        <tbody>
          ${enrolments.map(e => `
            <tr>
              <td><div style="font-weight:600">${escapeHtml(e.course_name || '—')}</div><small style="color:var(--text-muted)">${escapeHtml(e.enrolment_code)}</small></td>
              <td><div>${escapeHtml(e.batch_name || '—')}</div></td>
              <td style="color:var(--text-muted)">${formatDate(e.enrolment_date)}</td>
              <td>${e.monthly_fee > 0 ? `<span style="font-weight:600;color:var(--primary)">${formatCurrency(e.monthly_fee)}/mo</span>` : '—'}</td>
              <td>${statusBadge(e.status)}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

function infoRow(icon, label, value) {
  return `
    <div class="d-flex align-items-start gap-2 mb-3" style="font-size:.87rem">
      <i data-lucide="${icon}" style="width:15px;height:15px;color:var(--primary);margin-top:2px;flex-shrink:0"></i>
      <div>
        <div style="color:var(--text-muted);font-size:.7rem;text-transform:uppercase;font-weight:700;letter-spacing:.05em">${label}</div>
        <div style="font-weight:600">${escapeHtml(value)}</div>
      </div>
    </div>`;
}

/* ============================================================
   ATTENDANCE HISTORY
   ============================================================ */
async function loadAttendanceHistory() {
  const el = document.getElementById('attendanceHistory');
  if (!el) return;
  try {
    const res = await apiRequest(`/attendance/student/${studentId}?limit=5`);
    if (!res.data.length) {
      el.innerHTML = `<div class="empty-state" style="padding:20px"><i data-lucide="calendar-x"></i><p>No records.</p></div>`;
      refreshIcons(); return;
    }
    el.innerHTML = `
      <div class="table-responsive"><table class="table">
        <thead><tr><th>Date</th><th>Batch</th><th>Check-In</th><th>Check-Out</th><th>Status</th></tr></thead>
        <tbody>
          ${res.data.map(a => `
            <tr>
              <td style="font-weight:600">${formatDate(a.date)}</td>
              <td>${escapeHtml(a.batch_name || '—')}</td>
              <td>${formatTime(a.check_in_time)}</td>
              <td>${a.check_out_time ? formatTime(a.check_out_time) : '—'}</td>
              <td>${a.status === 'CheckedOut' ? '<span class="badge-soft neutral">Checked Out</span>' : '<span class="badge-soft success">Currently In</span>'}</td>
            </tr>`).join('')}
        </tbody>
      </table></div>`;
    refreshIcons();
  } catch (err) { el.innerHTML = `<p class="text-danger p-3">${err.message}</p>`; }
}

/* ============================================================
   FEE HISTORY (Using the NEW Billing System)
   ============================================================ */
async function loadFeesHistory() {
  const el = document.getElementById('feesHistory');
  if (!el) return;
  try {
    const res = await apiRequest(`/billing/student/${studentId}`);
    const invoices = res.invoices || [];
    
    if (!invoices.length) {
      el.innerHTML = `<div class="empty-state" style="padding:20px"><i data-lucide="receipt"></i><p>No fee payments yet.</p></div>`;
      refreshIcons(); return;
    }

    const totalPending = invoices.reduce((sum, i) => sum + i.balance_due, 0);

    el.innerHTML = `
      ${totalPending > 0 ? `
        <div class="px-3 pt-3">
          <div class="badge-soft danger" style="font-size:.78rem">Total Outstanding: ${formatCurrency(totalPending)}</div>
        </div>` : ''}
      <div class="table-responsive">
        <table class="table">
          <thead><tr><th>Receipt No.</th><th>Date</th><th>Total Amt</th><th>Paid</th><th>Balance</th><th>Status</th></tr></thead>
          <tbody>
            ${invoices.map(inv => `
              <tr>
                <td><span class="badge-soft neutral">${escapeHtml(inv.invoice_no)}</span></td>
                <td style="color:var(--text-muted)">${formatDate(inv.createdAt.split('T')[0])}</td>
                <td style="font-weight:600">${formatCurrency(inv.grand_total)}</td>
                <td style="color:var(--success)">${formatCurrency(inv.amount_paid)}</td>
                <td style="font-weight:700;color:${inv.balance_due > 0 ? 'var(--danger)' : 'var(--text-muted)'}">
                  ${formatCurrency(inv.balance_due)}
                </td>
                <td>
                  <span class="badge-soft ${inv.status === 'PAID' ? 'success' : inv.status === 'PARTIAL' ? 'warning' : 'danger'}">
                    ${inv.status}
                  </span>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    refreshIcons();
  } catch (err) {
    el.innerHTML = `<p class="text-danger p-3">${err.message}</p>`;
  }
}

/* ============================================================
   EDIT / DELETE STUDENT, ADD ENROLMENT (Keep existing logic)
   ============================================================ */
function openEditModal() {
  const s = student;
  document.getElementById('editStudentForm').reset();
  ['name', 'email', 'gender', 'dob', 'mobile', 'grade', 'board', 'subjects', 'blood_group', 'address', 'society_name', 'mother_name', 'mother_mobile', 'parent_name', 'parent_mobile', 'registration_date', 'status'].forEach(f => {
    const el = document.getElementById(f);
    if (el && s[f] !== undefined) el.value = s[f] || '';
  });
  const gradeEl = document.getElementById('grade');
  if (gradeEl && !gradeEl.value && s.qualification) gradeEl.value = s.qualification;

  document.getElementById('photoPreviewWrap').innerHTML = s.photo
    ? `<img src="${escapeHtml(photoUrl(s.photo))}" id="photoPreview" class="avatar avatar-lg" style="object-fit:cover">`
    : `<div class="avatar avatar-lg" id="photoPreview">${escapeHtml(initials(s.name))}</div>`;

  editModal.show();
}

function previewPhoto(e) {
  const file = e.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  const prev = document.getElementById('photoPreview');
  if (prev.tagName === 'IMG') prev.src = url;
  else prev.outerHTML = `<img src="${url}" id="photoPreview" class="avatar avatar-lg" style="object-fit:cover">`;
}

async function saveEdit(e) {
  e.preventDefault();
  const btn = document.getElementById('saveEditBtn');
  btn.disabled = true; btn.textContent = 'Saving…';

  const fd = new FormData();
  ['name', 'email', 'gender', 'dob', 'mobile', 'grade', 'board', 'subjects', 'blood_group', 'address', 'society_name', 'mother_name', 'mother_mobile', 'parent_name', 'parent_mobile', 'registration_date', 'status'].forEach(f => {
    const el = document.getElementById(f);
    if (el) fd.append(f, el.value.trim());
  });
  const photo = document.getElementById('photo').files[0];
  if (photo) fd.append('photo', photo);

  try {
    await apiRequest(`/students/${studentId}`, { method: 'PUT', body: fd });
    toast('Student updated successfully');
    editModal.hide();
    await loadStudent();
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Save Changes';
  }
}

async function deleteThisStudent() {
  const ok = await confirmDialog({
    title: 'Delete student?', message: `"${student.name}" and all their records will be permanently deleted.`, confirmText: 'Delete', variant: 'danger'
  });
  if (!ok) return;
  try {
    await apiRequest(`/students/${studentId}`, { method: 'DELETE' });
    toast('Student deleted');
    setTimeout(() => window.location.href = 'students.html', 500);
  } catch (err) { toast(err.message, 'error'); }
}

async function openEnrolModal() {
  const form = document.getElementById('enrolForm');
  form.reset();
  document.getElementById('monthly_fee').value = 0;
  document.getElementById('enrolError').classList.add('d-none');
  document.getElementById('enrolment_date').value = new Date().toISOString().slice(0, 10);
  document.getElementById('batchSelect').innerHTML = '<option value="">Select a course first</option>';
  document.getElementById('batchSelect').disabled = true;
  document.getElementById('batchHint').textContent = '';
  document.getElementById('final_amount').value = formatCurrency(0);

  document.getElementById('enrolStudentInfo').innerHTML = `
    <div class="d-flex align-items-center gap-2 flex-wrap">
      <i data-lucide="user-check" style="width:16px;height:16px;color:var(--primary)"></i>
      <span style="font-size:.86rem">Enrolling <strong>${escapeHtml(student.name)}</strong></span>
    </div>`;
  refreshIcons();
  enrolModal.show();

  try {
    courses = await apiRequest('/courses/active');
    const sel = document.getElementById('courseSelect');
    sel.innerHTML = '<option value="">— Choose a course —</option>' +
      courses.map(c => `<option value="${c.id}" data-monthly_fee="${c.monthly_fee}">
        ${escapeHtml(c.course_code)} — ${escapeHtml(c.name)} (${formatCurrency(c.monthly_fee)}/mo)
      </option>`).join('');
  } catch (err) { toast(err.message, 'error'); }
}

async function onCourseChange(e) {
  const courseId = e.target.value;
  const batchSel = document.getElementById('batchSelect');
  const hint = document.getElementById('batchHint');

  if (!courseId) {
    batchSel.innerHTML = '<option value="">Select a course first</option>';
    batchSel.disabled = true; hint.textContent = ''; return;
  }

  const opt = e.target.selectedOptions[0];
  document.getElementById('monthly_fee').value = opt.dataset.monthly_fee || 0;
  document.getElementById('course_fee').value = 0; 
  recalcAmount();

  batchSel.disabled = true;
  batchSel.innerHTML = '<option>Loading batches…</option>';
  hint.textContent = '';

  try {
    const batches = await apiRequest(`/batches/available?course_id=${courseId}`);
    if (!batches.length) {
      batchSel.innerHTML = '<option value="">No available batches</option>';
      hint.textContent = 'No upcoming or ongoing batches with free seats.';
      return;
    }
    batchSel.innerHTML = '<option value="">— Select a batch —</option>' +
      batches.map(b => `<option value="${b.id}" ${b.is_full ? 'disabled' : ''}>
          ${escapeHtml(b.name)} (${b.enrolled_count}/${b.max_students} seats) ${b.is_full ? '· FULL' : ''}
        </option>`).join('');
    batchSel.disabled = false;
    hint.textContent = `${batches.filter(b => !b.is_full).length} batch(es) available`;
  } catch (err) { batchSel.innerHTML = '<option value="">Failed to load</option>'; }
}

function recalcAmount() {
  const fee = parseFloat(document.getElementById('course_fee').value) || 0;
  const disc = parseFloat(document.getElementById('discount').value) || 0;
  document.getElementById('final_amount').value = formatCurrency(Math.max(0, fee - disc));
}

async function saveEnrolment(e) {
  e.preventDefault();
  const errBox = document.getElementById('enrolError');
  errBox.classList.add('d-none');

  const batchId = document.getElementById('batchSelect').value;
  const courseId = document.getElementById('courseSelect').value;
  const date = document.getElementById('enrolment_date').value;
  const fee = parseFloat(document.getElementById('course_fee').value) || 0;
  const discount = parseFloat(document.getElementById('discount').value) || 0;
  const monthlyFee = parseFloat(document.getElementById('monthly_fee').value) || 0;

  const fail = (msg) => { errBox.textContent = msg; errBox.classList.remove('d-none'); };
  if (!courseId || !batchId || !date) return fail('Please fill all fields.');

  const btn = document.getElementById('saveEnrolBtn');
  btn.disabled = true; btn.textContent = 'Saving…';

  try {
    const res = await apiRequest('/enrolments', {
      method: 'POST',
      body: { student_id: studentId, course_id: parseInt(courseId, 10), batch_id: parseInt(batchId, 10), enrolment_date: date, course_fee: fee, discount, monthly_fee: monthlyFee }
    });
    toast(`Enrolment created`);
    enrolModal.hide();
    await loadStudent();
  } catch (err) { fail(err.message); } finally {
    btn.disabled = false; btn.textContent = 'Save Enrolment';
  }
}
