'use strict';

const statusPill = document.getElementById('status-pill');
const enabledToggle = document.getElementById('enabled-toggle');
const protectionHint = document.getElementById('protection-hint');
const idleValue = document.getElementById('idle-value');
const unitSeg = document.getElementById('unit-seg');
const hotkeySelect = document.getElementById('hotkey-select');
const startupToggle = document.getElementById('startup-toggle');
const saveIndicator = document.getElementById('save-indicator');

let saveTimer = null;

function hotkeyLabel(accelerator) {
  return accelerator.replace('Control', 'Ctrl').replace(/\+/g, ' + ');
}

function render(state) {
  statusPill.textContent = state.enabled ? 'Active' : 'Paused';
  statusPill.classList.toggle('paused', !state.enabled);
  enabledToggle.checked = state.enabled;
  protectionHint.textContent = state.enabled
    ? 'Mouse moves in a circle when you are idle'
    : `Paused — press ${hotkeyLabel(state.hotkey)} to reactivate`;

  idleValue.value = state.idleValue;
  idleValue.min = state.idleUnit === 'seconds' ? 10 : 1;
  idleValue.max = state.idleUnit === 'seconds' ? 3600 : 240;

  for (const btn of unitSeg.querySelectorAll('button')) {
    btn.classList.toggle('active', btn.dataset.unit === state.idleUnit);
  }

  if (hotkeySelect.options.length === 0) {
    for (const hk of state.hotkeys) {
      const opt = document.createElement('option');
      opt.value = hk;
      opt.textContent = hotkeyLabel(hk);
      hotkeySelect.appendChild(opt);
    }
  }
  hotkeySelect.value = state.hotkey;
  startupToggle.checked = state.launchAtStartup;
}

function flashSaved() {
  saveIndicator.classList.add('visible');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveIndicator.classList.remove('visible'), 1500);
}

async function apply(patch) {
  const state = await window.idleguard.setSettings(patch);
  render(state);
  flashSaved();
}

enabledToggle.addEventListener('change', () => apply({ enabled: enabledToggle.checked }));

idleValue.addEventListener('change', () => apply({ idleValue: Number(idleValue.value) }));

unitSeg.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (btn) apply({ idleUnit: btn.dataset.unit });
});

hotkeySelect.addEventListener('change', () => apply({ hotkey: hotkeySelect.value }));

startupToggle.addEventListener('change', () => apply({ launchAtStartup: startupToggle.checked }));

window.idleguard.onStateChanged(render);

window.idleguard.getSettings().then(render);
