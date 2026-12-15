(() => {
  const androidAppWebView = /Android/i.test(navigator.userAgent) && /\bwv\b/i.test(navigator.userAgent);
  if (androidAppWebView || matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;

  let installPrompt;
  let installPanel;
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const dismissKey = 'meme-install-dismissed';
  function dismissed() {
    try { return localStorage.getItem(dismissKey) === '1'; } catch { return false; }
  }

  function showInstallControl() {
    if (!document.body || installPanel || dismissed()) return;

    installPanel = document.createElement('aside');
    installPanel.className = 'adam-install';
    installPanel.dir = document.documentElement.dir;
    const localized = value => window.siteTranslation?.(value, document.documentElement.lang) || value;
    const install = document.createElement('button');
    install.type = 'button';
    install.textContent = localized('ثبّت MEME');
    const instructions = document.createElement('p');
    instructions.hidden = true;
    instructions.setAttribute('role', 'status');

    install.addEventListener('click', async () => {
      if (!installPrompt) {
        instructions.textContent = localized(appleMobile
          ? 'افتح الموقع في Safari، واضغط مشاركة، ثم إضافة إلى الشاشة الرئيسية.'
          : 'من قائمة المتصفح اختَر تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية.');
        instructions.hidden = false;
        return;
      }
      const prompt = installPrompt;
      installPrompt = undefined;
      install.disabled = true;
      try {
        await prompt.prompt();
      } catch {
        instructions.textContent = localized('من قائمة المتصفح اختَر تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية.');
        instructions.hidden = false;
        return;
      } finally {
        install.disabled = false;
      }
    });

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'adam-install-close';
    close.textContent = '×';
    close.setAttribute('aria-label', localized('إخفاء زر التثبيت'));
    close.addEventListener('click', () => {
      try { localStorage.setItem(dismissKey, '1'); } catch { /* Hide for this visit only. */ }
      installPanel.remove();
    });

    installPanel.append(install, close, instructions);
    const header = document.querySelector('body > header');
    if (header) header.after(installPanel);
    else document.body.prepend(installPanel);
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    if (installPanel) installPanel.querySelector('button').hidden = false;
    showInstallControl();
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = undefined;
    installPanel?.remove();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', showInstallControl, {once: true});
  } else {
    showInstallControl();
  }
})();
