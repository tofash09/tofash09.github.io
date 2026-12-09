const lab = document.querySelector('#home-lab');
const modules = [...lab.querySelectorAll('.lab-module')].map((button) => ({
  button,
  story: document.getElementById(button.getAttribute('aria-controls')),
  state: button.querySelector('.lab-module__state'),
}));
const onlineModules = new Set();
const progress = lab.querySelector('progress');
const status = lab.querySelector('[data-status]');
const reward = lab.querySelector('[data-reward]');
const reset = lab.querySelector('[data-reset]');
let activeModule = null;

function renderLab() {
  for (const module of modules) {
    const online = onlineModules.has(module);
    const visible = activeModule === module;

    module.button.classList.toggle('is-online', online);
    module.button.setAttribute('aria-expanded', String(visible));
    module.state.textContent = online ? 'Online' : 'Standby';
    module.story.hidden = !visible;
  }

  const complete = onlineModules.size === modules.length;
  progress.value = onlineModules.size;
  status.textContent = complete
    ? 'All modules online. Blueprint unlocked.'
    : `${onlineModules.size} of ${modules.length} modules online`;
  reset.disabled = onlineModules.size === 0;
  reward.hidden = !complete;
}

for (const module of modules) {
  module.button.addEventListener('click', () => {
    onlineModules.add(module);
    activeModule = activeModule === module ? null : module;
    renderLab();
  });
}

reset.addEventListener('click', () => {
  onlineModules.clear();
  activeModule = null;
  renderLab();
  modules[0].button.focus();
});

renderLab();
lab.hidden = false;
document.querySelector('.lab-jump').hidden = false;
