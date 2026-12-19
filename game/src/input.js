// Skyward Post — input. Mouse steering toward the pointer plus the full
// keyboard set: A/D or arrows to bank, W/S or arrows to climb and dive,
// Shift to boost, Space to brake, H help, P pause, M mute.

window.Skyward = window.Skyward || {};
(() => {

function createInput(canvas, onAction) {
  const input = {
    left: false,
    right: false,
    climb: false,
    dive: false,
    boost: false,
    brake: false,
    pointerActive: false,
    pointerX: 0, // -1 left .. 1 right of centre
    pointerY: 0, // -1 up .. 1 down
    pointerIdle: 0,
    dispose,
  };

  const keys = new Set();

  function refreshFromKeys() {
    input.left = keys.has('a') || keys.has('arrowleft');
    input.right = keys.has('d') || keys.has('arrowright');
    input.climb = keys.has('w') || keys.has('arrowup');
    input.dive = keys.has('s') || keys.has('arrowdown');
    input.boost = keys.has('shift');
    input.brake = keys.has(' ');
  }

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    // Keep the page from scrolling on Space / arrows.
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    keys.add(key);
    refreshFromKeys();
    if (key === 'h') onAction('help');
    else if (key === 'p' || key === 'escape') onAction('pause');
    else if (key === 'm') onAction('mute');
    else if (key === 'enter') onAction('confirm');
  }

  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
    refreshFromKeys();
  }

  function onPointerMove(event) {
    const rect = canvas.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    // A gentle dead zone so centred flight is easy.
    input.pointerX = Math.abs(nx) < 0.06 ? 0 : nx;
    input.pointerY = Math.abs(ny) < 0.06 ? 0 : ny;
    input.pointerActive = true;
    input.pointerIdle = 0;
  }

  function onPointerLeave() {
    input.pointerActive = false;
    input.pointerX = 0;
    input.pointerY = 0;
  }

  function onPointerDown() {
    onAction('interact');
  }

  function onBlur() {
    keys.clear();
    refreshFromKeys();
    onPointerLeave();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('pointerdown', onPointerDown);

  function dispose() {
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('pointerdown', onPointerDown);
  }

  // Called once per frame: the pointer only steers while it is moving or
  // held away from centre, so keyboard-only pilots are never fought.
  input.tick = (dt) => {
    input.pointerIdle += dt;
    if (input.pointerIdle > 2.6 && Math.abs(input.pointerX) < 0.35 && Math.abs(input.pointerY) < 0.35) {
      input.pointerActive = false;
    }
  };

  return input;
}

Object.assign(window.Skyward, { createInput });
})();
