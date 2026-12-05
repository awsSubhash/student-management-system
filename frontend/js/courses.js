let courseModal;
let currentPage = 1, currentSearch = '', currentStatus = '', editingId = null;

document.addEventListener('DOMContentLoaded', () => {
  buildLayout({
    active: 'courses.html',
    title: 'Courses',
    subtitle: 'Manage the courses your institute offers'
  });

  courseModal = new bootstrap.Modal(document.getElementById('courseModal'));

  document.getElementById('searchInput').addEventListener('input', debounce((e) => {
    currentSearch = e.target.value.trim();
    currentPage = 1;
    loadCourses();
  }, 350));

  document.getElementById('statusFilter').addEventListener('change', (e) => {
    currentStatus = e.target.value;
    currentPage = 1;
    loadCourses();
  });

  document.getElementById('addCourseBtn').addEventListener('click', () => openCourseModal());
  document.getElementById('courseForm').addEventListener('submit', saveCourse);

  loadCourses();
});

async function loadCourses() {
  const body = document.getElementById('coursesBody');
  body.innerHTML = `<tr><td colspan="9"><div class="skeleton"></div></td></tr>`;

  try {
    const qs = new URLSearchParams({
      search: currentSearch, status: currentStatus, page: currentPage, limit: 10
    });
    const res = await apiRequest('/courses?' + qs);

    document.getElementById('resultCount').textContent =
      `${res.pagination.total} course${res.pagination.total !== 1 ? 's' : ''} found`;

    if (!res.data.length) {
      body.innerHTML = `<tr><td colspan="9">
        <div class="empty-state"><i data-lucide="book-open"></i><p>No courses found.</p></div>
      </td></tr>`;
      document.getElementById('pagination').innerHTML = '';
      refreshIcons();
      return;
    }

    body.innerHTML = res.data.map(c => `
      <tr>
        <td>
          <div style="font-weight:600">${escapeHtml(c.name)}</div>
          <small style="color:var(--text-muted)">${escapeHtml((c.description || '').slice(0, 30))}${(c.description || '').length > 30 ? '…' : ''}</small>
        </td>
        <td><span class="badge-soft neutral">${escapeHtml(c.course_code)}</span></td>
        <td>${escapeHtml(c.grade || '—')}</td>
        <td>${escapeHtml(c.board || '—')}</td>
        <td>${escapeHtml(c.subject || '—')}</td>
        <td style="font-weight:700">${formatCurrency(c.monthly_fee)}</td>
        <td>${c.batch_count}</td>
        <td>${statusBadge(c.status)}</td>
        <td class="text-end">
          <button class="btn-icon edit" onclick="editCourse(${c.id})" title="Edit"><i data-lucide="pencil"></i></button>
          <button class="btn-icon delete" onclick="deleteCourse(${c.id}, '${escapeHtml(c.name).replace(/'/g, "\\'")}')" title="Delete"><i data-lucide="trash-2"></i></button>
        </td>
      </tr>`).join('');

    renderPagination('pagination', res.pagination, (p) => { currentPage = p; loadCourses(); });
    refreshIcons();
  } catch (err) {
    body.innerHTML = `<tr><td colspan="9"><div class="empty-state"><p>${escapeHtml(err.message)}</p></div></td></tr>`;
    toast(err.message, 'error');
  }
}

function openCourseModal(course = null) {
  editingId = course ? course.id : null;
  document.getElementById('courseForm').reset();
  document.getElementById('courseModalTitle').textContent = course ? 'Edit Course' : 'Add Course';
  document.getElementById('courseId').value = course ? course.id : '';

  if (course) {
    ['course_code', 'name', 'grade', 'board', 'subject', 'monthly_fee', 'description', 'status'].forEach(f => {
      const el = document.getElementById(f);
      if (el) el.value = course[f] ?? '';
    });
  } else {
    document.getElementById('status').value = 'Active';
  }
  courseModal.show();
}

async function editCourse(id) {
  try {
    const c = await apiRequest(`/courses/${id}`);
    openCourseModal(c);
  } catch (err) { toast(err.message, 'error'); }
}

async function saveCourse(e) {
  e.preventDefault();
  const btn = document.getElementById('saveCourseBtn');
  btn.disabled = true; btn.textContent = 'Saving…';

  const payload = {
    course_code: document.getElementById('course_code').value.trim(),
    name: document.getElementById('name').value.trim(),
    grade: document.getElementById('grade').value.trim(),
    board: document.getElementById('board').value,
    subject: document.getElementById('subject').value.trim(),
    monthly_fee: parseFloat(document.getElementById('monthly_fee').value) || 0,
    description: document.getElementById('description').value.trim(),
    status: document.getElementById('status').value
  };

  try {
    if (editingId) {
      await apiRequest(`/courses/${editingId}`, { method: 'PUT', body: payload });
      toast('Course updated successfully');
    } else {
      await apiRequest('/courses', { method: 'POST', body: payload });
      toast('Course created successfully');
    }
    courseModal.hide();
    loadCourses();
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Save Course';
  }
}

async function deleteCourse(id, name) {
  const ok = await confirmDialog({
    title: 'Delete course?',
    message: `"${name}" will be permanently deleted. Courses with linked batches cannot be deleted.`,
    confirmText: 'Delete'
  });
  if (!ok) return;

  try {
    await apiRequest(`/courses/${id}`, { method: 'DELETE' });
    toast('Course deleted successfully');
    loadCourses();
  } catch (err) { toast(err.message, 'error'); }
}
