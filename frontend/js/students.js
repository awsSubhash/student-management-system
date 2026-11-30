/* ============================================================
   Students module — list, create, edit, delete
   Create → redirect to profile page (auto-open enrolment)
   Click row → open profile page
   ============================================================ */

let studentModal;
let currentPage = 1;
let currentSearch = '';
let currentStatus = '';
let editingId = null;

document.addEventListener('DOMContentLoaded', () => {
  buildLayout({
    active: 'students.html',
    title: 'Students',
    subtitle: 'Manage student records and profiles'
  });

  studentModal = new bootstrap.Modal(document.getElementById('studentModal'));

  document.getElementById('searchInput').addEventListener('input', debounce((e) => {
    currentSearch = e.target.value.trim();
    currentPage = 1;
    loadStudents();
  }, 350));

  document.getElementById('statusFilter').addEventListener('change', (e) => {
    currentStatus = e.target.value;
    currentPage = 1;
    loadStudents();
  });

  document.getElementById('addStudentBtn').addEventListener('click', () => openStudentModal());
  document.getElementById('studentForm').addEventListener('submit', saveStudent);
  document.getElementById('photo').addEventListener('change', previewPhoto);

  loadStudents();
});

/* ---------------- LOAD LIST ---------------- */
async function loadStudents() {
  const body = document.getElementById('studentsBody');
  body.innerHTML = `<tr><td colspan="8"><div class="skeleton"></div></td></tr>`;

  try {
    const qs = new URLSearchParams({
      search: currentSearch, status: currentStatus,
      page: currentPage, limit: 10
    });
    const res = await apiRequest('/students?' + qs);

    document.getElementById('resultCount').textContent =
      `${res.pagination.total} student${res.pagination.total !== 1 ? 's' : ''} found`;

    if (!res.data.length) {
      body.innerHTML = `<tr><td colspan="8">
        <div class="empty-state">
          <i data-lucide="users"></i>
          <p>No students found. Click "Add Student" to create one.</p>
        </div></td></tr>`;
      document.getElementById('pagination').innerHTML = '';
      refreshIcons();
      return;
    }

    body.innerHTML = res.data.map(s => `
      <tr data-id="${s.id}" class="student-row" style="cursor:pointer">
        <td>
          <div class="d-flex align-items-center gap-2">
            ${avatarHtml(s.photo, s.name)}
            <div>
              <div style="font-weight:600">${escapeHtml(s.name)}</div>
              <small style="color:var(--text-muted)">${escapeHtml(s.email)}</small>
            </div>
          </div>
        </td>
        <td>
          <span class="badge-soft neutral">${escapeHtml(s.student_code)}</span>
          ${!s.parent_mobile ? `
            <i data-lucide="alert-triangle" title="No parent WhatsApp number — notifications will be skipped"
               style="width:14px;height:14px;color:var(--warning);vertical-align:-2px;margin-left:4px"></i>
          ` : ''}
        </td>
        <td>${escapeHtml(s.gender)}</td>
        <td>${escapeHtml(s.mobile)}</td>
        <td>${escapeHtml(s.qualification || '—')}</td>
        <td style="color:var(--text-muted)">${formatDate(s.registration_date)}</td>
        <td>${statusBadge(s.status)}</td>
        <td class="text-end" onclick="event.stopPropagation()">
          <button class="btn-icon view" title="Open Profile"
                  onclick="window.location.href='student-view.html?id=${s.id}'">
            <i data-lucide="eye"></i>
          </button>
          <button class="btn-icon edit" title="Edit"
                  onclick="editStudent(${s.id})">
            <i data-lucide="pencil"></i>
          </button>
          <button class="btn-icon delete" title="Delete"
                  onclick="deleteStudent(${s.id}, '${escapeHtml(s.name).replace(/'/g, "\\'")}')">
            <i data-lucide="trash-2"></i>
          </button>
        </td>
      </tr>`).join('');

    body.querySelectorAll('.student-row').forEach(row => {
      row.addEventListener('click', () => {
        window.location.href = `student-view.html?id=${row.dataset.id}`;
      });
    });

    renderPagination('pagination', res.pagination, (p) => { currentPage = p; loadStudents(); });
    refreshIcons();
  } catch (err) {
    body.innerHTML = `<tr><td colspan="8"><div class="empty-state"><p>${escapeHtml(err.message)}</p></div></td></tr>`;
    toast(err.message, 'error');
  }
}

/* ---------------- FORM (CREATE / EDIT) ---------------- */
function previewPhoto(e) {
  const file = e.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  document.getElementById('photoPreview').outerHTML =
    `<img src="${url}" id="photoPreview" class="avatar avatar-lg" style="object-fit:cover">`;
}

function openStudentModal(student = null) {
  editingId = student ? student.id : null;
  const form = document.getElementById('studentForm');
  form.reset();

  document.getElementById('studentModalTitle').textContent = student ? 'Edit Student' : 'Add Student';

  const wrap = document.getElementById('photoPreviewWrap');
  wrap.innerHTML = student
    ? avatarHtml(student.photo, student.name, 'avatar-lg').replace('class="avatar avatar-lg"', 'class="avatar avatar-lg" id="photoPreview"')
    : `<div class="avatar avatar-lg" id="photoPreview">?</div>`;

  if (student) {
    document.getElementById('studentId').value = student.id;
    ['name', 'email', 'gender', 'dob', 'mobile', 'qualification',
     'parent_name', 'parent_mobile',
     'registration_date', 'address', 'status'].forEach(f => {
      const el = document.getElementById(f);
      if (el) el.value = student[f] || '';
    });
  } else {
    document.getElementById('registration_date').value = new Date().toISOString().slice(0, 10);
    document.getElementById('status').value = 'Active';
  }

  studentModal.show();
}

async function editStudent(id) {
  try {
    const s = await apiRequest(`/students/${id}`);
    openStudentModal(s);
  } catch (err) { toast(err.message, 'error'); }
}

async function saveStudent(e) {
  e.preventDefault();
  const btn = document.getElementById('saveStudentBtn');
  btn.disabled = true;
  btn.textContent = 'Saving…';

  const fd = new FormData();
  ['name', 'email', 'gender', 'dob', 'mobile',
   'qualification', 'parent_name', 'parent_mobile',
   'registration_date', 'address', 'status'].forEach(f => {
    const el = document.getElementById(f);
    if (el) fd.append(f, el.value.trim());
  });
  const photo = document.getElementById('photo').files[0];
  if (photo) fd.append('photo', photo);

  try {
    if (editingId) {
      await apiRequest(`/students/${editingId}`, { method: 'PUT', body: fd });
      toast('Student updated successfully');
      studentModal.hide();
      loadStudents();
    } else {
      const created = await apiRequest('/students', { method: 'POST', body: fd });
      toast('Student created successfully');
      studentModal.hide();
      window.location.href = `student-view.html?id=${created.id}&new=1`;
    }
  } catch (err) {
    toast(err.message, 'error');
    btn.disabled = false;
    btn.textContent = 'Save Student';
  }
}

/* ---------------- DELETE ---------------- */
async function deleteStudent(id, name) {
  const ok = await confirmDialog({
    title: 'Delete student?',
    message: `"${name}" and all their enrolments will be permanently deleted.`,
    confirmText: 'Delete'
  });
  if (!ok) return;

  try {
    await apiRequest(`/students/${id}`, { method: 'DELETE' });
    toast('Student deleted successfully');
    loadStudents();
  } catch (err) { toast(err.message, 'error'); }
}
