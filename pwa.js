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

  function showInstallButton() {
    if (installButton || isInstalled() || !deferredPrompt) return;
    installButton = document.createElement('button');
    installButton.type = 'button';
    installButton.textContent = 'Install Ayansh app';
    installButton.setAttribute('aria-label', 'Install Ayansh Overseas Consultancy app');
    installButton.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:9999;padding:12px 18px;border:0;border-radius:999px;background:#101d3b;color:#fff;font:600 15px system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.28);cursor:pointer';
    installButton.addEventListener('click', async function () {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      installButton.remove();
      installButton = null;
    });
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
})();
