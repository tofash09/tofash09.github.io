window.createLabEffects = function createLabEffects(route, car) {
  const puff = document.createElement('span');
  puff.className = 'lab__dust';
  puff.setAttribute('aria-hidden', 'true');
  route.append(puff);

  let previous;
  let idleTimer;
  let puffTimer;

  function stopRolling() {
    car.classList.remove('is-rolling');
    idleTimer = undefined;
  }

  function emitDust(point, dx, dy, distance) {
    const rearOffset = car.offsetHeight * 0.35;
    const directionX = dx / distance;
    const directionY = dy / distance;

    puff.style.left = `${point.x - directionX * rearOffset}px`;
    puff.style.top = `${point.y - directionY * rearOffset}px`;
    puff.style.setProperty('--dust-x', `${directionX * -12}px`);
    puff.style.setProperty('--dust-y', `${directionY * -12}px`);
    puff.classList.add('is-puffing');
    puffTimer = setTimeout(() => {
      puff.classList.remove('is-puffing');
      puffTimer = undefined;
    }, 500);
  }

  function update(point) {
    if (!previous) {
      previous = point;
      return;
    }

    const dx = point.x - previous.x;
    const dy = point.y - previous.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.4) return;

    if (idleTimer === undefined) {
      car.classList.add('is-rolling');
      if (puffTimer === undefined) emitDust(previous, dx, dy, distance);
    }

    previous = point;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(stopRolling, 150);
  }

  function reset() {
    clearTimeout(idleTimer);
    clearTimeout(puffTimer);
    stopRolling();
    puff.classList.remove('is-puffing');
    previous = undefined;
    puffTimer = undefined;
  }

  return {
    update,
    reset,
    dispose() {
      reset();
      puff.remove();
    },
  };
};
