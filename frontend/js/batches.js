let batchModal, batchStudentsModal;
let currentPage = 1, currentSearch = '', currentStatus = '', currentCourse = '', editingId = null;
let allCourses = [];

document.addEventListener('DOMContentLoaded', () => {
  buildLayout({
    active: 'batches.html',
    title: 'Batches',
    subtitle: 'Organise courses into scheduled batches'
  });

  batchModal = new bootstrap.Modal(document.getElementById('batchModal'));
  batchStudentsModal = new bootstrap.Modal(document.getElementById('batchStudentsModal'));

  document.getElementById('searchInput').addEventListener('input', debounce((e) => {
    currentSearch = e.target.value.trim(); currentPage = 1; loadBatches();
  }, 350));

  document.getElementById('statusFilter').addEventListener('change', (e) => {
    currentStatus = e.target.value; currentPage = 1; loadBatches();
  });

  document.getElementById('courseFilter').addEventListener('change', (e) => {
    currentCourse = e.target.value; currentPage = 1; loadBatches();
  });

  document.getElementById('addBatchBtn').addEventListener('click', () => openBatchModal());
  document.getElementById('batchForm').addEventListener('submit', saveBatch);

  init();
});

async function init() {
  try {
    allCourses = await apiRequest('/courses/active');

    // filter dropdown
    const filter = document.getElementById('courseFilter');
    filter.innerHTML = '<option value="">All Courses</option>' +
      allCourses.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

    // form dropdown
    const sel = document.getElementById('course_id');
    sel.innerHTML = '<option value="">Select Course</option>' +
      allCourses.map(c => `<option value="${c.id}">${escapeHtml(c.course_code)} — ${escapeHtml(c.name)}</option>`).join('');

    loadBatches();
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function loadBatches() {
  const body = document.getElementById('batchesBody');
  body.innerHTML = `<tr><td colspan="7"><div class="skeleton"></div></td></tr>`;

  try {
    const qs = new URLSearchParams({
      search: currentSearch, status: currentStatus,
      course_id: currentCourse, page: currentPage, limit: 10
    });
    const res = await apiRequest('/batches?' + qs);

    document.getElementById('resultCount').textContent =
      `${res.pagination.total} batch${res.pagination.total !== 1 ? 'es' : ''} found`;

    if (!res.data.length) {
      body.innerHTML = `<tr><td colspan="7">
        <div class="empty-state"><i data-lucide="layers"></i><p>No batches found.</p></div>
      </td></tr>`;
      document.getElementById('pagination').innerHTML = '';
      refreshIcons();
      return;
    }

    body.innerHTML = res.data.map(b => `
      <tr>
        <td>
          <div style="font-weight:600">${escapeHtml(b.name)}</div>
          <small style="color:var(--text-muted)">${escapeHtml(b.batch_code)}</small>
        </td>
        <td>
          <div>${escapeHtml(b.course_name)}</div>
          <small style="color:var(--text-muted)">${escapeHtml(b.course_code)}</small>
        </td>
        <td style="font-size:.82rem;color:var(--text-muted)">
          ${formatDate(b.start_date)}<br>to ${formatDate(b.end_date)}
        </td>
        <td style="font-size:.82rem">${formatTime(b.start_time)} – ${formatTime(b.end_time)}</td>
        <td>
          <div style="font-weight:600">${b.enrolled_count} / ${b.max_students}</div>
          <div style="height:4px;border-radius:4px;background:var(--border);margin-top:4px;overflow:hidden">
            <div style="height:100%;width:${Math.min(100, (b.enrolled_count / b.max_students) * 100)}%;
                        background:var(--gradient);border-radius:4px"></div>
          </div>
        </td>
        <td>${statusBadge(b.status)}</td>
        <td class="text-end">
          <button class="btn-icon view" onclick="viewBatchStudents(${b.id}, '${escapeHtml(b.name).replace(/'/g, "\\'")}')" title="Students"><i data-lucide="users"></i></button>
          <button class="btn-icon edit" onclick="editBatch(${b.id})" title="Edit"><i data-lucide="pencil"></i></button>
          <button class="btn-icon delete" onclick="deleteBatch(${b.id}, '${escapeHtml(b.name).replace(/'/g, "\\'")}')" title="Delete"><i data-lucide="trash-2"></i></button>
        </td>
      </tr>`).join('');

    renderPagination('pagination', res.pagination, (p) => { currentPage = p; loadBatches(); });
    refreshIcons();
  } catch (err) {
    body.innerHTML = `<tr><td colspan="7"><div class="empty-state"><p>${escapeHtml(err.message)}</p></div></td></tr>`;
    toast(err.message, 'error');
  }
}

function openBatchModal(batch = null) {
  editingId = batch ? batch.id : null;
  document.getElementById('batchForm').reset();
  document.getElementById('batchModalTitle').textContent = batch ? 'Edit Batch' : 'Create Batch';
  document.getElementById('batchId').value = batch ? batch.id : '';

  if (batch) {
    document.getElementById('name').value = batch.name;
    document.getElementById('course_id').value = batch.course_id;
    document.getElementById('start_date').value = batch.start_date;
    document.getElementById('end_date').value = batch.end_date;
    document.getElementById('start_time').value = (batch.start_time || '').slice(0, 5);
    document.getElementById('end_time').value = (batch.end_time || '').slice(0, 5);
    document.getElementById('max_students').value = batch.max_students;
    document.getElementById('status').value = batch.status;
  } else {
    const today = new Date().toISOString().slice(0, 10);
    document.getElementById('start_date').value = today;
    document.getElementById('status').value = 'Upcoming';
    document.getElementById('max_students').value = 30;
  }
  batchModal.show();
}

async function editBatch(id) {
  try {
    const b = await apiRequest(`/batches/${id}`);
    openBatchModal(b);
  } catch (err) { toast(err.message, 'error'); }
}

async function saveBatch(e) {
  e.preventDefault();
  const btn = document.getElementById('saveBatchBtn');
  btn.disabled = true; btn.textContent = 'Saving…';

  const payload = {
    name: document.getElementById('name').value.trim(),
    course_id: parseInt(document.getElementById('course_id').value, 10),
    start_date: document.getElementById('start_date').value,
    end_date: document.getElementById('end_date').value,
    start_time: document.getElementById('start_time').value,
    end_time: document.getElementById('end_time').value,
    max_students: parseInt(document.getElementById('max_students').value, 10),
    status: document.getElementById('status').value
  };

  try {
    if (editingId) {
      await apiRequest(`/batches/${editingId}`, { method: 'PUT', body: payload });
      toast('Batch updated successfully');
    } else {
      await apiRequest('/batches', { method: 'POST', body: payload });
      toast('Batch created successfully');
    }
    batchModal.hide();
    loadBatches();
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Save Batch';
  }
}

async function deleteBatch(id, name) {
  const ok = await confirmDialog({
    title: 'Delete batch?',
    message: `"${name}" will be permanently deleted. Batches with enrolments cannot be deleted.`,
    confirmText: 'Delete'
  });
  if (!ok) return;

  try {
    await apiRequest(`/batches/${id}`, { method: 'DELETE' });
    toast('Batch deleted successfully');
    loadBatches();
  } catch (err) { toast(err.message, 'error'); }
}

async function viewBatchStudents(id, name) {
  document.getElementById('batchStudentsTitle').textContent = `Students · ${name}`;
  const body = document.getElementById('batchStudentsBody');
  body.innerHTML = `<div class="skeleton mb-2"></div><div class="skeleton"></div>`;
  batchStudentsModal.show();

  try {
    const rows = await apiRequest(`/batches/${id}/students`);
    if (!rows.length) {
      body.innerHTML = `<div class="empty-state"><i data-lucide="users"></i><p>No students enrolled in this batch yet.</p></div>`;
      refreshIcons();
      return;
    }
    body.innerHTML = `
      <div class="table-responsive">
        <table class="table">
          <thead><tr><th>Student</th><th>Code</th><th>Enrolment</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                <td>
                  <div class="d-flex align-items-center gap-2">
                    ${avatarHtml(r.photo, r.name)}
                    <div>
                      <div style="font-weight:600">${escapeHtml(r.name)}</div>
                      <small style="color:var(--text-muted)">${escapeHtml(r.email)}</small>
                    </div>
                  </div>
                </td>
                <td><span class="badge-soft neutral">${escapeHtml(r.student_code)}</span></td>
                <td>${formatDate(r.enrolment_date)}</td>
                <td style="font-weight:600">${formatCurrency(r.final_amount)}</td>
                <td>${statusBadge(r.enrolment_status)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    refreshIcons();
  } catch (err) {
    body.innerHTML = `<p class="text-danger">${escapeHtml(err.message)}</p>`;
  }
}
