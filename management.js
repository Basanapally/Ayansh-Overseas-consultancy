'use strict';

/* AOC management dashboard.
   Uses Supabase Auth + REST with the publishable key only.
   Real access control is Row Level Security in
   supabase/aoc-management-access.sql — never add a secret/service-role key. */
const SUPABASE_URL = 'https://bfgeicjxvgstiuvsvqlo.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_OuGF74K2AIkRyBJaEgfSwg_KWRSEJpl';
const SESSION_KEY = 'aoc_management_session_v1';
const Logic = window.AocManagementLogic;

const state = {
  session: null,
  staff: null,
  students: [],
  selectedId: null,
  staffRows: [],
  originalStaffEmails: [],
  leads: []
};

const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function message(id, text, kind = 'info') {
  const box = $(id);
  box.innerHTML = text ? `<div class="notice notice-${kind}" role="status">${esc(text)}</div>` : '';
}

function friendlyError(error) {
  const text = String(error?.message || error || 'Something went wrong.');
  if (/invalid login credentials/i.test(text)) return 'Email or password is wrong. Use Forgot password if needed.';
  if (/email not confirmed/i.test(text)) return 'Please confirm your email from your inbox first, then login.';
  if (/user already registered/i.test(text)) return 'Account already exists. Login or use Forgot password.';
  if (/rate limit/i.test(text)) return 'Too many emails sent. Please wait and try again.';
  return text;
}

function saveSession(session) {
  state.session = session;
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

function loadSession() {
  try { state.session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
  catch { state.session = null; }
  return state.session;
}

async function api(path, options = {}, useAuth = true) {
  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };
  if (useAuth && state.session?.access_token) {
    headers.Authorization = `Bearer ${state.session.access_token}`;
  }
  let response = await fetch(`${SUPABASE_URL}${path}`, { ...options, headers });
  if (response.status === 401 && useAuth && state.session?.refresh_token && !options._retried) {
    const refreshed = await refreshSession();
    if (refreshed) return api(path, { ...options, _retried: true }, useAuth);
  }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) {
    throw new Error(data?.msg || data?.message || data?.error_description || data?.error || `Request failed (${response.status})`);
  }
  return data;
}

async function refreshSession() {
  try {
    const data = await api('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: state.session.refresh_token })
    }, false);
    saveSession(normalizeSession(data));
    return true;
  } catch {
    saveSession(null);
    return false;
  }
}

function normalizeSession(data) {
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
    user: data.user || state.session?.user || null
  };
}

function sessionEmail() {
  return Logic.normalizeEmail(state.session?.user?.email || state.staff?.email || '');
}

function show(view) {
  ['authView', 'blockedView', 'dashboardView'].forEach((id) => $(id).classList.toggle('hidden', id !== view));
  $('userBox').classList.toggle('hidden', view === 'authView');
}

async function checkStaffAccess() {
  const email = sessionEmail();
  if (!email) throw new Error('Login session has no email. Please login again.');
  const rows = await api(`/rest/v1/staff_users?select=email,role,active&email=eq.${encodeURIComponent(email)}`);
  state.staff = Array.isArray(rows) ? rows[0] : null;
  $('ownEmail').textContent = email;
  if (!Logic.canAccessDashboard(state.staff)) {
    $('roleBadge').textContent = 'Not approved';
    $('blockedEmail').textContent = email;
    show('blockedView');
    return false;
  }
  $('roleBadge').textContent = state.staff.role === 'boss' ? 'Boss login' : 'Staff login';
  $('accessCard').classList.toggle('hidden', !Logic.canManageAccess(state.staff));
  $('accessTabBtn').classList.toggle('hidden', !Logic.canManageAccess(state.staff));
  show('dashboardView');
  await loadDashboard();
  if (Logic.canManageAccess(state.staff)) await loadStaffRows();
  return true;
}

async function loadDashboard() {
  message('dashMessage', 'Loading students…');
  const [profiles, applications, documents] = await Promise.all([
    api('/rest/v1/profiles?select=*&order=full_name.asc'),
    api('/rest/v1/applications?select=*&order=created_at.desc'),
    api('/rest/v1/documents?select=*&order=created_at.desc')
  ]);
  state.students = Logic.buildStudents(profiles || [], applications || [], documents || []);
  if (!state.students.some((s) => s.profile.id === state.selectedId)) {
    state.selectedId = state.students[0]?.profile.id || null;
  }
  renderStats();
  renderStudents(); renderDocuments(); renderReports();
  loadLeads();
  renderDetail();
  message('dashMessage', '');
}

function renderStats() {
  const sl=$('statLeads'); if(sl) sl.textContent=(state.leads||[]).length;
  $('statStudents').textContent = state.students.length;
  $('statDocsNeeded').textContent = state.students.filter((s) => s.status === 'documents_needed' || s.missing.length).length;
  $('statWaitingReview').textContent = state.students.reduce(
    (sum, s) => sum + s.documents.filter((d) => d.status === 'uploaded').length, 0);
  $('statEnrolled').textContent = state.students.filter((s) => s.status === 'enrolled').length;
}

function visibleStudents() {
  return Logic.filterStudents(state.students, $('searchInput').value, $('statusFilter').value);
}

function renderStudents() {
  const students = visibleStudents();
  if (!students.length) {
    $('studentList').innerHTML = '<div class="empty">No students found.</div>';
    return;
  }
  $('studentList').innerHTML = students.map((student) => {
    const p = student.profile;
    const app = student.application || {};
    const missing = student.missing.length
      ? `<span class="pill pill-red">${student.missing.length} missing</span>` : '<span class="pill pill-green">Main documents in</span>';
    return `<button type="button" class="student ${p.id === state.selectedId ? 'selected' : ''}" data-student-id="${esc(p.id)}">
      <div class="student-name">${esc(p.full_name || 'Student')}</div>
      <div class="muted small">${esc(p.email || '')}${p.mobile ? ` • ${esc(p.mobile)}` : ''}</div>
      <div>${esc([app.course, app.destination, app.intake].filter(Boolean).join(' • ') || 'Application details not added')}</div>
      <span class="pill pill-gold">${esc(Logic.STATUS_LABELS[student.status] || student.status)}</span>${missing}
    </button>`;
  }).join('');
  document.querySelectorAll('[data-student-id]').forEach((button) => {
    button.addEventListener('click', () => {
      state.selectedId = button.dataset.studentId;
      renderStudents();
      renderDetail();
      $('detailCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });
}

function selectedStudent() {
  return state.students.find((s) => s.profile.id === state.selectedId) || null;
}

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('en-GB');
}

function formatSize(bytes) {
  const n = Number(bytes || 0);
  if (!n) return '';
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function renderDetail() {
  const student = selectedStudent();
  if (!student) {
    $('studentDetail').className = 'empty';
    $('studentDetail').textContent = 'Select a student to see documents and status.';
    return;
  }
  const p = student.profile;
  const app = student.application;
  const statusOptions = Object.entries(Logic.STATUS_LABELS)
    .filter(([key]) => key !== 'no_application')
    .map(([key, label]) => `<option value="${key}" ${app?.status === key ? 'selected' : ''}>${esc(label)}</option>`)
    .join('');

  const checklist = student.checklist.map((item) => {
    const statePill = item.approved
      ? '<span class="pill pill-green">Approved</span>'
      : item.accepted ? '<span class="pill pill-gold">Submitted</span>'
        : item.required ? '<span class="pill pill-red">Missing</span>' : '<span class="pill">Optional / not submitted</span>';
    const files = item.files.length ? item.files.map((doc) => `
      <div class="doc">
        <strong>${esc(doc.file_name || 'Document')}</strong>
        <div class="muted small">${esc(Logic.DOCUMENT_STATUS_LABELS[doc.status] || doc.status || '')}
          ${doc.created_at ? ` • ${esc(formatDate(doc.created_at))}` : ''}${doc.size_bytes ? ` • ${esc(formatSize(doc.size_bytes))}` : ''}</div>
        <div class="doc-actions">
          <button class="btn btn-primary" type="button" data-doc-view="${esc(doc.id)}">View / Download</button>
          <button class="btn btn-green" type="button" data-doc-approve="${esc(doc.id)}">Approve</button>
          <button class="btn btn-red" type="button" data-doc-reject="${esc(doc.id)}">Reject</button>
        </div>
      </div>`).join('') : '<div class="muted small">No file submitted for this type.</div>';
    return `<div class="check"><div class="check-head"><strong>${esc(item.label)}</strong>${statePill}</div>${files}<div class="doc-actions"><button class="btn btn-gold" type="button" data-doc-request="${esc(item.key)}">Request this document again</button></div></div>`;
  }).join('');

  $('studentDetail').className = '';
  $('studentDetail').innerHTML = `
    <h3 style="margin-top:0">${esc(p.full_name || 'Student')}</h3>
    <div class="detail-grid">
      <div class="detail"><span>Email</span>${esc(p.email || '—')}</div>
      <div class="detail"><span>Mobile</span>${esc(p.mobile || '—')}</div>
      <div class="detail"><span>Course</span>${esc(app?.course || '—')}</div>
      <div class="detail"><span>Destination / intake</span>${esc([app?.destination, app?.intake].filter(Boolean).join(' • ') || '—')}</div>
    </div>

    <h3>Missing documents</h3>
    ${student.missing.length
      ? `<p>${student.missing.map((item) => `<span class="pill pill-red">${esc(item.label)}</span>`).join('')}</p>`
      : '<p><span class="pill pill-green">All main required documents submitted</span></p>'}

    <h3>Application status &amp; counsellor note</h3>
    ${app ? `
      <div class="field"><label for="appStatus">Status student sees in app</label>
        <select id="appStatus">${statusOptions}</select></div>
      <div class="field"><label for="counsellorNote">Counsellor note / next step</label>
        <textarea id="counsellorNote" placeholder="Write the next step for the student">${esc(app.counsellor_notes || '')}</textarea></div>
      <div class="actions">
        <button id="saveStatusBtn" class="btn btn-primary" type="button">Save status &amp; note</button>
        <button id="requestMissingBtn" class="btn btn-gold" type="button">Request missing documents</button>
        <button id="inviteBtn" class="btn btn-light" type="button">Queue start-journey email</button>
      </div>`
      : '<div class="empty">Student has registered but has not added application details yet. Ask them to complete the Status tab in the AOC app.</div>'}

    <h3>Documents checklist</h3>
    <div class="checklist">${checklist}</div>`;

  if (app) {
    $('saveStatusBtn').addEventListener('click', () => saveApplication(false));
    $('requestMissingBtn').addEventListener('click', () => saveApplication(true));
    $('inviteBtn').addEventListener('click', queueInviteEmail);
  }
  document.querySelectorAll('[data-doc-view]').forEach((b) => b.addEventListener('click', () => viewDocument(b.dataset.docView)));
  document.querySelectorAll('[data-doc-approve]').forEach((b) => b.addEventListener('click', () => setDocumentStatus(b.dataset.docApprove, 'approved')));
  document.querySelectorAll('[data-doc-reject]').forEach((b) => b.addEventListener('click', () => setDocumentStatus(b.dataset.docReject, 'rejected')));
  document.querySelectorAll('[data-doc-request]').forEach((b) => b.addEventListener('click', () => requestDocument(b.dataset.docRequest)));
}


async function notifyStudent(student, title, body, template, payload = {}) {
  // In-app notification + email outbox. Requires live-tracking migration;
  // failures are reported, never silently claimed as sent.
  await api('/rest/v1/notifications', { method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(Logic.notificationPayload(student, title, body)) });
  await api('/rest/v1/email_outbox', { method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(Logic.emailOutboxPayload(student, template, payload)) });
}
async function requestDocument(typeKey) {
  const student = selectedStudent(); if (!student) return;
  try {
    const payload = Logic.documentRequestPayload(student, typeKey);
    await api('/rest/v1/document_requests', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(payload) });
    if (student.application) {
      await api(`/rest/v1/applications?id=eq.${encodeURIComponent(student.application.id)}`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: 'documents_needed', counsellor_notes: payload.message }) });
    }
    await notifyStudent(student, 'Document requested', payload.message, 'document_requested', { document_type: typeKey });
    await loadDashboard();
    message('dashMessage', 'Document requested. Student gets an in-app notification; email is queued for the email worker.', 'ok');
  } catch (error) {
    message('dashMessage', `Request not saved — apply the live-tracking SQL migration first. ${friendlyError(error)}`, 'error');
  }
}
async function queueInviteEmail() {
  const student = selectedStudent(); if (!student) return;
  try {
    await notifyStudent(student, 'Your AOC journey has started',
      'Thanks for starting your abroad journey with AOC. Please download the AOC app for live tracking of your application.',
      'start_journey_invite', { app_download_url: 'https://ayanshoverseasconsultancy.online/downloads/Ayansh.apk' });
    message('dashMessage', 'Start-journey email queued (app link by email only) and in-app notification created.', 'ok');
  } catch (error) {
    message('dashMessage', `Invite not queued — apply the live-tracking SQL migration / email worker first. ${friendlyError(error)}`, 'error');
  }
}
async function saveApplication(requestMissing) {
  const student = selectedStudent();
  if (!student?.application) return;
  try {
    const status = requestMissing ? 'documents_needed' : $('appStatus').value;
    const note = requestMissing
      ? Logic.missingRequestNote(student.missing, $('counsellorNote').value)
      : $('counsellorNote').value.trim();
    await api(`/rest/v1/applications?id=eq.${encodeURIComponent(student.application.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status, counsellor_notes: note })
    });
    try { await notifyStudent(student, requestMissing ? 'Documents needed' : 'Application status updated',
      requestMissing ? note : `Your application status is now ${Logic.STATUS_LABELS[status] || status}.`,
      requestMissing ? 'document_requested' : 'status_updated', { status }); } catch (_) {}
    await loadDashboard();
    message('dashMessage', requestMissing
      ? 'Missing documents requested. Student will see Documents needed and the note in the app.'
      : 'Status and counsellor note saved.', 'ok');
  } catch (error) {
    message('dashMessage', friendlyError(error), 'error');
  }
}

function findDocument(id) {
  for (const student of state.students) {
    const doc = student.documents.find((item) => String(item.id) === String(id));
    if (doc) return doc;
  }
  return null;
}

async function viewDocument(id) {
  const doc = findDocument(id);
  if (!doc?.storage_path) return;
  const popup = window.open('', '_blank');
  try {
    const encoded = doc.storage_path.split('/').map(encodeURIComponent).join('/');
    const data = await api(`/storage/v1/object/sign/student-documents/${encoded}`, {
      method: 'POST',
      body: JSON.stringify({ expiresIn: 300 })
    });
    const signed = data?.signedURL || data?.signedUrl;
    if (!signed) throw new Error('Could not create a secure download link.');
    const url = signed.startsWith('http') ? signed : `${SUPABASE_URL}/storage/v1${signed}`;
    if (popup) popup.location.href = url;
    else window.open(url, '_blank');
  } catch (error) {
    if (popup) popup.close();
    message('dashMessage', friendlyError(error), 'error');
  }
}

async function setDocumentStatus(id, status) {
  try {
    await api(`/rest/v1/documents?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status })
    });
    await loadDashboard();
    message('dashMessage', status === 'approved'
      ? 'Document approved.'
      : 'Document rejected. Ask the student to upload it again; use Request missing documents to add the note.', 'ok');
  } catch (error) {
    message('dashMessage', friendlyError(error), 'error');
  }
}

async function loadStaffRows() {
  const rows = await api('/rest/v1/staff_users?select=email,role,active&order=email.asc');
  state.staffRows = (rows || []).map((row) => ({ ...row, email: Logic.normalizeEmail(row.email) }));
  state.originalStaffEmails = state.staffRows.map((row) => row.email);
  renderStaffRows();
}

function renderStaffRows() {
  $('staffRows').innerHTML = state.staffRows.map((row, index) => `
    <div class="staff-row">
      <input type="email" value="${esc(row.email)}" data-staff-email="${index}" aria-label="Approved email">
      <select data-staff-role="${index}" aria-label="Role">
        <option value="boss" ${row.role === 'boss' ? 'selected' : ''}>Boss</option>
        <option value="staff" ${row.role === 'staff' ? 'selected' : ''}>Staff</option>
      </select>
      <label class="checkline"><input type="checkbox" data-staff-active="${index}" ${row.active !== false ? 'checked' : ''}> Active</label>
      <button class="btn btn-red" type="button" data-staff-remove="${index}">Remove</button>
    </div>`).join('');
  document.querySelectorAll('[data-staff-remove]').forEach((button) => {
    button.addEventListener('click', () => {
      readStaffRows();
      state.staffRows.splice(Number(button.dataset.staffRemove), 1);
      renderStaffRows();
    });
  });
}

function readStaffRows() {
  state.staffRows = state.staffRows.map((row, index) => ({
    email: Logic.normalizeEmail(document.querySelector(`[data-staff-email="${index}"]`)?.value || row.email),
    role: document.querySelector(`[data-staff-role="${index}"]`)?.value || row.role,
    active: document.querySelector(`[data-staff-active="${index}"]`)?.checked !== false
  }));
  return state.staffRows;
}

async function saveStaffRows() {
  if (!Logic.canManageAccess(state.staff)) return;
  const rows = readStaffRows();
  const errors = Logic.validateStaffList(rows, sessionEmail());
  if (errors.length) {
    message('accessMessage', errors.join(' '), 'error');
    return;
  }
  try {
    await api('/rest/v1/staff_users?on_conflict=email', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(rows.map((row) => ({
        email: row.email,
        role: row.role,
        active: row.active,
        created_by: sessionEmail(),
        updated_at: new Date().toISOString()
      })))
    });
    const keep = new Set(rows.map((row) => row.email));
    for (const email of state.originalStaffEmails.filter((item) => !keep.has(item))) {
      await api(`/rest/v1/staff_users?email=eq.${encodeURIComponent(email)}`, { method: 'DELETE' });
    }
    await loadStaffRows();
    message('accessMessage', 'Access settings saved.', 'ok');
  } catch (error) {
    message('accessMessage', friendlyError(error), 'error');
  }
}

async function logout() {
  try {
    if (state.session?.access_token) await api('/auth/v1/logout', { method: 'POST' });
  } catch { /* Local logout still applies. */ }
  saveSession(null);
  state.staff = null;
  state.students = [];
  show('authView');
  message('authMessage', 'Logged out.', 'ok');
}

function initStatusFilter() {
  $('statusFilter').innerHTML = '<option value="all">All statuses</option>' +
    Object.entries(Logic.STATUS_LABELS)
      .map(([key, label]) => `<option value="${key}">${esc(label)}</option>`).join('');
}

function handleRecoveryHash() {
  if (!location.hash.includes('type=recovery')) return false;
  const params = new URLSearchParams(location.hash.slice(1));
  const accessToken = params.get('access_token');
  if (!accessToken) return false;
  saveSession({
    access_token: accessToken,
    refresh_token: params.get('refresh_token'),
    expires_at: Number(params.get('expires_at') || 0),
    user: null
  });
  history.replaceState(null, '', location.pathname);
  $('loginForm').classList.add('hidden');
  $('signupForm').classList.add('hidden');
  $('recoveryForm').classList.remove('hidden');
  message('authMessage', 'Set your new password below.', 'info');
  show('authView');
  return true;
}

// ---- Leads (manual + import; website leads also land here via webhook) ----
async function loadLeads() {
  try {
    state.leads = await api('/rest/v1/leads?select=*&order=created_at.desc&limit=500') || [];
    renderLeads(); renderStats(); renderReports();
  } catch (error) {
    $('leadList').innerHTML = '<div class="empty">Leads table not ready yet — run supabase/aoc-leads.sql in Supabase SQL Editor once.</div>';
  }
}
function renderLeads() {
  const leads = Logic.filterLeads(state.leads || [], $('leadSearch').value, $('leadSourceFilter').value);
  const today = new Date().toISOString().slice(0, 10);
  const count = $('leadCount');
  if (count) count.textContent = `${leads.length} lead${leads.length === 1 ? '' : 's'} — full details below`;
  if (!leads.length) { $('leadList').innerHTML = '<div class="empty">No leads found. Add the first WhatsApp / call lead below.</div>'; return; }
  const row = (label, value) => `<div class="lead-field"><span>${label}</span><strong>${esc(value || 'Not provided')}</strong></div>`;
  $('leadList').innerHTML = leads.map((l, i) => {
    const v = Logic.leadView(l);
    const overdue = v.followUp && v.followUp <= today && !['Started','Not Converting','Closed'].includes(v.status);
    const statusOptions = Logic.LEAD_STATUSES.map((st) =>
      `<option value="${esc(st)}" ${v.status === st ? 'selected' : ''}>${esc(st)}</option>`).join('');
    const when = v.createdAt ? new Date(v.createdAt).toLocaleString('en-GB',
      { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit', timeZone:'Asia/Kolkata' }) + ' IST' : '';
    return `<article class="lead-card ${overdue ? 'lead-overdue' : ''}">
      <div class="lead-head">
        <div><div class="lead-number">Lead ${i + 1} of ${leads.length}</div>
        <div class="lead-name">${esc(v.name)}</div>
        ${v.leadRef ? `<div class="lead-ref">${esc(v.leadRef)}</div>` : ''}</div>
        <div class="lead-pills"><span class="pill pill-gold">${esc(v.source)}</span>
        <span class="pill ${v.status === 'Closed' ? 'pill-red' : 'pill-green'}">${esc(v.status)}</span>
        ${v.isTest ? '<span class="pill pill-red">TEST</span>' : ''}
        ${overdue ? '<span class="pill pill-red">Follow up today</span>' : ''}</div>
      </div>
      <div class="lead-grid-details">
        ${row('Phone / WhatsApp', v.phone)}${row('Email', v.email)}
        ${row('Source', v.source)}${row('Interest', v.interest)}
        ${row('Received', when)}${row('Follow-up date', v.followUp)}
        ${row('Status', v.status)}
      </div>
      <div class="lead-notes"><span>Notes / enquiry</span><p>${esc(v.notes || 'Not provided')}</p></div>
      <div class="doc-actions lead-actions">
        ${v.phoneRaw ? `<a class="btn btn-green" target="_blank" rel="noopener" href="${esc(Logic.whatsappLink(v.phoneRaw))}">WhatsApp ${esc(v.phone)}</a>
        <a class="btn btn-light" href="tel:+${esc(v.phoneRaw)}">Call</a>` : ''}
        ${v.email ? `<a class="btn btn-light" href="mailto:${esc(v.email)}">Email</a>` : ''}
        <label class="lead-status-label">Change status
          <select data-lead-status="${esc(v.id)}" aria-label="Lead status for ${esc(v.name)}">${statusOptions}</select></label>
      </div></article>`;
  }).join('');
  document.querySelectorAll('[data-lead-status]').forEach((sel) => sel.addEventListener('change', async () => {
    try {
      await api(`/rest/v1/leads?id=eq.${encodeURIComponent(sel.dataset.leadStatus)}`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ status: sel.value, updated_at: new Date().toISOString() }) });
      message('leadMessage', 'Lead status saved.', 'ok'); await loadLeads();
    } catch (e) { message('leadMessage', friendlyError(e), 'error'); }
  }));
}
async function syncLeadToSheet(lead){
  try{await fetch(Logic.SHEET_INTAKE_URL,{method:'POST',mode:'no-cors',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:new URLSearchParams(Logic.sheetLeadPayload(lead))});return true;}catch{return false;}
}
async function addLead(event) {
  event.preventDefault();
  const input = { full_name: $('leadName').value, phone: $('leadPhone').value, source: $('leadSource').value,
    email: $('leadEmail').value, interest: $('leadInterest').value, notes: $('leadNotes').value,
    follow_up_date: $('leadFollowUp').value || null };
  const errors = Logic.validateLead(input);
  if (errors.length) { message('leadMessage', errors.join(' '), 'error'); return; }
  if (Logic.isDuplicateLead(state.leads, input.phone) &&
      !confirm('This phone number is already in leads. Add again?')) return;
  try {
    await api('/rest/v1/leads', { method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(Logic.leadPayload(input, sessionEmail())) });
    const synced=await syncLeadToSheet(Logic.leadPayload(input,sessionEmail()));
    event.target.reset(); initLeadControls();
    message('leadMessage', synced?'Lead added to Management + Sheet. Follow up below.':'Lead added to Management. Sheet sync failed, check connection.', synced?'ok':'error');
    await loadLeads();
  } catch (e) { message('leadMessage', `Lead not saved — run supabase/aoc-leads.sql first. ${friendlyError(e)}`, 'error'); }
}
async function importLeads() {
  const rows = Logic.parseLeadCsv($('leadCsv').value, $('leadSource').value || 'WhatsApp')
    .filter((r) => !Logic.isDuplicateLead(state.leads, r.phone));
  if (!rows.length) { message('leadMessage', 'No new valid CSV leads found (duplicates skipped).', 'error'); return; }
  try {
    await api('/rest/v1/leads', { method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(rows.map((r) => Logic.leadPayload(r, sessionEmail()))) });
    for(const r of rows) await syncLeadToSheet(Logic.leadPayload(r,sessionEmail()));
    $('leadCsv').value = '';
    message('leadMessage', `${rows.length} lead(s) imported to Management + Sheet. Duplicates skipped.`, 'ok');
    await loadLeads();
  } catch (e) { message('leadMessage', friendlyError(e), 'error'); }
}
function exportLeads() {
  const head = 'name,phone,email,source,interest,status,follow_up_date,notes,created_at';
  const lines = (state.leads || []).map((l) => [l.full_name,l.phone,l.email||'',l.source,l.interest||'',l.status,l.follow_up_date||'',String(l.notes||'').replaceAll(',',';'),l.created_at].join(','));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([[head,...lines].join('\n')], { type: 'text/csv' }));
  a.download = 'ayansh-leads.csv'; a.click(); URL.revokeObjectURL(a.href);
}
function initLeadControls() {
  $('leadSource').innerHTML = Logic.LEAD_SOURCES.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  $('leadSource').value = 'WhatsApp';
  $('leadSourceFilter').innerHTML = '<option value="all">All sources</option>' +
    Logic.LEAD_SOURCES.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
}

function showTab(name){
  if(!Logic.TABS.includes(name)) name='leads';
  if(name==='access' && !Logic.canManageAccess(state.staff)) name='leads';
  Logic.TABS.forEach(t=>{
    $('tab-'+t)?.classList.toggle('hidden', t!==name);
    document.querySelector(`[data-tab="${t}"]`)?.classList.toggle('active', t===name);
  });
  const help=$('tabHelp'); if(help) help.textContent=Logic.TAB_HELP[name]||'';
  try{
    if(name==='documents') renderDocuments();
    if(name==='reports') renderReports();
  }catch(e){ console.error(e); }
}
function renderDocuments(){
  const box=$('documentQueue'); if(!box) return;
  const rows=Logic.documentQueue(state.students||[]);
  box.innerHTML=rows.length?rows.map(r=>`<button type="button" class="student" data-doc-student="${esc(r.studentId)}">
    <span class="student-name">${esc(r.name)}</span><br>
    <span class="pill pill-gold">${r.waiting} waiting review</span>
    <span class="pill pill-green">${r.approved} approved</span>
    ${r.missing.length?`<span class="pill pill-red">Missing: ${esc(r.missing.join(', '))}</span>`:'<span class="pill pill-green">Main documents in</span>'}
    </button>`).join(''):'<div class="empty">No students yet.</div>';
  box.querySelectorAll('[data-doc-student]').forEach(b=>b.addEventListener('click',()=>{
    state.selectedId=b.dataset.docStudent; renderStudents(); renderDetail(); showTab('students');
    $('detailCard')?.scrollIntoView({behavior:'smooth'});
  }));
}
function reportList(title, obj){
  const rows=Object.entries(obj||{}).map(([k,v])=>`<div class="detail"><span>${esc(k)}</span><strong>${v}</strong></div>`).join('');
  return `<div><h3>${esc(title)}</h3><div class="detail-grid">${rows||'<div class="empty">No data yet.</div>'}</div></div>`;
}
function renderReports(){
  const box=$('reportBox'); if(!box) return;
  const r=Logic.buildReports(state.leads||[], state.students||[]);
  box.innerHTML=`<div class="report-grid">
    <div class="detail"><span>Total leads</span><strong>${r.totalLeads}</strong></div>
    <div class="detail"><span>Total students</span><strong>${r.totalStudents}</strong></div>
    <div class="detail"><span>Documents waiting review</span><strong>${r.documentsWaiting}</strong></div>
    <div class="detail"><span>Documents approved</span><strong>${r.documentsApproved}</strong></div>
    <div class="detail"><span>Students missing documents</span><strong>${r.studentsMissingDocuments}</strong></div>
    </div>`+reportList('Leads by source',r.leadsBySource)+reportList('Leads by status',r.leadsByStatus)+reportList('Students by status',r.studentsByStatus);
}
let tabsBound=false;
function bindTabs(){
  if(tabsBound) return; tabsBound=true;
  // Delegation: works even if tab buttons are re-rendered / shown later.
  document.addEventListener('click',(event)=>{
    const btn=event.target.closest?.('[data-tab]');
    if(btn) showTab(btn.dataset.tab);
  });
}
function bindEvents() {
  bindTabs();
  $('loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const data = await api('/auth/v1/token?grant_type=password', {
        method: 'POST',
        body: JSON.stringify({
          email: Logic.normalizeEmail($('loginEmail').value),
          password: $('loginPassword').value
        })
      }, false);
      saveSession(normalizeSession(data));
      await checkStaffAccess();
    } catch (error) {
      message('authMessage', friendlyError(error), 'error');
    }
  });

  $('signupForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const redirect = `${location.origin}${location.pathname}`;
      const data = await api(`/auth/v1/signup?redirect_to=${encodeURIComponent(redirect)}`, {
        method: 'POST',
        body: JSON.stringify({
          email: Logic.normalizeEmail($('signupEmail').value),
          password: $('signupPassword').value
        })
      }, false);
      if (data?.access_token) {
        saveSession(normalizeSession(data));
        await checkStaffAccess();
      } else {
        message('authMessage', 'Account created. Confirm the email from your inbox, then login.', 'ok');
      }
    } catch (error) {
      message('authMessage', friendlyError(error), 'error');
    }
  });

  $('forgotBtn').addEventListener('click', async () => {
    const email = Logic.normalizeEmail($('loginEmail').value);
    if (!Logic.isValidEmail(email)) {
      message('authMessage', 'Enter your approved email first, then tap Forgot password.', 'error');
      return;
    }
    try {
      const redirect = `${location.origin}${location.pathname}`;
      await api(`/auth/v1/recover?redirect_to=${encodeURIComponent(redirect)}`, {
        method: 'POST',
        body: JSON.stringify({ email })
      }, false);
      message('authMessage', 'Password reset email sent. Open it and set your password yourself.', 'ok');
    } catch (error) {
      message('authMessage', friendlyError(error), 'error');
    }
  });

  $('recoveryForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
      const user = await api('/auth/v1/user', {
        method: 'PUT',
        body: JSON.stringify({ password: $('recoveryPassword').value })
      });
      state.session.user = user;
      saveSession(state.session);
      await checkStaffAccess();
    } catch (error) {
      message('authMessage', friendlyError(error), 'error');
    }
  });

  $('logoutBtn').addEventListener('click', logout);
  $('blockedLogoutBtn').addEventListener('click', logout);
  $('refreshBtn').addEventListener('click', () => loadDashboard().catch((e) => message('dashMessage', friendlyError(e), 'error')));
  $('searchInput').addEventListener('input', renderStudents);
  $('statusFilter').addEventListener('change', renderStudents);
  $('addStaffBtn').addEventListener('click', () => {
    readStaffRows();
    state.staffRows.push({ email: '', role: 'staff', active: true });
    renderStaffRows();
  });
  $('saveStaffBtn').addEventListener('click', saveStaffRows);
  $('addLeadForm').addEventListener('submit', addLead);
  $('leadSearch').addEventListener('input', renderLeads);
  $('leadSourceFilter').addEventListener('change', renderLeads);
  $('leadRefreshBtn').addEventListener('click', loadLeads);
  $('leadImportBtn').addEventListener('click', importLeads);
  $('leadExportBtn').addEventListener('click', exportLeads);
}

async function init() {
  bindTabs(); // first, so tabs always switch even if later init fails
  initStatusFilter();
  initLeadControls();
  bindEvents();
  if (handleRecoveryHash()) return;
  loadSession();
  if (!state.session?.access_token) {
    show('authView');
    return;
  }
  try {
    if (!state.session.user) state.session.user = await api('/auth/v1/user');
    await checkStaffAccess();
  } catch (error) {
    saveSession(null);
    show('authView');
    message('authMessage', 'Please login again.', 'info');
  }
}

init();
