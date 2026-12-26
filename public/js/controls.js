// Unified Touch Controls (virtual thumbstick + multi-touch look pad + tactical buttons)
// and Gamepad/Controller API input for phones, tablets, desktops, and handhelds.

const clamp = (n, a, b) => (n < a ? a : n > b ? b : n);

export class TouchController {
  constructor(rootEl, handlers) {
    this.root = rootEl;
    this.h = handlers || {};
    this.moveX = 0;
    this.moveY = 0;
    this.sprint = false;
    this.firing = false;
    this.enabled = false;
    this.moveId = null;
    this.moveOrigin = { x: 0, y: 0 };
    this.lookId = null;
    this.lookLast = { x: 0, y: 0 };
    this.bound = false;
  }

  setVisible(on) {
    this.enabled = !!on;
    if (this.root) this.root.hidden = !this.enabled;
    if (!this.enabled) {
      this.moveX = this.moveY = 0;
      this.sprint = this.firing = false;
      this.moveId = this.lookId = null;
    }
  }

  bind() {
    if (!this.root || this.bound) return;
    this.bound = true;

    const joyZone = this.root.querySelector('#touchJoy');
    const knob = this.root.querySelector('#touchKnob');
    const lookZone = this.root.querySelector('#touchLook');
    const MAX_R = 44;

    const setKnob = (dx, dy) => {
      if (knob) knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    };

    if (joyZone) {
      const startJoy = e => {
        if (this.moveId !== null) return;
        const t = e.changedTouches ? e.changedTouches[0] : e;
        this.moveId = e.pointerId !== undefined ? e.pointerId : t.identifier;
        const rect = joyZone.getBoundingClientRect();
        this.moveOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        if (joyZone.setPointerCapture && e.pointerId !== undefined) {
          try { joyZone.setPointerCapture(e.pointerId); } catch (_) {}
        }
        updateJoy(t);
        e.preventDefault();
      };
      const updateJoy = t => {
        const dx = t.clientX - this.moveOrigin.x;
        const dy = t.clientY - this.moveOrigin.y;
        const d = Math.hypot(dx, dy);
        const clamped = Math.min(d, MAX_R);
        const ang = Math.atan2(dy, dx);
        const kx = Math.cos(ang) * clamped;
        const ky = Math.sin(ang) * clamped;
        setKnob(kx, ky);
        this.moveX = kx / MAX_R;
        this.moveY = -ky / MAX_R;
        this.sprint = this.moveY > 0.78 && Math.abs(this.moveX) < 0.6;
      };
      const moveJoy = e => {
        if (this.moveId === null) return;
        const id = e.pointerId !== undefined ? e.pointerId : (e.changedTouches ? e.changedTouches[0].identifier : -1);
        if (id !== this.moveId) return;
        updateJoy(e.changedTouches ? e.changedTouches[0] : e);
        e.preventDefault();
      };
      const endJoy = e => {
        const id = e.pointerId !== undefined ? e.pointerId : (e.changedTouches ? e.changedTouches[0].identifier : -1);
        if (id !== this.moveId) return;
        this.moveId = null;
        this.moveX = this.moveY = 0;
        this.sprint = false;
        setKnob(0, 0);
      };
      joyZone.addEventListener('pointerdown', startJoy);
      joyZone.addEventListener('pointermove', moveJoy);
      joyZone.addEventListener('pointerup', endJoy);
      joyZone.addEventListener('pointercancel', endJoy);
    }

    if (lookZone) {
      const startLook = e => {
        if (this.lookId !== null) return;
        this.lookId = e.pointerId;
        this.lookLast = { x: e.clientX, y: e.clientY };
        if (lookZone.setPointerCapture) {
          try { lookZone.setPointerCapture(e.pointerId); } catch (_) {}
        }
        e.preventDefault();
      };
      const moveLook = e => {
        if (e.pointerId !== this.lookId) return;
        const dx = e.clientX - this.lookLast.x;
        const dy = e.clientY - this.lookLast.y;
        this.lookLast = { x: e.clientX, y: e.clientY };
        if (this.h.onLook) this.h.onLook(clamp(dx, -90, 90) * 1.45, clamp(dy, -90, 90) * 1.45);
        e.preventDefault();
      };
      const endLook = e => {
        if (e.pointerId === this.lookId) this.lookId = null;
      };
      lookZone.addEventListener('pointerdown', startLook);
      lookZone.addEventListener('pointermove', moveLook);
      lookZone.addEventListener('pointerup', endLook);
      lookZone.addEventListener('pointercancel', endLook);
    }

    // Fire buttons (hold)
    this.root.querySelectorAll('[data-tact="fire"]').forEach(btn => {
      const on = e => { e.preventDefault(); this.firing = true; if (this.h.onFireStart) this.h.onFireStart(); };
      const off = e => { e.preventDefault(); this.firing = false; if (this.h.onFireEnd) this.h.onFireEnd(); };
      btn.addEventListener('pointerdown', on);
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointercancel', off);
      btn.addEventListener('pointerleave', off);
    });

    // Tap action buttons
    this.root.querySelectorAll('[data-tact]').forEach(btn => {
      const act = btn.dataset.tact;
      if (act === 'fire') return;
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (this.h.onAction) this.h.onAction(act);
      });
    });
  }
}

export class GamepadController {
  constructor() {
    this.prev = [];
    this.connected = false;
    this.name = '';
    this.moveX = 0;
    this.moveY = 0;
    this.lookX = 0;
    this.lookY = 0;
    this.firing = false;
    this.aiming = false;
    this.sprint = false;
    this.lean = 0;
  }

  _deadzone(v, dz = 0.16) {
    if (Math.abs(v) < dz) return 0;
    return Math.sign(v) * ((Math.abs(v) - dz) / (1 - dz));
  }

  poll(dt, enabled = true, onPress = null) {
    this.moveX = this.moveY = this.lookX = this.lookY = this.lean = 0;
    this.firing = this.aiming = this.sprint = false;
    if (!enabled || typeof navigator === 'undefined' || !navigator.getGamepads) return false;
    let pads;
    try { pads = navigator.getGamepads(); } catch (_) { return false; }
    let pad = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i].connected) { pad = pads[i]; break; }
    }
    this.connected = !!pad;
    if (!pad) { this.name = ''; return false; }
    this.name = pad.id || 'Controller';

    this.moveX = this._deadzone(pad.axes[0] || 0);
    this.moveY = -this._deadzone(pad.axes[1] || 0);
    this.lookX = this._deadzone(pad.axes[2] || 0, 0.14) * 260 * dt;
    this.lookY = this._deadzone(pad.axes[3] || 0, 0.14) * 220 * dt;

    const b = i => !!(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.35));
    const edge = i => b(i) && !this.prev[i];

    this.firing = b(7); // RT
    this.aiming = b(6); // LT
    this.sprint = b(10); // L3
    this.lean = (b(5) ? 1 : 0) - (b(4) ? 1 : 0); // RB / LB

    if (onPress) {
      if (edge(0)) onPress('jump');    // A
      if (edge(1)) onPress('crouch');  // B
      if (edge(2)) onPress('reload');  // X
      if (edge(3)) onPress('nextW');   // Y
      if (edge(8)) onPress('map');     // Back/View
      if (edge(9)) onPress('pause');   // Start/Menu
      if (edge(11)) onPress('cam');    // R3
      if (edge(12)) onPress('heal');   // D-pad Up
      if (edge(13)) onPress('prone');  // D-pad Down
      if (edge(14)) onPress('inv');    // D-pad Left
      if (edge(15)) onPress('use');    // D-pad Right
    }
    this.prev = pad.buttons.map((_, i) => b(i));
    return true;
  }
}
