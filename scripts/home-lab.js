const lab = document.querySelector('#home-lab');
const runway = lab.querySelector('.lab__runway');
const viewport = lab.querySelector('.lab__viewport');
const route = lab.querySelector('.lab__route');
const roadSurfaces = route.querySelectorAll('[data-road-surface]');
const drivePath = route.querySelector('[data-drive-path]');
const car = route.querySelector('.lab__car');
const stations = [...route.querySelectorAll('[data-station]')];
const reward = route.querySelector('#server-pit-stop');
const marks = [...route.querySelectorAll('[data-start], [data-waypoint], [data-road-end], [data-side-turn], [data-finish]')];
const skipDrive = lab.querySelector('[data-skip-drive]');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const spriteLastFrame = 11;
const scrollPerTrackPixel = 1.8;
let geometry;
let frame;

function curve(from, to) {
  const middle = (from.y + to.y) / 2;
  return ` C ${from.x} ${middle} ${to.x} ${middle} ${to.x} ${to.y}`;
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
  let road = `M ${start.x} ${start.y}`;
  for (const [index, point] of rest.slice(0, -1).entries()) road += curve(points[index], point);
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
  scheduleDrive();
}

function runwayStart() {
  return runway.getBoundingClientRect().top + window.scrollY - geometry.stickyTop;
}

function updateSprite(distance, point) {
  const ahead = drivePath.getPointAtLength(Math.min(geometry.length, distance + 4));
  const behind = drivePath.getPointAtLength(Math.max(0, distance - 4));
  // The sheet runs from rear view, through right-facing poses, to front view.
  const angle = Math.atan2(ahead.x - behind.x, behind.y - ahead.y);
  const pose = Math.round(Math.abs(angle) * spriteLastFrame / Math.PI);
  const facing = angle < 0 && pose > 0 && pose < spriteLastFrame ? -1 : 1;

  car.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`;
  car.style.setProperty('--car-frame', pose);
  car.style.setProperty('--car-facing', facing);
}

function drive() {
  frame = undefined;
  if (!geometry || reducedMotion.matches) return;

  const travelled = Math.max(0, window.scrollY - runwayStart());
  const finished = travelled >= geometry.travel - 1;
  const distance = (finished ? 1 : travelled / geometry.travel) * geometry.length;
  const point = drivePath.getPointAtLength(distance);
  const camera = Math.min(geometry.maximumCamera, Math.max(0, point.y - geometry.windowHeight * 0.46));

  route.style.transform = `translateY(${-camera}px)`;
  updateSprite(distance, point);
  for (const [index, station] of stations.entries()) {
    if (distance + 1 >= geometry.checkpoints[index]) station.classList.add('has-arrived');
  }
  if (finished) reward.classList.add('has-arrived');
}

function scheduleDrive() {
  if (frame === undefined) frame = requestAnimationFrame(drive);
}

function seek(distance) {
  const top = runwayStart() + geometry.travel * distance / geometry.length;
  window.scrollTo({ top: Math.ceil(top), behavior: 'instant' });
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
  if (location.hash !== skipDrive.hash) history.pushState(null, '', skipDrive.hash);
  goToPitStop();
});

route.addEventListener('focusin', (event) => {
  const station = event.target.closest('[data-station]');
  if (!station || !geometry || reducedMotion.matches) return;

  const focused = event.target.getBoundingClientRect();
  const visibleArea = viewport.getBoundingClientRect();
  if (focused.top < visibleArea.top || focused.bottom > visibleArea.bottom) {
    seek(geometry.checkpoints[stations.indexOf(station)]);
  }
});

function followPitStopLink() {
  if (location.hash === skipDrive.hash) goToPitStop();
}

const resize = new ResizeObserver(buildCourse);
function syncMotion() {
  lab.classList.toggle('is-driving', !reducedMotion.matches);
  if (reducedMotion.matches) {
    resize.disconnect();
    route.style.removeProperty('transform');
    return;
  }
  buildCourse();
  resize.observe(route);
  resize.observe(viewport);
  for (const station of stations) resize.observe(station);
  resize.observe(reward);
}

window.addEventListener('scroll', scheduleDrive, { passive: true });
window.addEventListener('resize', scheduleDrive);
window.addEventListener('pageshow', followPitStopLink);
window.addEventListener('hashchange', followPitStopLink);
reducedMotion.addEventListener('change', syncMotion);
syncMotion();
