/* ============================================================
   Students module — list, create, edit, delete, bulk import
   ============================================================ */

let studentModal;
let bulkModal;
let currentPage = 1;
let currentSearch = '';
let currentStatus = '';
let editingId = null;

/* Bulk import state */
let bulkParsedRows = [];
let bulkValidRows = [];

/* Canonical field names for the CSV template */
const BULK_HEADERS = [
  'name', 'email', 'gender', 'dob', 'mobile',
  'grade', 'board', 'subjects', 'blood_group',
  'address', 'society_name',
  'mother_name', 'mother_mobile',
  'parent_name', 'parent_mobile',
  'registration_date', 'status'
];

/* Aliases so "Full Name", "Date of Birth", etc. map correctly */
const HEADER_ALIASES = {
  name: ['name', 'full name', 'student name', 'student'],
  email: ['email', 'email address', 'e-mail'],
  gender: ['gender', 'sex'],
  dob: ['dob', 'date of birth', 'birthdate', 'birthday'],
  mobile: ['mobile', 'mobile number', 'phone', 'phone number', 'contact'],
  grade: ['grade', 'class', 'qualification'],
  board: ['board', 'education board'],
  subjects: ['subjects', 'subject'],
  blood_group: ['blood group', 'bloodgroup', 'blood'],
  address: ['address', 'street address'],
  society_name: ['society name', 'society', 'society_name'],
  mother_name: ["mother name", "mother's name", 'mother'],
  mother_mobile: ["mother mobile", "mother's mobile", 'mother mobile number', 'mother contact', 'mother phone', 'mother whatsapp'],
  parent_name: ['parent name', "parent's name", 'guardian', 'guardian name', 'father name', 'father'],
  parent_mobile: [
    'parent mobile', 'parent mobile number', 'guardian mobile', 
    'whatsapp', 'whatsapp number', 'parent whatsapp', 
    'father mobile', 'father mobile number', 'father contact', 'father phone',
    'parent contact', 'guardian contact', 'parent phone', 'guardian phone'
  ],
  registration_date: ['registration date', 'registration_date', 'joined', 'join date'],
  status: ['status', 'student status']
};

document.addEventListener('DOMContentLoaded', () => {
  buildLayout({
    active: 'students.html',
    title: 'Students',
    subtitle: 'Manage student records and profiles'
  });

  studentModal = new bootstrap.Modal(document.getElementById('studentModal'));
  bulkModal = new bootstrap.Modal(document.getElementById('bulkImportModal'));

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

  /* ---- Bulk import wiring ---- */
  document.getElementById('bulkImportBtn').addEventListener('click', openBulkModal);
  document.getElementById('downloadTemplateBtn').addEventListener('click', downloadCSVTemplate);
  document.getElementById('bulkFile').addEventListener('change', onBulkFileChange);
  document.getElementById('parseBtn').addEventListener('click', previewBulkData);
  document.getElementById('backToStep1Btn').addEventListener('click', () => showBulkStep(1));
  document.getElementById('importBtn').addEventListener('click', submitBulkImport);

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
          <p>No students found. Click "Add Student" or "Bulk Import" to get started.</p>
        </div></td></tr>`;
      document.getElementById('pagination').innerHTML = '';
      refreshIcons();
      return;
    }

    // Notice the Warning Icon (alert-triangle) has been removed from the Code column.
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
        </td>
        <td>${escapeHtml(s.gender)}</td>
        <td>${escapeHtml(s.mobile)}</td>
        <td>${escapeHtml(s.grade || s.qualification || '—')}</td>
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
    [
      'name', 'email', 'gender', 'dob', 'mobile',
      'grade', 'board', 'subjects', 'blood_group',
      'address', 'society_name',
      'mother_name', 'mother_mobile',
      'parent_name', 'parent_mobile',
      'registration_date', 'status'
    ].forEach(f => {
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
  [
    'name', 'email', 'gender', 'dob', 'mobile',
    'grade', 'board', 'subjects', 'blood_group',
    'address', 'society_name',
    'mother_name', 'mother_mobile',
    'parent_name', 'parent_mobile',
    'registration_date', 'status'
  ].forEach(f => {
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

/* ============================================================
   BULK IMPORT
   ============================================================ */

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += c;
      }
    } else {
      if (c === '"') inQuotes = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.some(f => f !== '')) rows.push(row);
        row = [];
      } else {
        field += c;
      }
    }
  }
  if (field !== '' || row.length) {
    row.push(field);
    if (row.some(f => f !== '')) rows.push(row);
  }
  return rows;
}

function mapHeaders(headerRow) {
  const map = {};
  headerRow.forEach((raw, idx) => {
    const h = String(raw || '').trim().toLowerCase();
    for (const [canonical, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(h)) { map[idx] = canonical; return; }
    }
  });
  return map;
}

function validateRow(row) {
  const errors = [];
  if (!row.name) errors.push('Name required');
  if (!row.email) errors.push('Email required');
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) errors.push('Invalid email');
  if (!['Male', 'Female', 'Other'].includes(row.gender))
    errors.push('Gender must be Male/Female/Other');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.dob || ''))
    errors.push('DOB must be YYYY-MM-DD');
  if (!/^[0-9+\-\s()]{7,20}$/.test(row.mobile || ''))
    errors.push('Mobile invalid');
  if (row.parent_mobile && !/^[0-9+\-\s()]{7,20}$/.test(row.parent_mobile))
    errors.push('Parent mobile invalid');
  if (row.mother_mobile && !/^[0-9+\-\s()]{7,20}$/.test(row.mother_mobile))
    errors.push('Mother mobile invalid');
  return errors;
}

function downloadCSVTemplate() {
  const sample = [
    'Priya Sharma',
    'priya@example.com',
    'Female',
    '2010-05-15',
    '9876543210',
    '8th',
    'CBSE',
    '"Maths, Science, English"',
    'O+',
    '"12 MG Road"',
    'Green Valley Society',
    'Sunita Sharma',
    '9876543211',
    'Ramesh Sharma',
    '9876543210',
    '2025-11-01',
    'Active'
  ];
  const csv = BULK_HEADERS.join(',') + '\n' + sample.join(',') + '\n';
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'students-bulk-import-template.csv';
  a.click();
  URL.revokeObjectURL(url);
}

function openBulkModal() {
  bulkParsedRows = [];
  bulkValidRows = [];
  document.getElementById('bulkFile').value = '';
  document.getElementById('bulkPaste').value = '';
  document.getElementById('bulkError').classList.add('d-none');
  document.getElementById('bulkImportError').classList.add('d-none');
  showBulkStep(1);
  bulkModal.show();
  refreshIcons();
}

function showBulkStep(n) {
  document.getElementById('bulkStep1').classList.toggle('d-none', n !== 1);
  document.getElementById('bulkStep2').classList.toggle('d-none', n !== 2);
  document.getElementById('bulkStep3').classList.toggle('d-none', n !== 3);
}

function onBulkFileChange(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    document.getElementById('bulkPaste').value = ev.target.result;
  };
  reader.readAsText(file);
}

function previewBulkData() {
  const errBox = document.getElementById('bulkError');
  errBox.classList.add('d-none');

  const raw = document.getElementById('bulkPaste').value.trim();
  if (!raw) {
    errBox.textContent = 'Please upload a CSV file or paste CSV data.';
    errBox.classList.remove('d-none');
    return;
  }

  const rows = parseCSV(raw);
  if (rows.length < 2) {
    errBox.textContent = 'CSV must contain a header row and at least one data row.';
    errBox.classList.remove('d-none');
    return;
  }

  const headerMap = mapHeaders(rows[0]);
  const mappedKeys = Object.values(headerMap);
  const required = ['name', 'email', 'gender', 'dob', 'mobile'];
  const missing = required.filter(f => !mappedKeys.includes(f));
  if (missing.length) {
    errBox.textContent =
      `Missing required column(s): ${missing.join(', ')}. ` +
      `Your header row: ${rows[0].join(', ')}.`;
    errBox.classList.remove('d-none');
    return;
  }

  bulkParsedRows = rows.slice(1).map((cells, i) => {
    const row = { _rowNum: i + 2 };
    Object.entries(headerMap).forEach(([idx, key]) => {
      row[key] = (cells[idx] || '').trim();
    });
    row._errors = validateRow(row);
    return row;
  }).filter(r => Object.keys(r).length > 2);

  if (!bulkParsedRows.length) {
    errBox.textContent = 'No data rows found.';
    errBox.classList.remove('d-none');
    return;
  }

  bulkValidRows = bulkParsedRows.filter(r => r._errors.length === 0);

  document.getElementById('bulkValidCount').textContent =
    `${bulkValidRows.length} valid`;
  document.getElementById('bulkInvalidCount').textContent =
    `${bulkParsedRows.length - bulkValidRows.length} invalid`;

  document.getElementById('bulkPreviewBody').innerHTML = bulkParsedRows.map(r => {
    const ok = r._errors.length === 0;
    return `
      <tr>
        <td>${r._rowNum}</td>
        <td>${escapeHtml(r.name || '—')}</td>
        <td>${escapeHtml(r.email || '—')}</td>
        <td>${escapeHtml(r.gender || '—')}</td>
        <td>${escapeHtml(r.dob || '—')}</td>
        <td>${escapeHtml(r.mobile || '—')}</td>
        <td>
          ${ok
            ? '<span class="badge-soft success">Ready</span>'
            : `<span class="badge-soft danger" title="${escapeHtml(r._errors.join('; '))}">${escapeHtml(r._errors[0])}</span>`}
        </td>
      </tr>`;
  }).join('');

  showBulkStep(2);
  refreshIcons();
}

async function submitBulkImport() {
  const errBox = document.getElementById('bulkImportError');
  errBox.classList.add('d-none');

  if (!bulkValidRows.length) {
    errBox.textContent = 'There are no valid rows to import. Fix the errors and try again.';
    errBox.classList.remove('d-none');
    return;
  }

  const btn = document.getElementById('importBtn');
  const originalLabel = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `Importing ${bulkValidRows.length} students…`;

  const payload = bulkValidRows.map(r => {
    const copy = { ...r };
    delete copy._rowNum;
    delete copy._errors;
    return copy;
  });

  try {
    const res = await apiRequest('/students/bulk-import', {
      method: 'POST',
      body: { students: payload }
    });
    renderBulkResults(res);
    loadStudents();
  } catch (err) {
    errBox.textContent = err.message;
    errBox.classList.remove('d-none');
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalLabel;
    refreshIcons();
  }
}

function renderBulkResults(res) {
  const icon = document.getElementById('bulkResultIcon');
  const title = document.getElementById('bulkResultTitle');
  const subtitle = document.getElementById('bulkResultSubtitle');

  if (res.failed === 0) {
    icon.innerHTML = '<i data-lucide="check-circle" style="width:60px;height:60px;color:var(--success)"></i>';
    title.textContent = 'All students imported successfully';
    title.style.color = 'var(--success)';
  } else if (res.created === 0) {
    icon.innerHTML = '<i data-lucide="x-circle" style="width:60px;height:60px;color:var(--danger)"></i>';
    title.textContent = 'No students imported';
    title.style.color = 'var(--danger)';
  } else {
    icon.innerHTML = '<i data-lucide="alert-circle" style="width:60px;height:60px;color:var(--warning)"></i>';
    title.textContent = 'Partially imported';
    title.style.color = 'var(--warning)';
  }

  subtitle.textContent =
    `${res.created} created · ${res.failed} failed · ${res.total} total`;

  document.getElementById('bulkResultsBody').innerHTML = res.results.map(r => `
    <tr>
      <td>${r.row}</td>
      <td>
        <div>${escapeHtml(r.name || '—')}</div>
        ${r.email ? `<small style="color:var(--text-muted)">${escapeHtml(r.email)}</small>` : ''}
      </td>
      <td>
        ${r.ok
          ? '<span class="badge-soft success">Created</span>'
          : '<span class="badge-soft danger">Failed</span>'}
      </td>
      <td>
        ${r.ok
          ? `<span class="badge-soft neutral">${escapeHtml(r.student_code)}</span>`
          : `<span style="color:var(--danger);font-size:.78rem">${escapeHtml(r.error || '')}</span>`}
      </td>
    </tr>`).join('');

  showBulkStep(3);
  refreshIcons();
}
