(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.AocManagementLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const STATUS_LABELS = {
    submitted: 'Submitted',
    under_review: 'Under review',
    documents_needed: 'Documents needed',
    application_sent: 'Application sent to university',
    offer_received: 'Offer received',
    visa_stage: 'Visa stage',
    enrolled: 'Enrolled',
    closed: 'Closed',
    no_application: 'No application yet'
  };

  const DOCUMENT_TYPES = [
    { key: 'passport', label: 'Passport', required: true },
    { key: 'tenth_certificate', label: '10th certificate / marksheet', required: true },
    { key: 'intermediate_certificate', label: 'Intermediate certificate / marksheet', required: true },
    { key: 'job_experience', label: 'Job experience letter', required: false },
    { key: 'payslips', label: 'Payslips', required: false },
    { key: 'degree_certificate', label: 'Degree certificate', required: true },
    { key: 'transcript', label: 'Transcripts / marksheets', required: true },
    { key: 'english_test', label: 'English test (if required)', required: false },
    { key: 'cv', label: 'CV', required: true },
    { key: 'statement_of_purpose', label: 'SOP (statement of purpose)', required: true },
    { key: 'reference', label: 'References', required: false },
    { key: 'financial', label: 'Financial documents (if requested)', required: false },
    { key: 'other', label: 'Other', required: false }
  ];

  const DOCUMENT_STATUS_LABELS = {
    uploaded: 'Uploaded — waiting review',
    approved: 'Approved',
    rejected: 'Rejected — upload again',
    requested: 'Requested'
  };

  function normalizeEmail(value) {
    return String(value || '').trim().toLowerCase();
  }

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(value));
  }

  function canAccessDashboard(staff) {
    return Boolean(staff && staff.active !== false && (staff.role === 'boss' || staff.role === 'staff'));
  }

  function canManageAccess(staff) {
    return Boolean(staff && staff.active !== false && staff.role === 'boss');
  }

  function latestApplication(applications, studentId) {
    return (applications || [])
      .filter((app) => app.student_id === studentId)
      .slice()
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0] || null;
  }

  function buildStudents(profiles, applications, documents) {
    return (profiles || []).map((profile) => {
      const application = latestApplication(applications, profile.id);
      const studentDocuments = (documents || [])
        .filter((doc) => doc.student_id === profile.id)
        .slice()
        .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
      return {
        profile,
        application,
        documents: studentDocuments,
        status: application ? application.status : 'no_application',
        checklist: documentChecklist(studentDocuments),
        missing: missingDocuments(studentDocuments)
      };
    }).sort((a, b) => String(a.profile.full_name || a.profile.email || '')
      .localeCompare(String(b.profile.full_name || b.profile.email || '')));
  }

  function documentChecklist(documents) {
    return DOCUMENT_TYPES.map((type) => {
      const files = (documents || []).filter((doc) => doc.document_type === type.key);
      const accepted = files.some((doc) => doc.status === 'uploaded' || doc.status === 'approved');
      const approved = files.some((doc) => doc.status === 'approved');
      return { ...type, files, accepted, approved, missing: type.required && !accepted };
    });
  }

  function missingDocuments(documents) {
    return documentChecklist(documents).filter((item) => item.missing);
  }

  function filterStudents(students, query, status) {
    const needle = String(query || '').trim().toLowerCase();
    return (students || []).filter((student) => {
      if (status && status !== 'all' && student.status !== status) return false;
      if (!needle) return true;
      const app = student.application || {};
      const haystack = [
        student.profile.full_name,
        student.profile.email,
        student.profile.mobile,
        app.destination,
        app.course,
        app.intake,
        STATUS_LABELS[student.status]
      ].join(' ').toLowerCase();
      return haystack.includes(needle);
    });
  }

  function validateStaffList(rows, currentEmail) {
    const errors = [];
    const seen = new Set();
    const me = normalizeEmail(currentEmail);
    let activeBosses = 0;
    (rows || []).forEach((row, index) => {
      const email = normalizeEmail(row.email);
      if (!isValidEmail(email)) errors.push(`Row ${index + 1}: enter a valid email.`);
      if (seen.has(email)) errors.push(`Row ${index + 1}: duplicate email ${email}.`);
      seen.add(email);
      if (!['boss', 'staff'].includes(row.role)) errors.push(`Row ${index + 1}: choose Boss or Staff.`);
      if (row.active !== false && row.role === 'boss') activeBosses += 1;
      if (email === me && (row.active === false || row.role !== 'boss')) {
        errors.push('You cannot remove, deactivate or demote your own Boss access.');
      }
    });
    if (me && !seen.has(me)) errors.push('You cannot remove your own Boss access.');
    if (activeBosses < 1) errors.push('Keep at least one active Boss.');
    return errors;
  }

  function missingRequestNote(missing, existingNote) {
    const names = (missing || []).map((item) => item.label).join(', ');
    const request = names
      ? `Please upload these documents in the AOC app: ${names}.`
      : 'Please check the Documents tab in the AOC app and upload any document our team requests.';
    const existing = String(existingNote || '').trim();
    return existing && !existing.includes(request) ? `${existing}\n${request}` : (existing || request);
  }

  function documentRequestPayload(student, typeKey) {
    const type = DOCUMENT_TYPES.find((t) => t.key === typeKey) || { key: typeKey, label: typeKey };
    return { student_id: student.profile.id, application_id: student.application?.id || null,
      document_type: type.key, status: 'open',
      message: `Please upload your ${type.label} in the AOC app.` };
  }
  function notificationPayload(student, title, body, kind='update') {
    return { student_id: student.profile.id, title, body, kind, is_read: false };
  }
  function emailOutboxPayload(student, template, payload={}) {
    return { student_id: student.profile.id, recipient: student.profile.email, template, payload, status: 'queued' };
  }
  return {
    STATUS_LABELS,
    DOCUMENT_TYPES,
    DOCUMENT_STATUS_LABELS,
    normalizeEmail,
    isValidEmail,
    canAccessDashboard,
    canManageAccess,
    latestApplication,
    buildStudents,
    documentChecklist,
    missingDocuments,
    filterStudents,
    validateStaffList,
    missingRequestNote,
    documentRequestPayload,
    notificationPayload,
    emailOutboxPayload
  };
});
