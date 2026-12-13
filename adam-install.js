(() => {
  const androidAppWebView = /Android/i.test(navigator.userAgent) && /\bwv\b/i.test(navigator.userAgent);
  if (androidAppWebView || matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;

  let installPrompt;
  let installPanel;
  const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function showInstallControl() {
    if (!document.body || installPanel) return;

    installPanel = document.createElement('aside');
    installPanel.className = 'adam-install';
    installPanel.dir = 'rtl';
    const install = document.createElement('button');
    install.type = 'button';
    install.textContent = 'ثبّت MEME';
    const instructions = document.createElement('p');
    instructions.hidden = true;
    instructions.setAttribute('role', 'status');

    install.addEventListener('click', async () => {
      if (!installPrompt) {
        instructions.textContent = appleMobile
          ? 'افتح الموقع في Safari، واضغط مشاركة، ثم إضافة إلى الشاشة الرئيسية.'
          : 'افتح قائمة Chrome (⋮)، ثم اختر تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية.';
        instructions.hidden = false;
        return;
      }
      const prompt = installPrompt;
      installPrompt = undefined;
      install.disabled = true;
      try {
        await prompt.prompt();
      } catch {
        instructions.textContent = 'يمكنك محاولة التثبيت من قائمة المتصفح.';
        instructions.hidden = false;
        return;
      } finally {
        install.disabled = false;
      }
    });

    installPanel.append(install, instructions);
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
