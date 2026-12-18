(function () {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () {});
    });
  }

  var deferredPrompt = null;
  var installButton = null;

  function isInstalled() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }

  function isSmallScreen() {
    return window.matchMedia('(max-width: 760px)').matches;
  }

  function installHelp() {
    var ua = navigator.userAgent || '';
    if (/iphone|ipad|ipod/i.test(ua)) {
      return 'On iPhone or iPad: tap the Share button in Safari, then tap "Add to Home Screen", then tap "Add".';
    }
    return 'On Android: open the browser menu (three dots), then tap "Install app" or "Add to Home screen". On a computer: click the install icon in the address bar.';
  }

  async function startInstall() {
    if (isInstalled()) {
      alert('The Ayansh app is already installed on this device.');
      return;
    }
    if (!deferredPrompt) {
      alert(installHelp());
      return;
    }
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (installButton) installButton.remove();
    installButton = null;
  }

  function showInstallButton() {
    if (installButton || isInstalled() || !deferredPrompt || isSmallScreen()) return;
    installButton = document.createElement('button');
    installButton.type = 'button';
    installButton.textContent = 'Install Ayansh app';
    installButton.setAttribute('aria-label', 'Install Ayansh Overseas Consultancy app');
    installButton.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9998;padding:12px 18px;border:0;border-radius:999px;background:#101d3b;color:#fff;font:600 15px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.28);cursor:pointer';
    installButton.addEventListener('click', startInstall);
    document.body.appendChild(installButton);
  }

  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    deferredPrompt = event;
    showInstallButton();
  });

  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    if (installButton) installButton.remove();
    installButton = null;
  });

  var WHATSAPP = 'https://wa.me/919701718181?text=' + encodeURIComponent('Hello Ayansh Overseas Consultancy, I would like guidance about studying in the UK.');
  var QUICK = [
    { icon: '\u2302', label: 'Home', href: '/' },
    { icon: '\uD83C\uDDEC\uD83C\uDDE7', label: "UK Master's", href: '/masters-in-uk.html' },
    { icon: '\u2713', label: 'Student', href: '/student.html' },
    { icon: '\uD83D\uDCAC', label: 'WhatsApp', href: WHATSAPP },
    { icon: '\u2630', label: 'More', action: 'more' }
  ];
  var MORE = [
    { icon: '\uD83D\uDCF1', label: 'Student login / my application', href: '/student.html' }, { icon: '📱', label: 'Install Ayansh app', action: 'install' },
    { icon: '\uD83D\uDCAC', label: 'Chat on WhatsApp', href: WHATSAPP },
    { icon: '\u260E', label: 'Call India: +91 97017 18181', href: 'tel:+919701718181' },
    { icon: '\u260E', label: 'Call UK: +44 7366 656656', href: 'tel:+447366656656' },
    { icon: '\u2709', label: 'Email us', href: 'mailto:ayanshoverseasconsultancy@gmail.com' },
    { icon: '\u2713', label: 'Start free assessment', href: '/#checker' },
    { icon: '\uD83C\uDDEC\uD83C\uDDE7', label: "Master's in the UK", href: '/masters-in-uk.html' },
    { icon: '\uD83D\uDC64', label: 'Meet our director', href: '/#director' },
    { icon: '\uD83C\uDF0D', label: 'Destinations', href: '/#destinations' },
    { icon: '\uD83E\uDDED', label: 'Our services', href: '/#services' },
    { icon: '\uD83D\uDCCB', label: 'How it works', href: '/#process' },
    { icon: '?', label: 'FAQs', href: '/#faq' },
    { icon: '\u2709', label: 'Contact us', href: '/#contact' }
  ];

  function el(tag, css, text) {
    var node = document.createElement(tag);
    if (css) node.style.cssText = css;
    if (text) node.textContent = text;
    return node;
  }

  function buildEasyOptions() {
    if (document.getElementById('ayansh-easy-bar')) return;
    if (!isSmallScreen() && !isInstalled()) return;

    var style = el('style');
    style.textContent = '@media (max-width:760px){body{padding-bottom:84px!important}}' +
      '#ayansh-easy-bar a,#ayansh-easy-bar button{-webkit-tap-highlight-color:transparent}' +
      '#ayansh-easy-bar a:active,#ayansh-easy-bar button:active{background:#1d3266}';
    document.head.appendChild(style);

    var sheet = el('div', 'position:fixed;inset:0;z-index:10000;background:rgba(7,17,40,.55);display:none');
    sheet.id = 'ayansh-easy-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Ayansh easy options');
    var panel = el('div', 'position:absolute;left:0;right:0;bottom:0;max-height:82vh;overflow:auto;background:#fff;border-radius:20px 20px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom));font-family:system-ui,sans-serif');
    var heading = el('div', 'display:flex;align-items:center;justify-content:space-between;margin-bottom:8px');
    heading.appendChild(el('strong', 'font-size:19px;color:#101d3b', 'Easy options'));
    var close = el('button', 'border:0;background:#eef1f7;color:#101d3b;width:40px;height:40px;border-radius:50%;font-size:20px;cursor:pointer', '\u00D7');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close easy options');
    heading.appendChild(close);
    panel.appendChild(heading);
    panel.appendChild(el('p', 'margin:0 0 12px;color:#4a5568;font-size:14px', 'Tap an option. We reply on WhatsApp and guide you step by step.'));

    MORE.forEach(function (item) {
      var row = el(item.action ? 'button' : 'a', 'display:flex;align-items:center;gap:14px;width:100%;box-sizing:border-box;padding:15px 14px;margin:0 0 8px;border:1px solid #e2e6ef;border-radius:14px;background:#f8f9fc;color:#101d3b;font:600 16px system-ui,sans-serif;text-align:left;text-decoration:none;cursor:pointer');
      if (item.href) row.href = item.href;
      if (item.action) row.type = 'button';
      row.appendChild(el('span', 'font-size:20px;width:28px;text-align:center', item.icon));
      row.appendChild(el('span', '', item.label));
      row.addEventListener('click', function () {
        sheet.style.display = 'none';
        if (item.action === 'install') startInstall();
      });
      panel.appendChild(row);
    });
    sheet.appendChild(panel);
    sheet.addEventListener('click', function (event) {
      if (event.target === sheet) sheet.style.display = 'none';
    });
    close.addEventListener('click', function () { sheet.style.display = 'none'; });
    document.body.appendChild(sheet);

    var bar = el('nav', 'position:fixed;left:0;right:0;bottom:0;z-index:9999;display:flex;background:#101d3b;padding-bottom:env(safe-area-inset-bottom);box-shadow:0 -4px 20px rgba(0,0,0,.25);font-family:system-ui,sans-serif');
    bar.id = 'ayansh-easy-bar';
    bar.setAttribute('aria-label', 'Ayansh easy options');
    QUICK.forEach(function (item) {
      var link = el(item.action ? 'button' : 'a', 'flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:64px;padding:8px 2px;border:0;background:transparent;color:#fff;font:600 12px system-ui,sans-serif;text-decoration:none;cursor:pointer');
      if (item.href) link.href = item.href;
      if (item.action) link.type = 'button';
      link.setAttribute('aria-label', item.label);
      link.appendChild(el('span', 'font-size:21px;line-height:1', item.icon));
      link.appendChild(el('span', '', item.label));
      if (item.action === 'more') {
        link.addEventListener('click', function () { sheet.style.display = 'block'; });
      }
      bar.appendChild(link);
    });
    document.body.appendChild(bar);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildEasyOptions);
  } else {
    buildEasyOptions();
  }
})();
