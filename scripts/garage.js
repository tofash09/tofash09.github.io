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
  let selected;
  let nextDrive = 0;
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
    selected?.classList.remove('is-selected');
    workshop.classList.remove('is-driving');
    for (const variable of ['--garage-car-x', '--garage-car-y', '--garage-car-scale']) {
      car.style.removeProperty(variable);
    }
  }

  function driveTo(link) {
    const drive = ++nextDrive;
    selected?.classList.remove('is-selected');
    selected = link;
    selected.classList.add('is-selected');
    workshop.classList.add('is-driving');

    const bounds = workshop.getBoundingClientRect();
    const target = link.getBoundingClientRect();
    const scale = 0.56;
    const x = target.left + target.width / 2 - bounds.left;
    const y = Math.min(bounds.height * 0.86,
      destinations.getBoundingClientRect().bottom - bounds.top + car.offsetHeight * scale / 2 + 12);
    car.style.setProperty('--garage-car-x', `${x / bounds.width * 100}%`);
    car.style.setProperty('--garage-car-y', `${y / bounds.height * 100}%`);
    car.style.setProperty('--garage-car-scale', scale);

    // Wait for the actual drive rather than imposing a separate delay in reduced motion.
    getComputedStyle(car).left;
    const travel = car.getAnimations().filter(animation => animation.transitionProperty);
    Promise.allSettled(travel.map(animation => animation.finished)).then(() => {
      if (!signal.aborted && drive === nextDrive) openProject(link, true);
    });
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
    if (dialog.open) dialog.close();
  };
};
