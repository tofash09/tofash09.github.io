(() => {
  const sections = ['index.html', 'about.html', 'projects.html'];
  const directory = location.pathname.slice(0, location.pathname.lastIndexOf('/') + 1);
  const storageKey = 'portfolio.page-navigation';
  const root = document.documentElement;
  const current = sectionFor(new URL(location.href));

  function sectionFor(url) {
    if (url.protocol !== location.protocol || url.origin !== location.origin ||
        !url.pathname.startsWith(directory)) return -1;
    return sections.indexOf(url.pathname.slice(directory.length) || 'index.html');
  }

  function readNavigation() {
    try {
      return JSON.parse(sessionStorage.getItem(storageKey));
    } catch {
      return null;
    }
  }

  function saveNavigation(state) {
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // The referrer still works when storage is unavailable on the hosted site.
    }
  }

  function setDirection(navigationType) {
    const last = readNavigation();
    const localLink = last?.next === current && Date.now() - last.clickedAt < 10000;
    const followReferrer = navigationType !== 'reload' && document.referrer;
    const referrer = followReferrer ? sectionFor(new URL(document.referrer)) : -1;
    const previous = localLink || navigationType === 'back_forward' ? last?.current ?? referrer : referrer;
    root.dataset.pageMotion = previous < 0 || previous === current
      ? 'up'
      : previous < current ? 'left' : 'right';
    saveNavigation({ current });
  }

  const navigation = performance.getEntriesByType('navigation')[0];
  setDirection(navigation?.type);

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey) return;

    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target.toLowerCase() !== '_self')) return;
    const next = sectionFor(new URL(link.href));
    if (next < 0 || next === current) return;

    saveNavigation({ current, next, clickedAt: Date.now() });
  });

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;

    root.dataset.pageMotion = 'none';
    // A cached page can return with the same direction; restart its finished animation.
    getComputedStyle(document.querySelector('main')).animationName;
    setDirection('back_forward');
  });
})();
