(function () {
  var SUPABASE_URL = 'https://bfgeicjxvgstiuvsvqlo.supabase.co';
  var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_OuGF74K2AIkRyBJaEgfSwg_KWRSEJpl';
  var client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  var currentUser = null;
  var latestApplication = null;

  var STATUS_LABELS = {
    submitted: 'Submitted',
    under_review: 'Under review',
    documents_needed: 'Documents needed',
    application_sent: 'Application sent to university',
    offer_received: 'Offer received',
    visa_stage: 'Visa stage',
    enrolled: 'Enrolled',
    closed: 'Closed'
  };
  var STATUS_STEPS = ['submitted','under_review','application_sent','offer_received','visa_stage','enrolled'];
  var DOC_LABELS = {
    passport: 'Passport', transcript: 'Transcripts', degree_certificate: 'Degree certificate',
    english_test: 'English test', cv: 'CV', statement_of_purpose: 'Statement of purpose',
    financial: 'Financial documents', other: 'Other'
  };

  function $(id) { return document.getElementById(id); }
  function showMessage(text, kind) {
    var box = $('message');
    box.textContent = text;
    box.className = 'message show ' + (kind || 'info');
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function clearMessage() { $('message').className = 'message'; $('message').textContent = ''; }
  function setBusy(form, busy) {
    form.querySelectorAll('button').forEach(function (b) { b.disabled = busy; });
  }
  function friendlyError(error) {
    var text = (error && error.message) ? error.message : 'Something went wrong. Please try again.';
    if (/invalid login credentials/i.test(text)) return 'Email or password is incorrect. If you just created your account, please confirm your email first.';
    if (/email not confirmed/i.test(text)) return 'Please confirm your email using the link we sent you, then login.';
    if (/already registered|already exists/i.test(text)) return 'An account with this email already exists. Please login instead.';
    if (/rate limit|too many/i.test(text)) return 'Too many attempts. Please wait a few minutes and try again.';
    return text;
  }
  function showTab(which) {
    $('loginForm').classList.toggle('hidden', which !== 'login');
    $('signupForm').classList.toggle('hidden', which !== 'signup');
    $('loginTab').classList.toggle('active', which === 'login');
    $('signupTab').classList.toggle('active', which === 'signup');
  }
  $('loginTab').addEventListener('click', function () { showTab('login'); });
  $('signupTab').addEventListener('click', function () { showTab('signup'); });

  $('signupForm').addEventListener('submit', async function (event) {
    event.preventDefault();
    clearMessage();
    var mobile = $('signupMobile').value.replace(/[^+0-9]/g, '');
    if (mobile.replace(/\D/g, '').length < 10) { showMessage('Please enter a valid mobile number with country code.', 'err'); return; }
    setBusy(event.target, true);
    var result = await client.auth.signUp({
      email: $('signupEmail').value.trim(),
      password: $('signupPassword').value,
      options: {
        emailRedirectTo: window.location.origin + '/student.html',
        data: { full_name: $('signupName').value.trim(), mobile: mobile }
      }
    });
    setBusy(event.target, false);
    if (result.error) { showMessage(friendlyError(result.error), 'err'); return; }
    if (result.data && result.data.session) {
      showMessage('Account created. Welcome to Ayansh.', 'ok');
    } else {
      showMessage('Account created. Please check your email and tap the confirmation link, then login here.', 'ok');
      showTab('login');
    }
  });

  $('loginForm').addEventListener('submit', async function (event) {
    event.preventDefault();
    clearMessage();
    setBusy(event.target, true);
    var result = await client.auth.signInWithPassword({
      email: $('loginEmail').value.trim(),
      password: $('loginPassword').value
    });
    setBusy(event.target, false);
    if (result.error) showMessage(friendlyError(result.error), 'err');
  });

  $('forgotButton').addEventListener('click', async function () {
    var email = $('loginEmail').value.trim();
    if (!email) { showMessage('Enter your email above first, then tap Forgot password.', 'err'); return; }
    var result = await client.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + '/student.html'
    });
    if (result.error) showMessage(friendlyError(result.error), 'err');
    else showMessage('Password reset email sent. Please check your inbox.', 'ok');
  });

  $('resetForm').addEventListener('submit', async function (event) {
    event.preventDefault();
    var result = await client.auth.updateUser({ password: $('newPassword').value });
    if (result.error) { showMessage(friendlyError(result.error), 'err'); return; }
    $('resetForm').classList.add('hidden');
    showMessage('Password updated. You are logged in.', 'ok');
  });

  $('signOutButton').addEventListener('click', async function () {
    await client.auth.signOut();
  });

  $('profileForm').addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!currentUser) return;
    var result = await client.from('profiles').upsert({
      id: currentUser.id,
      full_name: $('profileName').value.trim(),
      mobile: $('profileMobile').value.trim(),
      email: currentUser.email || ''
    });
    if (result.error) showMessage(friendlyError(result.error), 'err');
    else { showMessage('Your details are saved.', 'ok'); loadDashboard(); }
  });

  $('applicationForm').addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!currentUser) return;
    setBusy(event.target, true);
    var result = await client.from('applications').insert({
      student_id: currentUser.id,
      destination: $('destination').value,
      course: $('course').value.trim(),
      intake: $('intake').value.trim(),
      status: 'submitted'
    });
    setBusy(event.target, false);
    if (result.error) { showMessage(friendlyError(result.error), 'err'); return; }
    event.target.reset();
    showMessage('Application submitted. Our team will review it and update your status here.', 'ok');
    loadDashboard();
  });

  $('documentForm').addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!currentUser) return;
    var file = $('documentFile').files[0];
    if (!file) return;
    var allowed = ['application/pdf','image/jpeg','image/png','image/webp'];
    if (allowed.indexOf(file.type) === -1) { showMessage('Please upload a PDF, JPG, PNG or WebP file.', 'err'); return; }
    if (file.size > 10485760) { showMessage('File is too large. Maximum size is 10 MB.', 'err'); return; }
    setBusy(event.target, true);
    var safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    var path = currentUser.id + '/' + Date.now() + '-' + safeName;
    var upload = await client.storage.from('student-documents').upload(path, file, { contentType: file.type, upsert: false });
    if (upload.error) { setBusy(event.target, false); showMessage(friendlyError(upload.error), 'err'); return; }
    var record = await client.from('documents').insert({
      student_id: currentUser.id,
      application_id: latestApplication ? latestApplication.id : null,
      document_type: $('documentType').value,
      file_name: file.name,
      storage_path: path,
      mime_type: file.type,
      size_bytes: file.size,
      status: 'uploaded'
    });
    setBusy(event.target, false);
    if (record.error) {
      await client.storage.from('student-documents').remove([path]);
      showMessage(friendlyError(record.error), 'err');
      return;
    }
    event.target.reset();
    showMessage('Document uploaded securely.', 'ok');
    loadDashboard();
  });

  function renderApplication(app) {
    var box = $('applicationStatus');
    box.textContent = '';
    latestApplication = app || null;
    if (!app) {
      var p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'No application yet. Submit your first application below and track its status here.';
      box.appendChild(p);
      return;
    }
    var title = document.createElement('p');
    var strong = document.createElement('strong');
    strong.textContent = app.course + ' - ' + app.destination;
    title.appendChild(strong);
    box.appendChild(title);
    var meta = document.createElement('p');
    meta.className = 'muted small';
    meta.textContent = 'Intake: ' + app.intake + ' | Submitted: ' + new Date(app.created_at).toLocaleDateString('en-GB');
    box.appendChild(meta);
    var pill = document.createElement('span');
    pill.className = 'pill';
    pill.textContent = STATUS_LABELS[app.status] || app.status;
    box.appendChild(pill);
    if (app.counsellor_notes) {
      var notes = document.createElement('p');
      notes.textContent = 'Counsellor note: ' + app.counsellor_notes;
      box.appendChild(notes);
    }
    var steps = document.createElement('div');
    steps.className = 'steps';
    var currentIndex = STATUS_STEPS.indexOf(app.status);
    STATUS_STEPS.forEach(function (step, index) {
      var item = document.createElement('span');
      item.className = 'step' + (currentIndex >= index ? ' done' : '');
      item.textContent = STATUS_LABELS[step];
      steps.appendChild(item);
    });
    box.appendChild(steps);
  }

  function renderDocuments(docs) {
    var box = $('documentList');
    box.textContent = '';
    var heading = document.createElement('h3');
    heading.textContent = 'My documents';
    box.appendChild(heading);
    if (!docs.length) {
      var empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'No documents uploaded yet.';
      box.appendChild(empty);
      return;
    }
    docs.forEach(function (doc) {
      var row = document.createElement('div');
      row.className = 'row';
      var left = document.createElement('div');
      var name = document.createElement('strong');
      name.textContent = DOC_LABELS[doc.document_type] || 'Document';
      left.appendChild(name);
      var detail = document.createElement('div');
      detail.className = 'muted small';
      detail.textContent = doc.file_name + ' | ' + doc.status.replace(/_/g, ' ');
      left.appendChild(detail);
      row.appendChild(left);
      var actions = document.createElement('div');
      var view = document.createElement('button');
      view.type = 'button';
      view.className = 'secondary';
      view.textContent = 'View';
      view.addEventListener('click', async function () {
        var signed = await client.storage.from('student-documents').createSignedUrl(doc.storage_path, 300);
        if (signed.error) showMessage(friendlyError(signed.error), 'err');
        else window.open(signed.data.signedUrl, '_blank', 'noopener');
      });
      var remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'secondary';
      remove.textContent = 'Delete';
      remove.addEventListener('click', async function () {
        if (!window.confirm('Delete this document?')) return;
        await client.storage.from('student-documents').remove([doc.storage_path]);
        var deleted = await client.from('documents').delete().eq('id', doc.id);
        if (deleted.error) showMessage(friendlyError(deleted.error), 'err');
        else { showMessage('Document deleted.', 'ok'); loadDashboard(); }
      });
      actions.appendChild(view);
      actions.appendChild(remove);
      row.appendChild(actions);
      box.appendChild(row);
    });
  }

  async function loadDashboard() {
    if (!currentUser) return;
    var profileResult = await client.from('profiles').select('*').eq('id', currentUser.id).maybeSingle();
    var profile = profileResult.data || {};
    var name = profile.full_name || (currentUser.user_metadata && currentUser.user_metadata.full_name) || 'Student';
    $('welcome').textContent = 'Welcome, ' + name;
    $('profileSummary').textContent = (currentUser.email || '') + (profile.mobile ? ' | ' + profile.mobile : '');
    $('profileName').value = profile.full_name || '';
    $('profileMobile').value = profile.mobile || '';

    var appResult = await client.from('applications').select('*').eq('student_id', currentUser.id).order('created_at', { ascending: false }).limit(1);
    if (appResult.error) showMessage(friendlyError(appResult.error), 'err');
    renderApplication(appResult.data && appResult.data[0] ? appResult.data[0] : null);

    var docResult = await client.from('documents').select('*').eq('student_id', currentUser.id).order('created_at', { ascending: false });
    if (docResult.error) showMessage(friendlyError(docResult.error), 'err');
    renderDocuments(docResult.data || []);
  }

  function renderAuth(session) {
    currentUser = session ? session.user : null;
    $('authCard').classList.toggle('hidden', !!currentUser);
    $('dashboard').classList.toggle('hidden', !currentUser);
    if (currentUser) loadDashboard();
  }

  client.auth.onAuthStateChange(function (event, session) {
    if (event === 'PASSWORD_RECOVERY') {
      $('authCard').classList.remove('hidden');
      $('loginForm').classList.add('hidden');
      $('signupForm').classList.add('hidden');
      $('resetForm').classList.remove('hidden');
      currentUser = session ? session.user : null;
      return;
    }
    renderAuth(session);
  });

  client.auth.getSession().then(function (result) {
    renderAuth(result.data ? result.data.session : null);
  });
})();
