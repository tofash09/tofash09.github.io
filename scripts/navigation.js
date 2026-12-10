(() => {
  const sections = ['index.html', 'about.html', 'dashboard.html', 'projects.html', 'upgrades.html', 'contact.html'];
  const directory = location.pathname.slice(0, location.pathname.lastIndexOf('/') + 1);
  const storageKey = 'portfolio.page-navigation.v2';
  const root = document.documentElement;
  const current = sectionFor(new URL(location.href));
  let movePill;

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
    return previous;
  }

  const navigation = performance.getEntriesByType('navigation')[0];
  const initialSection = setDirection(navigation?.type);

  document.addEventListener('DOMContentLoaded', () => {
    const nav = document.querySelector('.site-nav');
    const links = [...nav.querySelectorAll('a')];
    const selected = nav.querySelector('[aria-current="page"]');
    let source;

    function measurePill() {
      const bar = nav.getBoundingClientRect();
      const left = bar.left + nav.clientLeft;
      const top = bar.top + nav.clientTop;
      const target = selected.getBoundingClientRect();
      const start = source?.getBoundingClientRect() ?? target;

      nav.style.setProperty('--pill-x', `${target.left - left}px`);
      nav.style.setProperty('--pill-y', `${target.top - top}px`);
      nav.style.setProperty('--pill-width', `${target.width}px`);
      nav.style.setProperty('--pill-height', `${target.height}px`);
      nav.style.setProperty('--pill-start-x', `${start.left - left}px`);
      nav.style.setProperty('--pill-start-y', `${start.top - top}px`);
      nav.style.setProperty('--pill-start-width', `${start.width}px`);
      nav.style.setProperty('--pill-start-height', `${start.height}px`);
    }

    movePill = (from) => {
      nav.removeAttribute('data-pill-slide');
      source?.removeAttribute('data-pill-source');
      source = from === current ? undefined : links[from];
      measurePill();
      if (!source) return;

      source.setAttribute('data-pill-source', '');
      // Also restart the animation when restoring an already animated page.
      getComputedStyle(nav, '::before').animationName;
      nav.setAttribute('data-pill-slide', '');
    };

    nav.classList.add('has-indicator');
    movePill(initialSection);
    const resize = new ResizeObserver(measurePill);
    resize.observe(nav);
    for (const link of links) resize.observe(link);
  });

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
    const previous = setDirection('back_forward');
    movePill?.(previous);
  });
})();
