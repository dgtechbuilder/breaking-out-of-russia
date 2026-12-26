// Controllers as the game expects them: every pad comes back in the browser's "standard" layout
// (0 bottom face button … 9 Start, 12-15 D-pad, axes 0-3 the two sticks), including pads that some
// browsers report raw (Firefox, older drivers, unbranded USB and DirectInput pads).

const btn = (gp, i) => { const b = gp.buttons[i]; return b ? { pressed: !!b.pressed || b.value > 0.5, value: b.value || (b.pressed ? 1 : 0) } : { pressed: false, value: 0 }; };
const axisBtn = (v) => ({ pressed: v > 0.4, value: Math.max(0, v) });
const on = (p) => ({ pressed: !!p, value: p ? 1 : 0 });
const hatSeen = new Set(); // a one-axis D-pad rests outside -1…1, so only trust it once it has been seen resting

function standardised(gp) {
  const ax = gp.axes, linuxXbox = /045e|xbox|x-box/i.test(gp.id) && ax.length >= 6;
  const b = [];
  let axes, dpad = [false, false, false, false]; // up, down, left, right
  if (linuxXbox) {
    for (let i = 0; i < 6; i++) b[i] = btn(gp, i);
    b[6] = axisBtn(ax[2]); b[7] = axisBtn(ax[5]);
    b[8] = btn(gp, 6); b[9] = btn(gp, 7); b[10] = btn(gp, 9); b[11] = btn(gp, 10);
    axes = [ax[0], ax[1], ax[3], ax[4]];
    if (ax.length >= 8) dpad = [ax[7] < -0.5, ax[7] > 0.5, ax[6] < -0.5, ax[6] > 0.5];
  } else {
    // Sony raw reports and most DirectInput pads: 0 left, 1 bottom, 2 right, 3 top
    [1, 2, 0, 3].forEach((from, to) => { b[to] = btn(gp, from); });
    for (let i = 4; i < 12; i++) b[i] = btn(gp, i);
    axes = [ax[0], ax[1], ax[2], ax[5] ?? ax[3]];
    const h = ax[9];
    if (h !== undefined && Math.abs(h) > 1.05) hatSeen.add(gp.id);
    else if (h !== undefined && hatSeen.has(gp.id)) { const d = Math.round((h + 1) * 3.5); dpad = [d === 7 || d <= 1, d >= 3 && d <= 5, d >= 5 && d <= 7, d >= 1 && d <= 3]; }
    if (gp.buttons.length >= 16) dpad = dpad.map((v, i) => v || btn(gp, 12 + i).pressed);
  }
  dpad.forEach((v, i) => { b[12 + i] = on(v); });
  return { id: gp.id, index: gp.index, connected: gp.connected, mapping: 'standard', buttons: b, axes: axes.map((v) => v || 0), vibrationActuator: gp.vibrationActuator };
}

/** Like navigator.getGamepads(), always in the standard layout; empty where the browser refuses controllers. */
export function getPads() {
  let list;
  try { list = navigator.getGamepads ? Array.from(navigator.getGamepads()) : []; } catch { return []; }
  return list.map((gp) => (gp && gp.mapping !== 'standard' ? standardised(gp) : gp));
}
