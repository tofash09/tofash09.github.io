window.mountGarage = function mountGarage(main) {
  const stage = main.querySelector('[data-garage]');
  const dialog = main.querySelector('[data-garage-dialog]');
  if (!stage || typeof dialog?.showModal !== 'function') return;

  const arrival = stage.querySelector('[data-garage-arrival]');
  const workshop = stage.querySelector('.garage-workshop');
  const destinations = workshop.querySelector('.garage-workshop__projects');
  const car = workshop.querySelector('[data-garage-car]');
  const fallback = main.querySelector('[data-garage-fallback]');
  const detail = dialog.querySelector('[data-garage-detail]');
  const back = dialog.querySelector('[data-garage-back]');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const garagePath = location.pathname;
  const events = new AbortController();
  const { signal } = events;
  const spriteLastFrame = 11;
  let selected;
  let driveFrame;
  let carHeading = 0;
  let returningFromHistory = false;

  const links = [...destinations.querySelectorAll('[data-garage-project]')];
  const articles = new Map([...fallback.querySelectorAll('.project[id]')]
    .map(article => [article.id, article]));

  function enterWorkshop() {
    if (signal.aborted) return;
    stage.classList.remove('is-garage-arriving');
    stage.classList.add('is-garage-entered');
    workshop.inert = false;
  }

  function openProject(link, recordVisit = false) {
    const project = link.dataset.garageProject;
    const original = articles.get(project);
    if (!original) return;

    if (recordVisit) history.pushState({ ...history.state, garageProject: project }, '');
    selected = link;
    const article = original.cloneNode(true);
    article.removeAttribute('id');
    const heading = article.querySelector('h2');
    heading.id = 'garage-detail-title';
    dialog.setAttribute('aria-labelledby', heading.id);
    dialog.dataset.project = project;
    detail.replaceChildren(article);
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }

  function clearRoute() {
    cancelAnimationFrame(driveFrame);
    driveFrame = undefined;
    carHeading = 0;
    selected?.classList.remove('is-selected');
    for (const variable of ['--garage-car-x', '--garage-car-y', '--garage-car-scale',
      '--garage-car-frame', '--garage-car-facing']) {
      car.style.removeProperty(variable);
    }
  }

  function cubic(start, bendOut, bendIn, end, t) {
    const u = 1 - t;
    return u ** 3 * start + 3 * u * u * t * bendOut + 3 * u * t * t * bendIn + t ** 3 * end;
  }

  function tangent(start, bendOut, bendIn, end, t) {
    const u = 1 - t;
    return 3 * u * u * (bendOut - start) + 6 * u * t * (bendIn - bendOut) + 3 * t * t * (end - bendIn);
  }

  function driveTo(link) {
    cancelAnimationFrame(driveFrame);
    selected?.classList.remove('is-selected');
    selected = link;
    selected.classList.add('is-selected');
    if (reducedMotion.matches) {
      openProject(link, true);
      return;
    }
    const bounds = workshop.getBoundingClientRect();
    const target = link.getBoundingClientRect();
    const current = car.getBoundingClientRect();
    const startX = current.left + current.width / 2 - bounds.left;
    const startY = current.top + current.height / 2 - bounds.top;
    const startScale = Number(car.style.getPropertyValue('--garage-car-scale')) || 1;
    const scale = 0.56;
    const endX = target.left + target.width / 2 - bounds.left;
    const endY = Math.min(bounds.height * 0.75,
      destinations.getBoundingClientRect().bottom - bounds.top + car.offsetHeight * scale / 2 + 12);
    const turnSpace = Math.max(0, Math.min(72, (startY - endY) * 0.38));
    const bendX = startX + Math.sin(carHeading) * turnSpace;
    const bendY = startY - Math.cos(carHeading) * turnSpace;
    const approachY = endY + turnSpace;
    const duration = 630 + Math.min(320, Math.abs(endX - startX) * 1.25);
    let started;

    function steer(now) {
      if (signal.aborted) return;
      started ??= now;
      const elapsed = now - started;
      if (reducedMotion.matches) {
        driveFrame = undefined;
        openProject(link, true);
        return;
      }

      const progress = Math.min(1, elapsed / duration);
      const t = progress * progress * (3 - 2 * progress);
      const x = cubic(startX, bendX, endX, endX, t);
      const y = cubic(startY, bendY, approachY, endY, t);
      const dx = tangent(startX, bendX, endX, endX, t);
      const dy = tangent(startY, bendY, approachY, endY, t);
      if (progress === 1) carHeading = 0;
      else if (dx || dy) carHeading = Math.atan2(dx, -dy);
      const pose = Math.round(Math.abs(carHeading) * spriteLastFrame / Math.PI);
      const facing = carHeading < 0 && pose > 0 && pose < spriteLastFrame ? -1 : 1;

      car.style.setProperty('--garage-car-x', `${x / bounds.width * 100}%`);
      car.style.setProperty('--garage-car-y', `${y / bounds.height * 100}%`);
      car.style.setProperty('--garage-car-scale', startScale + (scale - startScale) * t);
      car.style.setProperty('--garage-car-frame', pose);
      car.style.setProperty('--garage-car-facing', facing);
      if (elapsed >= duration + 85) {
        driveFrame = undefined;
        openProject(link, true);
      } else {
        driveFrame = requestAnimationFrame(steer);
      }
    }

    driveFrame = requestAnimationFrame(steer);
  }

  destinations.addEventListener('click', event => {
    const link = event.target.closest('a[data-garage-project]');
    if (!link || workshop.inert || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey) return;

    event.preventDefault();
    driveTo(link);
  }, { signal });

  back.addEventListener('click', () => dialog.close(), { signal });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    }
  }, { signal });
  dialog.addEventListener('close', () => {
    const returnTo = selected;
    clearRoute();
    selected = undefined;
    detail.replaceChildren();
    returnTo?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    returnTo?.focus({ preventScroll: true });
    if (returningFromHistory) {
      returningFromHistory = false;
    } else if (history.state?.garageProject) {
      history.back();
    } else if (returnTo?.hash === location.hash) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
  }, { signal });

  function projectFromHistory() {
    return links.find(link => link.dataset.garageProject === history.state?.garageProject ||
      link.hash === location.hash);
  }

  window.addEventListener('popstate', () => {
    if (location.pathname !== garagePath) return;
    const project = projectFromHistory();
    if (project) {
      enterWorkshop();
      openProject(project);
    } else if (dialog.open) {
      returningFromHistory = true;
      dialog.close();
    }
  }, { signal });

  stage.hidden = false;
  fallback.hidden = true;

  const direct = projectFromHistory();
  if (reducedMotion.matches || direct) {
    enterWorkshop();
    if (direct) openProject(direct);
  } else {
    workshop.inert = true;
    stage.classList.add('is-garage-arriving');
    const driveIn = arrival.querySelector('.pixel-scene__car').getAnimations()
      .find(animation => animation.animationName === 'pull-into-pixel-garage');
    if (driveIn) driveIn.finished.then(enterWorkshop, enterWorkshop);
    else enterWorkshop();
  }

  return () => {
    events.abort();
    cancelAnimationFrame(driveFrame);
    if (dialog.open) dialog.close();
  };
};
