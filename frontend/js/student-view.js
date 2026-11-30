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

  document.getElementById('pageBody').innerHTML = `
    <div class="d-flex align-items-center gap-2 mb-3 fade-up">
      <a href="students.html" class="btn btn-sm btn-light border">
        <i data-lucide="arrow-left" style="width:14px;height:14px;vertical-align:-2px;margin-right:4px"></i>
        Back to Students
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
          </div>
        </div>
        <div class="d-flex gap-2 flex-wrap">
          <button class="btn btn-primary" onclick="openEnrolModal()">
            <i data-lucide="plus" style="width:15px;height:15px;vertical-align:-3px;margin-right:4px"></i>Add Enrolment
          </button>
          <button class="btn btn-light border" onclick="openEditModal()">
            <i data-lucide="pencil" style="width:15px;height:15px;vertical-align:-3px;margin-right:4px"></i>Edit
          </button>
          <button class="btn btn-light border"
                  style="color:var(--danger);border-color:rgba(239,68,68,.3)"
                  onclick="deleteThisStudent()">
            <i data-lucide="trash-2" style="width:15px;height:15px;vertical-align:-3px;margin-right:4px"></i>Delete
          </button>
        </div>
      </div>
    </div>

    <div class="row g-4">
      <!-- Personal + parent details -->
      <div class="col-lg-4">
        <div class="card p-4 fade-up fade-up-2 mb-4">
          <h6 class="mb-3" style="font-weight:700">Personal Details</h6>
          ${infoRow('venus', 'Gender', s.gender)}
          ${infoRow('cake', 'Date of Birth', formatDate(s.dob))}
          ${infoRow('award', 'Qualification', s.qualification || '—')}
          ${infoRow('calendar', 'Registered On', formatDate(s.registration_date))}
          <hr style="border-color:var(--border)">
          <label class="form-label">Address</label>
          <p style="font-size:.87rem;margin:0;color:var(--text)">${escapeHtml(s.address || 'Not provided')}</p>
        </div>

        <div class="card p-4 fade-up fade-up-3">
          <h6 class="mb-3" style="font-weight:700">
            <i data-lucide="message-circle" style="width:15px;height:15px;vertical-align:-2px;margin-right:4px;color:#25D366"></i>
            Parent / WhatsApp
          </h6>
          ${s.parent_name || s.parent_mobile ? `
            ${infoRow('user', 'Parent Name', s.parent_name || '—')}
            ${infoRow('phone', 'WhatsApp Number', s.parent_mobile || '—')}
            <div class="badge-soft ${s.parent_mobile ? 'success' : 'warning'} mt-2">
              ${s.parent_mobile ? 'Parent will receive attendance notifications' : 'Add parent number to enable notifications'}
            </div>
          ` : `
            <div class="empty-state" style="padding:20px">
              <p style="font-size:.83rem">No parent number on file.<br>
                 <a href="#" onclick="openEditModal();return false">Add now →</a>
              </p>
            </div>
          `}
        </div>
      </div>

      <!-- Enrolments + Attendance + Fees -->
      <div class="col-lg-8">
        <div class="card table-card fade-up fade-up-3 mb-4">
          <div class="table-card-header">
            <h6>
              Enrolments
              <span class="badge-soft neutral" style="margin-left:6px">${enrolments.length}</span>
              ${activeEnrol ? `<span class="badge-soft success" style="margin-left:4px">${activeEnrol} active</span>` : ''}
            </h6>
            <button class="btn btn-sm btn-primary" onclick="openEnrolModal()">
              <i data-lucide="plus" style="width:14px;height:14px;vertical-align:-2px;margin-right:2px"></i>Add
            </button>
          </div>
          ${enrolments.length ? renderEnrolmentsTable(enrolments) : `
            <div class="empty-state">
              <i data-lucide="clipboard-list"></i>
              <p>No enrolments yet.</p>
            </div>
          `}
        </div>

        <div class="card table-card fade-up fade-up-4 mb-4">
          <div class="table-card-header">
            <h6>
              <i data-lucide="calendar-check" style="width:15px;height:15px;vertical-align:-2px;margin-right:4px"></i>
              Attendance History
            </h6>
            <a href="attendance.html" class="btn btn-sm btn-light border">Full Log</a>
          </div>
          <div id="attendanceHistory">
            <div class="skeleton m-3"></div>
          </div>
        </div>

        <div class="card table-card fade-up fade-up-5">
          <div class="table-card-header">
            <h6>
              <i data-lucide="receipt" style="width:15px;height:15px;vertical-align:-2px;margin-right:4px"></i>
              Fees
            </h6>
            <a href="fees.html" class="btn btn-sm btn-light border">Full Ledger</a>
          </div>
          <div id="feesHistory">
            <div class="skeleton m-3"></div>
          </div>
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
        <thead>
          <tr>
            <th>Course</th><th>Batch</th><th>Date</th>
            <th>Monthly</th><th>Paid</th><th>Status</th><th class="text-end">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${enrolments.map(e => `
            <tr>
              <td>
                <div style="font-weight:600">${escapeHtml(e.course_name || '—')}</div>
                <small style="color:var(--text-muted)">${escapeHtml(e.enrolment_code)}</small>
              </td>
              <td>
                <div>${escapeHtml(e.batch_name || '—')}</div>
                <small style="color:var(--text-muted)">${escapeHtml(e.batch_code || '')}</small>
              </td>
              <td style="color:var(--text-muted)">${formatDate(e.enrolment_date)}</td>
              <td>
                ${e.monthly_fee > 0
                  ? `<span style="font-weight:600;color:var(--primary)">${formatCurrency(e.monthly_fee)}/mo</span>`
                  : '<span style="color:var(--text-muted)">—</span>'}
              </td>
              <td style="font-weight:600">${formatCurrency(e.final_amount)}</td>
              <td>${statusBadge(e.status)}</td>
              <td class="text-end">
                ${e.status === 'Active' ? `
                  <button class="btn-icon" title="Mark Completed"
                          onclick="updateEnrolmentStatus(${e.id}, 'Completed')"
                          style="color:var(--success)">
                    <i data-lucide="check-circle"></i>
                  </button>
                  <button class="btn-icon" title="Cancel enrolment"
                          onclick="updateEnrolmentStatus(${e.id}, 'Cancelled')"
                          style="color:var(--warning)">
                    <i data-lucide="x-circle"></i>
                  </button>
                ` : ''}
                <button class="btn-icon delete" title="Delete"
                        onclick="deleteEnrolment(${e.id}, '${escapeHtml(e.enrolment_code)}')">
                  <i data-lucide="trash-2"></i>
                </button>
              </td>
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
        <div style="color:var(--text-muted);font-size:.7rem;text-transform:uppercase;font-weight:700;letter-spacing:.05em">
          ${label}
        </div>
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
    const res = await apiRequest(`/attendance/student/${studentId}?limit=10`);
    if (!res.data.length) {
      el.innerHTML = `<div class="empty-state" style="padding:30px">
        <i data-lucide="calendar-x"></i>
        <p>No attendance records yet.</p>
      </div>`;
      refreshIcons();
      return;
    }
    el.innerHTML = `
      <div class="table-responsive">
        <table class="table">
          <thead>
            <tr><th>Date</th><th>Batch</th><th>Check-In</th><th>Check-Out</th><th>Status</th></tr>
          </thead>
          <tbody>
            ${res.data.map(a => `
              <tr>
                <td style="font-weight:600">${formatDate(a.date)}</td>
                <td>
                  <div>${escapeHtml(a.batch_name || '—')}</div>
                  <small style="color:var(--text-muted)">${escapeHtml(a.batch_code || '')}</small>
                </td>
                <td>${formatTime(a.check_in_time)}</td>
                <td>${a.check_out_time ? formatTime(a.check_out_time) : '<span style="color:var(--text-muted)">—</span>'}</td>
                <td>${a.status === 'CheckedOut'
                      ? '<span class="badge-soft neutral">Checked Out</span>'
                      : '<span class="badge-soft success">Currently In</span>'}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    refreshIcons();
  } catch (err) {
    el.innerHTML = `<div class="empty-state"><p>${escapeHtml(err.message)}</p></div>`;
  }
}

/* ============================================================
   FEE HISTORY
   ============================================================ */
async function loadFeesHistory() {
  const el = document.getElementById('feesHistory');
  if (!el) return;
  try {
    const res = await apiRequest(`/fees/student/${studentId}?limit=10`);
    if (!res.data.length) {
      el.innerHTML = `<div class="empty-state" style="padding:30px">
        <i data-lucide="receipt"></i>
        <p>No fee invoices yet. Set a monthly fee on an enrolment to start billing.</p>
      </div>`;
      refreshIcons();
      return;
    }

    const totalPending = res.data
      .filter(i => i.status === 'Pending' || i.status === 'Overdue')
      .reduce((s, i) => s + i.amount, 0);

    el.innerHTML = `
      ${totalPending > 0 ? `
        <div class="px-3 pt-3">
          <div class="badge-soft warning" style="font-size:.78rem">
            Outstanding: ${formatCurrency(totalPending)}
          </div>
        </div>` : ''}
      <div class="table-responsive">
        <table class="table">
          <thead>
            <tr><th>Invoice</th><th>Month</th><th>Amount</th><th>Due</th><th>Status</th></tr>
          </thead>
          <tbody>
            ${res.data.map(inv => `
              <tr>
                <td><span class="badge-soft neutral">${escapeHtml(inv.invoice_code)}</span></td>
                <td>${escapeHtml(inv.billing_month)}</td>
                <td style="font-weight:700">${formatCurrency(inv.amount)}</td>
                <td style="color:var(--text-muted)">${formatDate(inv.due_date)}</td>
                <td>${feeStatusBadge(inv.status)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    refreshIcons();
  } catch (err) {
    el.innerHTML = `<div class="empty-state"><p>${escapeHtml(err.message)}</p></div>`;
  }
}

function feeStatusBadge(status) {
  const map = {
    Paid: 'success', Pending: 'warning', Overdue: 'danger', Cancelled: 'neutral'
  };
  return `<span class="badge-soft ${map[status] || 'neutral'}">${escapeHtml(status)}</span>`;
}

/* ============================================================
   EDIT STUDENT
   ============================================================ */
function openEditModal() {
  const s = student;
  document.getElementById('editStudentForm').reset();
  ['name', 'email', 'gender', 'dob', 'mobile', 'qualification',
   'parent_name', 'parent_mobile',
   'registration_date', 'address', 'status'].forEach(f => {
    const el = document.getElementById(f);
    if (el && s[f] !== undefined) el.value = s[f] || '';
  });

  document.getElementById('photoPreviewWrap').innerHTML = s.photo
    ? `<img src="${escapeHtml(photoUrl(s.photo))}" id="photoPreview"
            class="avatar avatar-lg" style="object-fit:cover">`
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
  ['name', 'email', 'gender', 'dob', 'mobile', 'qualification',
   'parent_name', 'parent_mobile',
   'registration_date', 'address', 'status'].forEach(f => {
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

/* ============================================================
   DELETE STUDENT
   ============================================================ */
async function deleteThisStudent() {
  const ok = await confirmDialog({
    title: 'Delete student?',
    message: `"${student.name}" and all their enrolments will be permanently deleted.`,
    confirmText: 'Delete',
    variant: 'danger'
  });
  if (!ok) return;

  try {
    await apiRequest(`/students/${studentId}`, { method: 'DELETE' });
    toast('Student deleted');
    setTimeout(() => window.location.href = 'students.html', 500);
  } catch (err) { toast(err.message, 'error'); }
}

/* ============================================================
   ADD ENROLMENT (student pre-selected)
   ============================================================ */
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
      <span style="font-size:.86rem">
        Enrolling <strong>${escapeHtml(student.name)}</strong>
        <span class="badge-soft neutral" style="margin-left:4px">${escapeHtml(student.student_code)}</span>
      </span>
    </div>`;
  refreshIcons();

  enrolModal.show();

  try {
    courses = await apiRequest('/courses/active');
    const sel = document.getElementById('courseSelect');
    sel.innerHTML = '<option value="">— Choose a course —</option>' +
      courses.map(c => `<option value="${c.id}" data-fee="${c.fee}">
        ${escapeHtml(c.course_code)} — ${escapeHtml(c.name)} (${formatCurrency(c.fee)})
      </option>`).join('');
  } catch (err) { toast(err.message, 'error'); }
}

async function onCourseChange(e) {
  const courseId = e.target.value;
  const batchSel = document.getElementById('batchSelect');
  const hint = document.getElementById('batchHint');
  const feeInput = document.getElementById('course_fee');

  if (!courseId) {
    batchSel.innerHTML = '<option value="">Select a course first</option>';
    batchSel.disabled = true;
    hint.textContent = '';
    return;
  }

  feeInput.value = e.target.selectedOptions[0].dataset.fee || 0;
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
      batches.map(b => `
        <option value="${b.id}" ${b.is_full ? 'disabled' : ''}>
          ${escapeHtml(b.name)} (${escapeHtml(b.batch_code)}) — ${b.enrolled_count}/${b.max_students} seats
          ${b.is_full ? '· FULL' : ''}
        </option>`).join('');
    batchSel.disabled = false;
    hint.textContent = `${batches.filter(b => !b.is_full).length} batch(es) available`;
  } catch (err) {
    batchSel.innerHTML = '<option value="">Failed to load batches</option>';
    toast(err.message, 'error');
  }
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
  const fee = parseFloat(document.getElementById('course_fee').value);
  const discount = parseFloat(document.getElementById('discount').value) || 0;
  const monthlyFee = parseFloat(document.getElementById('monthly_fee').value) || 0;

  const fail = (msg) => { errBox.textContent = msg; errBox.classList.remove('d-none'); };
  if (!courseId) return fail('Please select a course.');
  if (!batchId) return fail('Please select a batch.');
  if (!date) return fail('Please enter an enrolment date.');
  if (isNaN(fee) || fee < 0) return fail('Please enter a valid course fee.');
  if (discount > fee) return fail('Discount cannot exceed the course fee.');

  const btn = document.getElementById('saveEnrolBtn');
  btn.disabled = true; btn.textContent = 'Saving…';

  try {
    const res = await apiRequest('/enrolments', {
      method: 'POST',
      body: {
        student_id: studentId,
        course_id: parseInt(courseId, 10),
        batch_id: parseInt(batchId, 10),
        enrolment_date: date,
        course_fee: fee,
        discount,
        monthly_fee: monthlyFee
      }
    });
    const feeMsg = res.fees_generated > 0 ? ` · ${res.fees_generated} invoice(s) generated` : '';
    toast(`Enrolment ${res.enrolment_code} created${feeMsg}`);
    enrolModal.hide();
    await loadStudent();
  } catch (err) {
    fail(err.message);
  } finally {
    btn.disabled = false; btn.textContent = 'Save Enrolment';
  }
}

/* ============================================================
   ENROLMENT ACTIONS
   ============================================================ */
async function updateEnrolmentStatus(enrolmentId, status) {
  const ok = await confirmDialog({
    title: `Mark as ${status}?`,
    message: status === 'Completed'
      ? 'The seat will be freed in the batch.'
      : 'The enrolment will be cancelled and the seat freed.',
    confirmText: status,
    variant: status === 'Cancelled' ? 'danger' : 'primary'
  });
  if (!ok) return;

  try {
    await apiRequest(`/enrolments/${enrolmentId}/status`, {
      method: 'PATCH', body: { status }
    });
    toast(`Enrolment marked ${status.toLowerCase()}`);
    await loadStudent();
  } catch (err) { toast(err.message, 'error'); }
}

async function deleteEnrolment(enrolmentId, code) {
  const ok = await confirmDialog({
    title: 'Delete enrolment?',
    message: `Enrolment "${code}" will be permanently deleted and the seat freed.`,
    confirmText: 'Delete',
    variant: 'danger'
  });
  if (!ok) return;

  try {
    await apiRequest(`/enrolments/${enrolmentId}`, { method: 'DELETE' });
    toast('Enrolment deleted');
    await loadStudent();
  } catch (err) { toast(err.message, 'error'); }
}
