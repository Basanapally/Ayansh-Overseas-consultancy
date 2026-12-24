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

  const LEAD_SOURCES = ['Website','WhatsApp','Instagram','Facebook','Phone Call','Walk-in'];
  const LEAD_STATUSES = ['New Lead','Contacted','No Response','Interested','Started','Not Converting','Closed'];
  function normalizePhone(v){let d=String(v||'').replace(/\D/g,''); if(d.length===10)d='91'+d; return d;}
  function validateLead(lead){
    const errors=[]; const name=String(lead?.full_name||'').trim(); const phone=normalizePhone(lead?.phone);
    if(!name)errors.push('Enter lead name.');
    if(phone.length<10||phone.length>15)errors.push('Enter a valid phone / WhatsApp number.');
    if(!LEAD_SOURCES.includes(lead?.source))errors.push('Choose lead source.');
    if(lead?.email && !isValidEmail(lead.email))errors.push('Enter a valid email or leave blank.');
    return errors;
  }
  function leadPayload(input, createdBy){
    return {full_name:String(input.full_name||'').trim(),phone:normalizePhone(input.phone),
      email:normalizeEmail(input.email)||null,source:input.source,
      interest:String(input.interest||'').trim()||null,notes:String(input.notes||'').trim()||null,
      status:LEAD_STATUSES.includes(input.status)?input.status:'New Lead',
      follow_up_date:input.follow_up_date||null,created_by:createdBy||null};
  }
  function isDuplicateLead(leads, phone){const n=normalizePhone(phone);return (leads||[]).some(l=>normalizePhone(l.phone)===n);}
  function filterLeads(leads, query, source){
    const needle=String(query||'').trim().toLowerCase();
    return (leads||[]).filter(l=>{
      if(source&&source!=='all'&&l.source!==source)return false;
      if(!needle)return true;
      const v=leadView(l); return [v.name,v.leadRef,v.phone,v.phoneRaw,v.email,v.source,v.interest,v.status,v.notes].join(' ').toLowerCase().includes(needle);
    });
  }
  function parseLeadCsv(text, defaultSource='WhatsApp'){
    const lines=String(text||'').split(/\r?\n/).filter(l=>l.trim()); if(!lines.length)return[];
    const split=(line)=>line.split(',').map(c=>c.trim().replace(/^"|"$/g,''));
    let start=0; let idx={full_name:0,phone:1,email:2,source:3,interest:4,notes:5};
    const head=split(lines[0]).map(h=>h.toLowerCase());
    if(head.some(h=>['name','full_name','phone','mobile','whatsapp'].includes(h))){
      start=1; idx={full_name:head.findIndex(h=>['name','full_name'].includes(h)),
        phone:head.findIndex(h=>['phone','mobile','whatsapp','number'].includes(h)),
        email:head.indexOf('email'),source:head.indexOf('source'),
        interest:head.findIndex(h=>['interest','course'].includes(h)),notes:head.indexOf('notes')};
    }
    return lines.slice(start).map(line=>{const c=split(line);const get=i=>i>=0?(c[i]||''):'';
      const src=LEAD_SOURCES.find(x=>x.toLowerCase()===get(idx.source).toLowerCase())||defaultSource;
      return {full_name:get(idx.full_name),phone:get(idx.phone),email:get(idx.email),source:src,interest:get(idx.interest),notes:get(idx.notes)};})
      .filter(l=>l.full_name&&normalizePhone(l.phone).length>=10);
  }
  const SHEET_INTAKE_URL='https://script.google.com/macros/s/AKfycbwdVLoLbw0gv4jgnSVtPAIWGbLFLdcqvFecTxuFgitXIioMNdWrZO04s21Seg5sKk-Y/exec';
  function isTestLead(l){return /\btest\b|do not contact|please delete/i.test([l?.full_name,l?.name,l?.notes,l?.message,l?.interest].join(' '))||/yashwanthbasanapally@gmail\.com/i.test(l?.email||'');}
  function sheetLeadPayload(l){return{leadType:'Management - '+(l.source||'Lead'),name:l.full_name||l.name||'',phone:l.phone||'',email:l.email||'',destination:'',level:l.interest||'',intake:'',message:[l.notes,l.follow_up_date?'Follow up: '+l.follow_up_date:''].filter(Boolean).join(' '),source:l.source||'Website',status:l.status||'New Lead',website:''};}
  function sheetRowToLead(row,externalId){const test=isTestLead(row);return{full_name:String(row.full_name||row.name||'Lead').trim(),phone:normalizePhone(row.phone),email:normalizeEmail(row.email)||null,source:LEAD_SOURCES.includes(row.source)?row.source:'Website',interest:String(row.interest||'').trim()||null,notes:[test?'TEST / self-test imported from Sheet':'Imported from Sheet',row.notes||row.message||''].filter(Boolean).join(' — '),status:test?'Closed':(LEAD_STATUSES.includes(row.status)?row.status:'New Lead'),created_by:'sheet-import',external_id:externalId||null,created_at:row.created_at||undefined};}
  function whatsappLink(phone){const n=normalizePhone(phone);return n?`https://wa.me/${n}`:'';}
  function displayPhone(phone){const n=normalizePhone(phone);if(!n)return '';if(n.length===12&&n.startsWith('91'))return `+91 ${n.slice(2,7)} ${n.slice(7)}`;return '+'+n;}
  // Normalise every lead shape (Supabase, Sheet import, webhook, manual) for display.
  // An imported Lead ID (AOC-...) must never be shown as the visitor's name.
  function leadView(l){
    l=l||{};
    const rawName=String(l.full_name||l.name||l.lead_name||l.student_name||'').trim();
    const idLike=/^(AOC[-_ ]?\d|sheet-import-)/i.test(rawName);
    const external=String(l.external_id||'').replace(/^sheet-import-/,'');
    const interest=[l.interest,l.course,l.destination,l.level,l.intake,l.lead_type,l.leadType]
      .map(v=>String(v||'').trim()).filter((v,i,a)=>v&&a.indexOf(v)===i).join(' — ');
    return {
      id:l.id||'', name:idLike||!rawName?'Visitor lead':rawName,
      leadRef:idLike?rawName:(external&&!/^[0-9a-f-]{36}$/i.test(external)?external:''),
      phone:displayPhone(l.phone||l.mobile||l.whatsapp||l.phone_number||l.contact_phone),
      phoneRaw:normalizePhone(l.phone||l.mobile||l.whatsapp||l.phone_number||l.contact_phone),
      email:String(l.email||l.email_address||'').trim(),
      source:String(l.source||'Website').trim()||'Website', interest,
      status:LEAD_STATUSES.includes(l.status)?l.status:(String(l.status||'').trim()||'New Lead'),
      notes:String(l.notes||l.message||l.enquiry||l.enquiry_details||'').trim(),
      followUp:String(l.follow_up_date||l.follow_up||l.followUpDate||'').trim(),
      createdAt:l.created_at||l.submitted_at||l.timestamp||l.date||'',
      isTest:isTestLead(l)
    };
  }
  const TABS = ['leads','students','documents','reports','access'];
  const TAB_HELP = {
    leads:'Leads: every enquiry in one list. Website leads come automatically. Add WhatsApp / Instagram / Facebook / call leads with + Add Lead.',
    students:'Students: students who started with Ayansh. Select a student to see course, status and documents.',
    documents:'Documents: all uploaded and missing documents. Tap a student to approve or request documents.',
    reports:'Reports: simple counts of leads, students and documents.',
    access:'Access: Boss only. Add or remove Boss / Staff emails.'
  };
  function countBy(rows, key, labels){
    const out={}; (labels||[]).forEach(l=>out[l]=0);
    (rows||[]).forEach(r=>{const k=typeof key==='function'?key(r):r[key]; if(k)out[k]=(out[k]||0)+1;});
    return out;
  }
  function buildReports(leads, students){
    const docs=(students||[]).flatMap(s=>s.documents||[]);
    return {
      totalLeads:(leads||[]).length,
      leadsBySource:countBy(leads,'source',LEAD_SOURCES),
      leadsByStatus:countBy(leads,'status',LEAD_STATUSES),
      totalStudents:(students||[]).length,
      studentsByStatus:countBy(students,s=>STATUS_LABELS[s.status]||s.status),
      documentsWaiting:docs.filter(d=>d.status==='uploaded').length,
      documentsApproved:docs.filter(d=>d.status==='approved').length,
      studentsMissingDocuments:(students||[]).filter(s=>(s.missing||[]).length).length
    };
  }
  function documentQueue(students){
    return (students||[]).map(s=>({
      studentId:s.profile.id,
      name:s.profile.full_name||s.profile.email||'Student',
      waiting:(s.documents||[]).filter(d=>d.status==='uploaded').length,
      approved:(s.documents||[]).filter(d=>d.status==='approved').length,
      missing:(s.missing||[]).map(m=>m.label)
    })).sort((a,b)=>(b.waiting-a.waiting)||(b.missing.length-a.missing.length)||a.name.localeCompare(b.name));
  }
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
    emailOutboxPayload,
    LEAD_SOURCES, LEAD_STATUSES, normalizePhone, validateLead, leadPayload,
    isDuplicateLead, filterLeads, parseLeadCsv, whatsappLink, displayPhone, leadView, SHEET_INTAKE_URL, isTestLead, sheetLeadPayload, sheetRowToLead, TABS, TAB_HELP, buildReports, documentQueue
  };
});
