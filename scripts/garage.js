window.mountGarage = function mountGarage(main) {
  const stage = main.querySelector('[data-garage]');
  const dialog = main.querySelector('[data-garage-dialog]');
  if (!stage || typeof dialog?.showModal !== 'function') return;

  const arrival = stage.querySelector('[data-garage-arrival]');
  const workshop = stage.querySelector('.garage-workshop');
  const destinations = workshop.querySelector('.garage-workshop__projects');
  const car = workshop.querySelector('[data-garage-car]');
  const wheels = [...car.querySelectorAll('.garage-workshop__wheel')];
  const trail = workshop.querySelector('[data-garage-trail]');
  const fallback = main.querySelector('[data-garage-fallback]');
  const detail = dialog.querySelector('[data-garage-detail]');
  const detailCar = dialog.querySelector('.garage-detail__car');
  const eyes = [...detailCar.querySelectorAll('.garage-detail__eye')];
  const back = dialog.querySelector('[data-garage-back]');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const garagePath = location.pathname;
  const events = new AbortController();
  const { signal } = events;
  // Tire centers in the atlas's 32 × 24 cells, before mirroring.
  const tireCenters = [
    [[6, 21], [26, 21]], [[6, 20], [24, 21]], [[6, 20], [22, 21]],
    [[20.4, 20.1], [28.6, 17]], [[13, 20], [29, 17.5]], [[12.5, 20], [28, 18.5]],
    [[6.5, 20], [24.5, 19]], [[6.1, 19], [25.1, 19]], [[5.6, 19], [22.1, 20]],
    [[4.1, 18], [14.6, 20]], [[9.7, 21], [27, 21]], [[6.5, 21], [26.5, 21]],
  ];
  const spriteLastFrame = tireCenters.length - 1;
  let selected;
  let driveFrame;
  let gazeFrame;
  let pointer;
  let wheelSpin = 0;
  let carHeading = 0;
  let returningFromHistory = false;

  const links = [...destinations.querySelectorAll('[data-garage-project]')];
  const articles = new Map([...fallback.querySelectorAll('.project[id]')]
    .map(article => [article.id, article]));

  function enterWorkshop() {
    if (signal.aborted) return;
    window.removeEventListener('scroll', startWhenVisible);
    stage.classList.remove('is-garage-waiting', 'is-garage-arriving');
    stage.classList.add('is-garage-entered');
    workshop.inert = false;
  }

  let scrollStart = window.scrollY;

  function startWhenVisible() {
    scrollStart = Math.min(scrollStart, window.scrollY);
    if (window.scrollY - scrollStart < 12) return;

    const scene = arrival.querySelector('.pixel-scene--garage').getBoundingClientRect();
    const headerBottom = document.querySelector('.site-header').getBoundingClientRect().bottom;
    const visible = Math.min(scene.bottom, window.innerHeight) - Math.max(scene.top, headerBottom);
    if (visible < Math.min(scene.height * 0.7, (window.innerHeight - headerBottom) * 0.7)) return;

    window.removeEventListener('scroll', startWhenVisible);
    stage.classList.remove('is-garage-waiting');
    stage.classList.add('is-garage-arriving');
    const driveIn = arrival.querySelector('.pixel-scene__car').getAnimations()
      .find(animation => animation.animationName === 'pull-into-pixel-garage');
    if (driveIn) driveIn.finished.then(enterWorkshop, enterWorkshop);
    else enterWorkshop();
  }

  function queueGaze() {
    if (!pointer || !dialog.open || reducedMotion.matches || gazeFrame !== undefined) return;
    gazeFrame = requestAnimationFrame(() => {
      gazeFrame = undefined;
      if (!pointer || !dialog.open || reducedMotion.matches) return;

      const [near, far] = eyes.map(eye => eye.getBoundingClientRect());
      const dx = pointer.x - (near.left + near.width / 2 + far.left + far.width / 2) / 2;
      const dy = pointer.y - (near.top + near.height / 2 + far.top + far.height / 2) / 2;
      const reach = Math.max(38, detailCar.clientWidth * 0.32, Math.hypot(dx, dy));
      // Snap to the sprite grid. The narrow eye cutouts only allow one cell of travel.
      const lookX = Math.abs(dx) > reach * 0.45 ? Math.sign(dx) : 0;
      const lookY = !lookX && dy > reach * 0.68 ? 1 : 0;
      detailCar.style.setProperty('--garage-gaze-x', lookX);
      detailCar.style.setProperty('--garage-gaze-y', lookY);
    });
  }

  function resetGaze() {
    cancelAnimationFrame(gazeFrame);
    gazeFrame = undefined;
    detailCar.style.removeProperty('--garage-gaze-x');
    detailCar.style.removeProperty('--garage-gaze-y');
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
    queueGaze();
  }

  function clearRoute() {
    cancelAnimationFrame(driveFrame);
    driveFrame = undefined;
    carHeading = 0;
    wheelSpin = 0;
    car.classList.remove('is-rolling');
    trail.replaceChildren();
    selected?.classList.remove('is-selected');
    for (const variable of ['--garage-car-x', '--garage-car-y', '--garage-car-scale',
      '--garage-car-frame', '--garage-car-facing', '--garage-wheel-turn', '--garage-wheel-tread']) {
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

  function alignWheels(pose, facing) {
    const endOn = pose < 3 || pose > 9;
    for (const [index, wheel] of wheels.entries()) {
      const [x, y] = tireCenters[pose][index];
      wheel.toggleAttribute('data-tread', endOn);
      wheel.style.setProperty('--wheel-x', `${(facing < 0 ? 32 - x : x) / 32 * 100}%`);
      wheel.style.setProperty('--wheel-y', `${y / 24 * 100}%`);
      wheel.style.setProperty('--wheel-width', endOn ? '11.5%' : '10.5%');
      wheel.style.setProperty('--wheel-height', endOn ? '10.8%' : '16%');
    }
  }

  function leavePuff(x, y, bounds, spriteWidth, tire = 0) {
    const noseX = Math.sin(carHeading);
    const noseY = -Math.cos(carHeading);
    const tail = spriteWidth * 0.29;
    const puff = document.createElement('span');
    puff.className = 'garage-workshop__puff';
    if (tire) puff.classList.add('garage-workshop__puff--tire');
    const offset = tire * spriteWidth * 0.23;
    puff.style.left = `${(x - noseX * tail - noseY * offset) / bounds.width * 100}%`;
    puff.style.top = `${(y - noseY * tail * 0.42 + noseX * offset + spriteWidth * (tire ? 0.18 : 0.13)) / bounds.height * 100}%`;
    puff.style.setProperty('--puff-x', `${-noseX * 12 + tire * 8}px`);
    puff.style.setProperty('--puff-y', `${-4 - noseY * 8}px`);
    puff.addEventListener('animationend', () => puff.remove(), { once: true });
    puff.addEventListener('animationcancel', () => puff.remove(), { once: true });
    if (trail.children.length >= 10) trail.firstElementChild.remove();
    trail.append(puff);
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
    const spriteWidth = car.offsetWidth;
    const startScale = Number(car.style.getPropertyValue('--garage-car-scale')) || 1;
    const endScale = link.dataset.garageProject === 'hour-of-code' ? 0.92 : 1;
    const startX = current.left + current.width / 2 - bounds.left;
    const startY = current.top + current.height / 2 - bounds.top;
    const endX = target.left + target.width / 2 - bounds.left;
    const straight = Math.abs(endX - startX) < spriteWidth * 0.12;
    const endY = Math.min(bounds.height * (straight ? 0.69 : 0.75),
      destinations.getBoundingClientRect().bottom - bounds.top + car.offsetHeight * 0.18 + 8);
    const turnSpace = Math.max(0, Math.min(72, (startY - endY) * 0.38));
    const bendX = startX + Math.sin(carHeading) * turnSpace;
    const bendY = startY - Math.cos(carHeading) * turnSpace;
    const approachY = endY + turnSpace;
    const duration = 630 + Math.min(320, Math.abs(endX - startX) * 1.25);
    let started;
    let lastX = startX;
    let lastY = startY;
    let distance = 0;
    let nextPuff = 5;
    const puffSpacing = straight ? Math.max(7, spriteWidth * 0.036) : Math.max(11, spriteWidth * 0.08);
    let lastPose;
    let lastFacing;

    function steer(now) {
      if (signal.aborted) return;
      started ??= now;
      const elapsed = now - started;
      if (reducedMotion.matches) {
        driveFrame = undefined;
        car.classList.remove('is-rolling');
        trail.replaceChildren();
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
      const step = Math.hypot(x - lastX, y - lastY);
      const scale = startScale + (endScale - startScale) * t;
      const drawnWidth = spriteWidth * scale;

      car.style.setProperty('--garage-car-x', `${x / bounds.width * 100}%`);
      car.style.setProperty('--garage-car-y', `${y / bounds.height * 100}%`);
      car.style.setProperty('--garage-car-scale', scale);
      car.style.setProperty('--garage-car-frame', pose);
      car.style.setProperty('--garage-car-facing', facing);
      if (progress < 1 && step > 0) {
        if (pose !== lastPose || facing !== lastFacing) alignWheels(pose, facing);
        lastPose = pose;
        lastFacing = facing;
        car.classList.add('is-rolling');
        distance += step;
        wheelSpin = (wheelSpin + step / Math.max(3, drawnWidth * 0.064)) % (Math.PI * 2);
        car.style.setProperty('--garage-wheel-turn', `${wheelSpin * facing}rad`);
        car.style.setProperty('--garage-wheel-tread', `${wheelSpin / (Math.PI * 2) * 100}%`);
        if (distance >= nextPuff) {
          if (straight) {
            leavePuff(x, y, bounds, drawnWidth, -1);
            leavePuff(x, y, bounds, drawnWidth, 1);
          } else {
            leavePuff(x, y, bounds, drawnWidth);
          }
          nextPuff = distance + puffSpacing;
        }
        lastX = x;
        lastY = y;
      } else if (progress === 1) {
        car.classList.remove('is-rolling');
      }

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
  document.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    pointer = { x: event.clientX, y: event.clientY };
    queueGaze();
  }, { passive: true, signal });
  document.documentElement.addEventListener('pointerleave', () => {
    pointer = undefined;
    resetGaze();
  }, { signal });
  dialog.addEventListener('scroll', queueGaze, { passive: true, signal });
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) {
      resetGaze();
      if (stage.classList.contains('is-garage-waiting')) enterWorkshop();
    }
    else queueGaze();
  }, { signal });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
    }
  }, { signal });
  dialog.addEventListener('close', () => {
    const returnTo = selected;
    clearRoute();
    resetGaze();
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
    stage.classList.add('is-garage-waiting');
    window.addEventListener('scroll', startWhenVisible, { passive: true, signal });
  }

  return () => {
    events.abort();
    clearRoute();
    resetGaze();
    if (dialog.open) dialog.close();
  };
};
