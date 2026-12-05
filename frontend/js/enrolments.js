let enrolModal;
let currentPage = 1, currentSearch = '', currentStatus = '';
let selectedStudent = null;
let courses = [];

document.addEventListener('DOMContentLoaded', () => {
  buildLayout({
    active: 'enrolments.html',
    title: 'Enrolments',
    subtitle: 'Enrol students into courses and batches'
  });

  enrolModal = new bootstrap.Modal(document.getElementById('enrolModal'));

  document.getElementById('searchInput').addEventListener('input', debounce((e) => {
    currentSearch = e.target.value.trim(); currentPage = 1; loadEnrolments();
  }, 350));

  document.getElementById('statusFilter').addEventListener('change', (e) => {
    currentStatus = e.target.value; currentPage = 1; loadEnrolments();
  });

  document.getElementById('newEnrolmentBtn').addEventListener('click', openEnrolModal);
  document.getElementById('enrolForm').addEventListener('submit', saveEnrolment);

  /* Student search autocomplete */
  const searchInput = document.getElementById('studentSearch');
  searchInput.addEventListener('input', debounce(async (e) => {
    const q = e.target.value.trim();
    const box = document.getElementById('studentResults');
    if (!q) { box.classList.add('d-none'); return; }
    try {
      const res = await apiRequest(`/students?search=${encodeURIComponent(q)}&status=Active&limit=8`);
      if (!res.data.length) {
        box.innerHTML = `<div class="p-3" style="font-size:.85rem;color:var(--text-muted)">No active students found</div>`;
      } else {
        box.innerHTML = res.data.map(s => `
          <div class="student-option d-flex align-items-center gap-2 p-2"
               style="cursor:pointer;border-bottom:1px solid var(--border)"
               data-id="${s.id}" data-name="${escapeHtml(s.name)}" data-code="${escapeHtml(s.student_code)}">
            ${avatarHtml(s.photo, s.name)}
            <div>
              <div style="font-size:.86rem;font-weight:600">${escapeHtml(s.name)}</div>
              <small style="color:var(--text-muted)">${escapeHtml(s.student_code)} · ${escapeHtml(s.email)}</small>
            </div>
          </div>`).join('');
      }
      box.classList.remove('d-none');
      refreshIcons();

      box.querySelectorAll('.student-option').forEach(opt => {
        opt.addEventListener('click', () => {
          selectedStudent = {
            id: parseInt(opt.dataset.id, 10),
            name: opt.dataset.name,
            code: opt.dataset.code
          };
          document.getElementById('selectedStudent').innerHTML = `
            <div class="d-flex align-items-center gap-2 p-2"
                 style="background:rgba(99,102,241,.1);border-radius:11px;border:1px solid rgba(99,102,241,.3)">
              <i data-lucide="check-circle" style="width:16px;height:16px;color:var(--primary)"></i>
              <strong style="font-size:.87rem">${escapeHtml(selectedStudent.name)}</strong>
              <span class="badge-soft neutral">${escapeHtml(selectedStudent.code)}</span>
            </div>`;
          searchInput.value = selectedStudent.name;
          box.classList.add('d-none');
          refreshIcons();
        });
      });
    } catch (err) { /* silent */ }
  }, 300));

  document.addEventListener('click', (e) => {
    const box = document.getElementById('studentResults');
    if (!box.contains(e.target) && e.target.id !== 'studentSearch') box.classList.add('d-none');
  });

  document.getElementById('courseSelect').addEventListener('change', onCourseChange);
  document.getElementById('course_fee').addEventListener('input', recalcAmount);
  document.getElementById('discount').addEventListener('input', recalcAmount);

  loadEnrolments();
});

/* ---------------- LIST ---------------- */
async function loadEnrolments() {
  const body = document.getElementById('enrolmentsBody');
  body.innerHTML = `<tr><td colspan="9"><div class="skeleton"></div></td></tr>`;

  try {
    const qs = new URLSearchParams({
      search: currentSearch, status: currentStatus, page: currentPage, limit: 10
    });
    const res = await apiRequest('/enrolments?' + qs);

    document.getElementById('resultCount').textContent =
      `${res.pagination.total} enrolment${res.pagination.total !== 1 ? 's' : ''} found`;

    if (!res.data.length) {
      body.innerHTML = `<tr><td colspan="9">
        <div class="empty-state"><i data-lucide="clipboard-list"></i><p>No enrolments yet.</p></div>
      </td></tr>`;
      document.getElementById('pagination').innerHTML = '';
      refreshIcons();
      return;
    }

    body.innerHTML = res.data.map(e => `
      <tr>
        <td><span class="badge-soft neutral">${escapeHtml(e.enrolment_code)}</span></td>
        <td>
          <div style="font-weight:600">${escapeHtml(e.student_name)}</div>
          <small style="color:var(--text-muted)">${escapeHtml(e.student_code)}</small>
        </td>
        <td>
          <div>${escapeHtml(e.course_name)}</div>
          <small style="color:var(--text-muted)">${escapeHtml(e.course_code)}</small>
        </td>
        <td>${escapeHtml(e.batch_name)}</td>
        <td style="color:var(--text-muted)">${formatDate(e.enrolment_date)}</td>
        <td>
          ${e.monthly_fee > 0
            ? `<span style="font-weight:600;color:var(--primary)">${formatCurrency(e.monthly_fee)} × ${e.fee_cycle || 3}m</span>`
            : '<span style="color:var(--text-muted)">—</span>'}
        </td>
        <td style="font-weight:700">${formatCurrency(e.final_amount)}</td>
        <td>${statusBadge(e.status)}</td>
        <td class="text-end">
          <button class="btn-icon delete" onclick="deleteEnrolment(${e.id}, '${escapeHtml(e.enrolment_code)}')" title="Delete">
            <i data-lucide="trash-2"></i>
          </button>
        </td>
      </tr>`).join('');

    renderPagination('pagination', res.pagination, (p) => { currentPage = p; loadEnrolments(); });
    refreshIcons();
  } catch (err) {
    body.innerHTML = `<tr><td colspan="9"><div class="empty-state"><p>${escapeHtml(err.message)}</p></div></td></tr>`;
    toast(err.message, 'error');
  }
}

/* ---------------- OPEN MODAL ---------------- */
async function openEnrolModal() {
  selectedStudent = null;
  document.getElementById('enrolForm').reset();
  document.getElementById('monthly_fee').value = 0;
  document.getElementById('fee_cycle').value = '3';
  document.getElementById('selectedStudent').innerHTML = '';
  document.getElementById('studentSearch').value = '';
  document.getElementById('studentResults').classList.add('d-none');
  document.getElementById('enrolError').classList.add('d-none');
  document.getElementById('enrolment_date').value = new Date().toISOString().slice(0, 10);
  document.getElementById('batchSelect').innerHTML = '<option value="">Select a course first</option>';
  document.getElementById('batchSelect').disabled = true;
  document.getElementById('batchHint').textContent = '';
  document.getElementById('final_amount').value = formatCurrency(0);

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

/* ---------------- COURSE → BATCH ---------------- */
async function onCourseChange(e) {
  const courseId = e.target.value;
  const batchSel = document.getElementById('batchSelect');
  const hint = document.getElementById('batchHint');
  
  if (!courseId) {
    batchSel.innerHTML = '<option value="">Select a course first</option>';
    batchSel.disabled = true;
    hint.textContent = '';
    return;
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
      hint.textContent = 'No upcoming or ongoing batches with free seats for this course.';
      return;
    }
    batchSel.innerHTML = '<option value="">— Select a batch —</option>' +
      batches.map(b => {
        const full = b.is_full;
        return `<option value="${b.id}" ${full ? 'disabled' : ''}>
          ${escapeHtml(b.name)} (${escapeHtml(b.batch_code)}) — ${b.enrolled_count}/${b.max_students} seats
          ${full ? '· FULL' : ''}
        </option>`;
      }).join('');
    batchSel.disabled = false;
    hint.textContent = `${batches.filter(b => !b.is_full).length} batch(es) available`;
  } catch (err) {
    batchSel.innerHTML = '<option value="">Failed to load batches</option>';
    toast(err.message, 'error');
  }
}

/* ---------------- AMOUNT CALC ---------------- */
function recalcAmount() {
  const fee = parseFloat(document.getElementById('course_fee').value) || 0;
  const disc = parseFloat(document.getElementById('discount').value) || 0;
  const final = Math.max(0, fee - disc);
  document.getElementById('final_amount').value = formatCurrency(final);
}

/* ---------------- SAVE ---------------- */
async function saveEnrolment(e) {
  e.preventDefault();
  const errBox = document.getElementById('enrolError');
  errBox.classList.add('d-none');

  const batchId = document.getElementById('batchSelect').value;
  const courseId = document.getElementById('courseSelect').value;
  const enrolmentDate = document.getElementById('enrolment_date').value;
  const fee = parseFloat(document.getElementById('course_fee').value) || 0;
  const discount = parseFloat(document.getElementById('discount').value) || 0;
  const monthlyFee = parseFloat(document.getElementById('monthly_fee').value) || 0;
  const feeCycle = parseInt(document.getElementById('fee_cycle').value, 10) || 3;

  const fail = (msg) => {
    errBox.textContent = msg;
    errBox.classList.remove('d-none');
  };

  if (!selectedStudent) return fail('Please select a student.');
  if (!courseId) return fail('Please select a course.');
  if (!batchId) return fail('Please select a batch.');
  if (!enrolmentDate) return fail('Please enter an enrolment date.');

  const btn = document.getElementById('saveEnrolBtn');
  btn.disabled = true;
  btn.textContent = 'Saving…';

  try {
    const res = await apiRequest('/enrolments', {
      method: 'POST',
      body: {
        student_id: selectedStudent.id,
        course_id: parseInt(courseId, 10),
        batch_id: parseInt(batchId, 10),
        enrolment_date: enrolmentDate,
        course_fee: fee,
        discount,
        monthly_fee: monthlyFee,
        fee_cycle: feeCycle
      }
    });
    const feeMsg = res.fees_generated > 0 ? ` · ${res.fees_generated} invoice(s) generated` : '';
    toast(`Enrolment ${res.enrolment_code} created${feeMsg}`);
    enrolModal.hide();
    loadEnrolments();
  } catch (err) {
    fail(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Save Enrolment';
  }
}

/* ---------------- DELETE ---------------- */
async function deleteEnrolment(id, code) {
  const ok = await confirmDialog({
    title: 'Delete enrolment?',
    message: `Enrolment "${code}" will be permanently deleted and a seat will be freed.`,
    confirmText: 'Delete'
  });
  if (!ok) return;

  try {
    await apiRequest(`/enrolments/${id}`, { method: 'DELETE' });
    toast('Enrolment deleted successfully');
    loadEnrolments();
  } catch (err) { toast(err.message, 'error'); }
}
