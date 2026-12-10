(() => {
  const sections = ['index.html', 'about.html', 'dashboard.html', 'projects.html', 'upgrades.html', 'contact.html'];
  const base = new URL('.', location.href);
  const storageKey = 'portfolio.page-navigation.v2';
  const root = document.documentElement;
  const cache = new Map();
  const styles = new Map();
  const scrollPositions = new Map();
  let current = sectionFor(new URL(location.href));
  let activeUrl = location.href;
  let pending = 0;
  let movePill;
  let unmount;

  function sectionFor(url) {
    if (url.protocol !== base.protocol || url.origin !== base.origin ||
        !url.pathname.startsWith(base.pathname)) return -1;
    return sections.indexOf(url.pathname.slice(base.pathname.length) || 'index.html');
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
      // Internal navigation still works without storage.
    }
  }

  function setMotion(previous) {
    root.dataset.pageMotion = previous < 0 || previous === current
      ? 'up'
      : previous < current ? 'left' : 'right';
  }

  function setEntryMotion(navigationType) {
    const last = readNavigation();
    const localLink = last?.next === current && Date.now() - last.clickedAt < 10000;
    const followReferrer = navigationType !== 'reload' && document.referrer;
    const referrer = followReferrer ? sectionFor(new URL(document.referrer)) : -1;
    const previous = localLink || navigationType === 'back_forward' ? last?.current ?? referrer : referrer;
    setMotion(previous);
    saveNavigation({ current });
    return previous;
  }

  function stylesheetUrls(page) {
    return [...page.querySelectorAll('head link[rel="stylesheet"]')]
      .map(link => new URL(link.getAttribute('href'), base).href);
  }

  function warmStyle(url) {
    if (styles.has(url)) return styles.get(url).ready;

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url;
    // Download the incoming CSS now without changing the displayed page.
    link.media = 'not all';
    const ready = new Promise((resolve, reject) => {
      link.addEventListener('load', resolve, { once: true });
      link.addEventListener('error', () => reject(new Error('Stylesheet not loaded')), { once: true });
    });
    styles.set(url, { link, ready });
    document.head.append(link);
    ready.catch(() => {
      styles.delete(url);
      link.remove();
    });
    return ready;
  }

  function readPage(page) {
    const main = page.querySelector('main#main');
    if (!main) throw new Error('Portfolio content not found');
    return {
      main: main.cloneNode(true),
      title: page.title,
      description: page.querySelector('meta[name="description"]')?.content ?? '',
      bodyClass: page.body.className,
      stylesheets: new Set(stylesheetUrls(page)),
    };
  }

  function preloadPage(index) {
    if (cache.has(index)) return cache.get(index);

    const request = fetch(new URL(sections[index], base))
      .then(response => {
        if (!response.ok) throw new Error('Portfolio page not loaded');
        return response.text();
      })
      .then(async html => {
        const page = readPage(new DOMParser().parseFromString(html, 'text/html'));
        await Promise.all([...page.stylesheets].map(warmStyle));

        // Decode the next page's images before exposing it to the viewer.
        const localImages = [...page.main.querySelectorAll('img[src]')]
          .map(asset => new URL(asset.getAttribute('src'), base))
          .filter(url => url.origin === base.origin && url.protocol === base.protocol);
        const images = localImages.map(url => {
          const image = new Image();
          image.src = url.href;
          return image.decode();
        });
        await Promise.allSettled(images);
        return page;
      });

    cache.set(index, request);
    request.catch(() => cache.delete(index));
    return request;
  }

  function configurePill(initialSection) {
    const nav = document.querySelector('.site-nav');
    const header = nav.closest('.site-header');
    const links = [...nav.querySelectorAll('a')];
    let source;

    function measurePill() {
      const bar = nav.getBoundingClientRect();
      const left = bar.left + nav.clientLeft;
      const top = bar.top + nav.clientTop;
      const target = links[current].getBoundingClientRect();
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
      nav.querySelector('[aria-current]')?.removeAttribute('aria-current');
      links[current].setAttribute('aria-current', 'page');
      source = from === current ? undefined : links[from];
      measurePill();
      if (!source) return;

      source.setAttribute('data-pill-source', '');
      // Flush the removed animation, including when returning via browser history.
      getComputedStyle(nav, '::before').animationName;
      nav.setAttribute('data-pill-slide', '');
    };

    nav.classList.add('has-indicator');
    movePill(initialSection);
    function measureHeader() {
      root.style.setProperty('--site-header-height', `${header.offsetHeight}px`);
    }

    measureHeader();
    const resize = new ResizeObserver(() => {
      measurePill();
      measureHeader();
    });
    resize.observe(header);
    resize.observe(nav);
    for (const link of links) resize.observe(link);
  }

  function mountPage(main) {
    if (main.querySelector('#home-lab')) {
      unmount = window.mountHomeLab?.(main);
    } else if (main.querySelector('[data-garage]')) {
      unmount = window.mountGarage?.(main);
    }
  }

  function scrollToPage(url, main, restore) {
    const saved = restore ? scrollPositions.get(url.href) : undefined;
    if (saved !== undefined) {
      window.scrollTo({ top: saved, behavior: 'instant' });
      return;
    }

    const anchor = url.hash ? document.getElementById(url.hash.slice(1)) : null;
    if (anchor && main.contains(anchor)) {
      anchor.scrollIntoView({ behavior: 'instant' });
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }

  function usesTrackFinish(url, main) {
    return url.hash === '#server-pit-stop' && main.querySelector('#server-pit-stop') &&
      typeof window.mountHomeLab === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  async function openPage(url, restore = false) {
    const next = sectionFor(url);
    const request = ++pending;

    try {
      const page = await preloadPage(next);
      if (request !== pending) return;

      if (!restore) {
        scrollPositions.set(location.href, window.scrollY);
        history.pushState(null, '', url);
      } else {
        scrollPositions.set(activeUrl, window.scrollY);
      }

      const previous = current;
      current = next;
      activeUrl = url.href;
      unmount?.();
      unmount = undefined;

      for (const [href, style] of styles) {
        style.link.media = page.stylesheets.has(href) ? 'all' : 'not all';
      }
      document.body.className = page.bodyClass;
      document.title = page.title;
      document.querySelector('meta[name="description"]').content = page.description;
      root.setAttribute('data-live-navigation', '');
      setMotion(previous);
      movePill(previous);

      const main = document.importNode(page.main, true);
      document.querySelector('main#main').replaceWith(main);
      const needsAnchor = url.hash && (!restore || !scrollPositions.has(url.href));
      // Home Lab positions its finish on a painted track, not at its HTML layout offset.
      if (needsAnchor && !usesTrackFinish(url, main)) scrollToPage(url, main, restore);
      mountPage(main);
      if (!needsAnchor) scrollToPage(url, main, restore);
      if (!restore && !url.hash) {
        main.tabIndex = -1;
        main.focus({ preventScroll: true });
      }
      saveNavigation({ current });
    } catch {
      if (request !== pending) return;

      // Some browsers restrict local file requests. The plain HTML links still work.
      saveNavigation({ current, next, clickedAt: Date.now() });
      if (restore) location.reload();
      else location.assign(url);
    }
  }

  const navigation = performance.getEntriesByType('navigation')[0];
  const initialSection = setEntryMotion(navigation?.type);

  document.addEventListener('DOMContentLoaded', () => {
    configurePill(initialSection);
    for (const link of document.querySelectorAll('head link[rel="stylesheet"]')) {
      styles.set(link.href, { link, ready: Promise.resolve() });
    }
    const original = readPage(document);
    cache.set(current, Promise.resolve(original));
    history.scrollRestoration = 'manual';

    mountPage(document.querySelector('main'));
    const sprites = new Image();
    sprites.src = new URL('assets/lab/mcqueen-directions.png', base).href;
    for (const [index] of sections.entries()) preloadPage(index).catch(() => {});
  });

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey) return;

    const link = event.target.closest?.('a[href]');
    if (!movePill || !link || link.hasAttribute('download') ||
        (link.target && link.target.toLowerCase() !== '_self')) return;
    const url = new URL(link.href);
    const next = sectionFor(url);
    if (next < 0) return;
    if (next === current) {
      ++pending;
      scrollPositions.set(location.href, window.scrollY);
      if (url.hash) return;

      event.preventDefault();
      if (url.href !== location.href) history.pushState(null, '', url);
      activeUrl = url.href;
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }

    event.preventDefault();
    openPage(url);
  });

  window.addEventListener('popstate', () => {
    const url = new URL(location.href);
    const next = sectionFor(url);
    if (next >= 0 && next !== current) {
      openPage(url, true);
    } else {
      ++pending;
      scrollPositions.set(activeUrl, window.scrollY);
      activeUrl = url.href;
      const main = document.querySelector('main');
      if (!usesTrackFinish(url, main)) scrollToPage(url, main, true);
    }
  });

  window.addEventListener('hashchange', () => {
    if (sectionFor(new URL(location.href)) === current) activeUrl = location.href;
  });

  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    root.dataset.pageMotion = 'none';
    getComputedStyle(document.querySelector('main')).animationName;
    movePill?.(setEntryMotion('back_forward'));
  });
})();
