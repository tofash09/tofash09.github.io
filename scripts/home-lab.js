const lab = document.querySelector('#home-lab');
const route = lab.querySelector('.lab__route');
const roadSurfaces = route.querySelectorAll('.lab__road-edge, .lab__road, .lab__road-center');
const exitLine = route.querySelector('.lab__exit-line');
const drivePath = route.querySelector('[data-drive-path]');
const car = route.querySelector('.lab__car');
const stations = [...route.querySelectorAll('[data-station]')];
const reward = route.querySelector('#blueprint');
const marks = [...route.querySelectorAll('[data-start], [data-waypoint], [data-road-end], [data-side-turn], [data-finish]')];
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let geometry;
let frame;

function curve(from, to) {
  const middle = (from.y + to.y) / 2;
  return ` C ${from.x} ${middle} ${to.x} ${middle} ${to.x} ${to.y}`;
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

  const [start, ...afterStart] = points;
  const waypoints = afterStart.slice(0, stations.length);
  const [roadEnd, sideTurn, finish] = afterStart.slice(stations.length);
  let road = `M ${start.x} ${start.y}`;

  for (let i = 1; i <= waypoints.length + 1; i++) {
    road += curve(points[i - 1], points[i]);
  }

  const exit = curve(roadEnd, sideTurn) + ` L ${finish.x} ${finish.y}`;
  for (const surface of roadSurfaces) surface.setAttribute('d', road);
  exitLine.setAttribute('d', `M ${roadEnd.x} ${roadEnd.y}${exit}`);
  drivePath.setAttribute('d', road + exit);
  geometry = { start, waypoints, finish, length: drivePath.getTotalLength() };
  scheduleDrive();
}

function between(value, start, end) {
  return Math.max(0, Math.min(1, (value - start) / Math.max(1, end - start)));
}

function drive() {
  frame = undefined;
  if (!geometry || reducedMotion.matches) return;

  const { start, waypoints, finish, length } = geometry;
  const last = waypoints.at(-1);
  const viewport = window.innerHeight;
  const pagePosition = window.scrollY;
  const routeTop = route.getBoundingClientRect().top + pagePosition;
  const driveLine = routeTop - viewport * 0.57;
  const firstScroll = driveLine + start.y;
  const maxScroll = document.documentElement.scrollHeight - viewport;
  const finishScroll = Math.min(driveLine + finish.y, maxScroll);
  // Reserve some scroll after the last checkpoint even on short pages or very tall viewports.
  const exitRoom = Math.min(viewport * 0.18, Math.max(1, finishScroll - firstScroll) * 0.28);
  const lastScroll = Math.min(driveLine + last.y, finishScroll - exitRoom);

  let destination;
  if (pagePosition >= finishScroll - 1) {
    destination = finish.y;
  } else if (pagePosition < lastScroll) {
    destination = start.y + (last.y - start.y) * between(pagePosition, firstScroll, lastScroll);
  } else {
    destination = last.y + (finish.y - last.y) * between(pagePosition, lastScroll, finishScroll);
  }

  // The road never goes uphill in page coordinates, so a binary search locates its current point.
  let low = 0;
  let high = length;
  for (let i = 0; i < 12; i++) {
    const middle = (low + high) / 2;
    if (drivePath.getPointAtLength(middle).y < destination) low = middle;
    else high = middle;
  }

  const distance = (low + high) / 2;
  const point = drivePath.getPointAtLength(distance);
  const ahead = drivePath.getPointAtLength(Math.min(length, distance + 2));
  const behind = drivePath.getPointAtLength(Math.max(0, distance - 2));
  const heading = Math.atan2(ahead.y - behind.y, ahead.x - behind.x);
  car.style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%) rotate(${heading}rad)`;

  for (const [index, station] of stations.entries()) {
    if (destination >= waypoints[index].y) station.classList.add('has-arrived');
  }
  if (destination >= finish.y) reward.classList.add('has-arrived');
}

function scheduleDrive() {
  if (frame === undefined) frame = window.requestAnimationFrame(drive);
}

const resize = new ResizeObserver(buildCourse);
function syncMotion() {
  lab.classList.toggle('is-driving', !reducedMotion.matches);
  if (reducedMotion.matches) {
    resize.disconnect();
    return;
  }
  buildCourse();
  resize.observe(route);
  for (const station of stations) resize.observe(station);
  resize.observe(reward);
}

window.addEventListener('scroll', scheduleDrive, { passive: true });
window.addEventListener('resize', scheduleDrive);
reducedMotion.addEventListener('change', syncMotion);
syncMotion();
