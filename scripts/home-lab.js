window.mountHomeLab = function mountHomeLab(main) {
  const lab = main.querySelector('#home-lab');
  if (!lab) return;

  const listeners = new AbortController();
  const { signal } = listeners;
  const runway = lab.querySelector('.lab__runway');
  const viewport = lab.querySelector('.lab__viewport');
  const route = lab.querySelector('.lab__route');
  const roadSurfaces = route.querySelectorAll('[data-road-surface]');
  const drivePath = route.querySelector('[data-drive-path]');
  const car = route.querySelector('.lab__car');
  const effects = window.createLabEffects?.(route, car);
  const stations = [...route.querySelectorAll('[data-station]')];
  const reward = route.querySelector('#server-pit-stop');
  const marks = [...route.querySelectorAll('[data-start], [data-waypoint], [data-road-end], [data-finish]')];
  const roadside = new Map([...route.querySelectorAll('[data-bend-after]')]
    .map(prop => [Number(prop.dataset.bendAfter), prop]));
  const skipDrive = lab.querySelector('[data-skip-drive]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const spriteLastFrame = 11;
  const scrollPerTrackPixel = 1.8;
  const directionThreshold = 2;
  const turnRate = Math.PI / 270;
  let geometry;
  let frame;
  let direction = 1;
  let directionAnchor;
  let heading;
  let lastDriveTime;
  let finishTarget;

  function curve(from, to) {
    const middle = (from.y + to.y) / 2;
    return ` C ${from.x} ${middle} ${to.x} ${middle} ${to.x} ${to.y}`;
  }

  function detour(from, to, prop, lane) {
    const x = (from.x + to.x) / 2;
    const y = (from.y + to.y) / 2;
    const turn = prop.dataset.detour === 'right' ? 1 : -1;
    const turnX = Math.max(lane.left, Math.min(lane.right, x + turn * 38));
    const approach = Math.min(72, (to.y - from.y) * 0.28);
    const shoulder = Math.min(36, (to.y - from.y) * 0.15);
    const clearance = (lane.roadWidth + prop.offsetWidth) / 2 + 4;

    prop.style.transform = `translate(${turnX - turn * clearance}px, ${y}px) translate(-50%, -50%)`;
    return [
      { x, y: y - approach },
      { x: turnX, y: y - shoulder },
      { x: turnX, y: y + shoulder },
      { x, y: y + approach },
      to,
    ];
  }

  function lengthAtY(length, y) {
    // The course only moves downward, so each checkpoint's Y identifies its place on the road.
    let start = 0;
    let end = length;
    for (let i = 0; i < 14; i++) {
      const middle = (start + end) / 2;
      if (drivePath.getPointAtLength(middle).y < y) start = middle;
      else end = middle;
    }
    return (start + end) / 2;
  }

  function buildCourse() {
    // Font or viewport changes can shorten the runway after a direct jump to its end.
    const keepFinish = finishTarget !== undefined && Math.abs(window.scrollY - finishTarget) < 1.5;
    effects?.reset();
    const bounds = route.getBoundingClientRect();
    const points = marks.map((mark) => {
      const rect = mark.getBoundingClientRect();
      return {
        x: rect.left + rect.width / 2 - bounds.left,
        y: rect.top + rect.height / 2 - bounds.top,
      };
    });

    const [start, ...rest] = points;
    const finish = rest.at(-1);
    const carClearance = car.offsetWidth / 2 + 4;
    const lane = {
      left: carClearance,
      right: stations[0].querySelector('.lab__card').getBoundingClientRect().left - bounds.left - carClearance,
      roadWidth: parseFloat(getComputedStyle(roadSurfaces[0]).strokeWidth) || car.offsetWidth,
    };
    let road = `M ${start.x} ${start.y}`;

    for (const [index, point] of rest.slice(0, -1).entries()) {
      let previous = points[index];
      const prop = roadside.get(index);
      const segments = prop ? detour(previous, point, prop, lane) : [point];
      for (const next of segments) {
        road += curve(previous, next);
        previous = next;
      }
    }
    road += ` L ${finish.x} ${finish.y}`;

    drivePath.setAttribute('d', road);
    for (const surface of roadSurfaces) surface.setAttribute('d', road);

    const length = drivePath.getTotalLength();
    const travel = Math.ceil(length * scrollPerTrackPixel);
    runway.style.setProperty('--drive-distance', `${travel}px`);
    geometry = {
      length,
      travel,
      checkpoints: rest.slice(0, stations.length).map((point) => lengthAtY(length, point.y)),
      stickyTop: parseFloat(getComputedStyle(viewport).top),
      windowHeight: viewport.clientHeight,
      maximumCamera: Math.max(0, bounds.height - viewport.clientHeight),
    };
    directionAnchor = undefined;
    if (keepFinish) seek(length);
    else {
      finishTarget = undefined;
      scheduleDrive();
    }
  }

  function runwayStart() {
    // Layout offsets do not include the entrance animation on <main>.
    let top = 0;
    for (let node = runway; node; node = node.offsetParent) top += node.offsetTop;
    return top - geometry.stickyTop;
  }

  function updateDirection(distance) {
    directionAnchor ??= distance;
    const advance = (distance - directionAnchor) * direction;
    if (advance < -directionThreshold) {
      direction = -direction;
      directionAnchor = distance;
    } else if (advance > 0) {
      directionAnchor = distance;
    }
  }

  function updateSprite(distance, point, elapsed) {
    updateDirection(distance);
    const ahead = drivePath.getPointAtLength(Math.min(geometry.length, distance + 4));
    const behind = drivePath.getPointAtLength(Math.max(0, distance - 4));
    // The sheet runs from rear view, through right-facing poses, to front view.
    const targetHeading = Math.atan2((ahead.x - behind.x) * direction, (behind.y - ahead.y) * direction);
    heading ??= targetHeading;
    const delta = targetHeading - heading;
    const shortestTurn = Math.atan2(Math.sin(delta), Math.cos(delta));
    const turnStep = turnRate * elapsed;
    const turning = Math.abs(shortestTurn) > turnStep;
    heading = turning ? heading + Math.sign(shortestTurn) * turnStep : targetHeading;

    const visibleHeading = Math.atan2(Math.sin(heading), Math.cos(heading));
    const pose = Math.round(Math.abs(visibleHeading) * spriteLastFrame / Math.PI);
    const facing = visibleHeading < 0 && pose > 0 && pose < spriteLastFrame ? -1 : 1;

    car.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`;
    car.style.setProperty('--car-frame', pose);
    car.style.setProperty('--car-facing', facing);
    return turning;
  }

  function drive(now) {
    frame = undefined;
    if (!geometry || reducedMotion.matches) return;
    // Older browsers without overflow: clip can scroll this stage to a focused fragment.
    if (viewport.scrollTop) viewport.scrollTop = 0;

    // Limit the first animation step after idle time or a restored tab.
    const elapsed = Math.min(24, now - (lastDriveTime ?? now));
    lastDriveTime = now;
    const travelled = Math.max(0, window.scrollY - runwayStart());
    const finished = travelled >= geometry.travel - 1;
    const distance = (finished ? 1 : travelled / geometry.travel) * geometry.length;
    const point = drivePath.getPointAtLength(distance);
    const camera = Math.min(geometry.maximumCamera, Math.max(0, point.y - geometry.windowHeight * 0.46));

    route.style.transform = `translateY(${-camera}px)`;
    const turning = updateSprite(distance, point, elapsed);
    effects?.update(point);
    for (const [index, station] of stations.entries()) {
      if (distance + 1 >= geometry.checkpoints[index]) station.classList.add('has-arrived');
    }
    if (finished) reward.classList.add('has-arrived');
    if (turning) scheduleDrive();
  }

  function scheduleDrive() {
    if (frame === undefined) frame = requestAnimationFrame(drive);
  }

  function seek(distance) {
    effects?.reset();
    const top = Math.ceil(runwayStart() + geometry.travel * distance / geometry.length);
    finishTarget = distance === geometry.length ? top : undefined;
    window.scrollTo({ top, behavior: 'instant' });
    scheduleDrive();
  }

  function goToPitStop() {
    if (!geometry || reducedMotion.matches) return;
    seek(geometry.length);
    reward.focus({ preventScroll: true });
  }

  skipDrive.addEventListener('click', (event) => {
    if (!geometry || reducedMotion.matches || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== skipDrive.hash) history.pushState(history.state, '', skipDrive.hash);
    goToPitStop();
  }, { signal });

  route.addEventListener('focusin', (event) => {
    const station = event.target.closest('[data-station]');
    if (!station || !geometry || reducedMotion.matches) return;

    const focused = event.target.getBoundingClientRect();
    const visibleArea = viewport.getBoundingClientRect();
    if (!station.classList.contains('has-arrived') || focused.top < visibleArea.top || focused.bottom > visibleArea.bottom) {
      seek(geometry.checkpoints[stations.indexOf(station)]);
    }
  }, { signal });

  function followPitStopLink() {
    if (location.hash === skipDrive.hash) goToPitStop();
  }

  function restoreDrive(event) {
    if (event.persisted) {
      directionAnchor = undefined;
      lastDriveTime = undefined;
      scheduleDrive();
    }
    followPitStopLink();
  }

  const resize = new ResizeObserver(buildCourse);
  function syncMotion() {
    lab.classList.toggle('is-driving', !reducedMotion.matches);
    if (reducedMotion.matches) {
      effects?.reset();
      resize.disconnect();
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      geometry = undefined;
      finishTarget = undefined;
      direction = 1;
      heading = undefined;
      lastDriveTime = undefined;
      route.style.removeProperty('transform');
      return;
    }
    buildCourse();
    resize.observe(route);
    resize.observe(viewport);
    for (const station of stations) resize.observe(station);
    resize.observe(reward);
  }

  window.addEventListener('scroll', scheduleDrive, { passive: true, signal });
  viewport.addEventListener('scroll', scheduleDrive, { passive: true, signal });
  window.addEventListener('resize', scheduleDrive, { signal });
  window.addEventListener('pageshow', restoreDrive, { signal });
  window.addEventListener('hashchange', followPitStopLink, { signal });
  reducedMotion.addEventListener('change', syncMotion, { signal });
  syncMotion();
  followPitStopLink();

  return () => {
    listeners.abort();
    resize.disconnect();
    if (frame !== undefined) cancelAnimationFrame(frame);
    effects?.dispose();
  };
};
