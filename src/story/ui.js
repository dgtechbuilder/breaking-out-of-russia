// In-game story card for flashbacks: dialogue text, then a list of choices (or Continue).
// Works like the workbench menu: W/S or D-pad to move, E / Enter / A to pick, number keys,
// or tap/click a line. Opening a card frees the mouse so choices can be clicked.
import { audio } from '../core/audio.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class StoryCard {
  /**
   * opts: { title, kicker, lines: [], picked, prompt, trap, note, choices: [label], cont: 'Continue',
   *         ledger: html, onPick(i) }
   */
  constructor(game, player, opts) {
    this.game = game;
    this.p = player;
    this.o = opts;
    this.items = opts.choices && opts.choices.length ? opts.choices : [opts.cont || 'Continue'];
    this.sel = 0;
    this.openT = performance.now();
    this.el = document.createElement('div');
    this.el.className = 'storycard';
    player.hud.el.appendChild(this.el);
    this.onKey = (e) => {
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (m && this.p.ui === this) { const i = Number(m[1]) - 1; if (i < this.items.length) { e.preventDefault(); this.sel = i; this.pick(); } }
    };
    window.addEventListener('keydown', this.onKey);
    document.exitPointerLock?.();
    this.render();
  }

  render() {
    const o = this.o;
    const delay = (i) => `style="animation-delay:${(i * 0.18).toFixed(2)}s"`;
    let k = 0;
    const lines = (o.lines || []).map((l) => `<p ${delay(k++)}>${esc(l)}</p>`).join('');
    this.el.innerHTML = `
      ${o.kicker ? `<div class="sc-kicker">${esc(o.kicker)}</div>` : ''}
      ${o.title ? `<h3>${esc(o.title)}</h3>` : ''}
      ${o.ledger ? `<div class="sc-ledger">${o.ledger}</div>` : ''}
      ${o.picked ? `<div class="sc-picked">${esc(o.picked)}</div>` : ''}
      <div class="sc-body">${lines}
        ${o.trap ? `<p class="sc-trap" ${delay(k++)}>${esc(o.trap)}</p>` : ''}
        ${o.note ? `<p class="sc-note" ${delay(k++)}>${esc(o.note)}</p>` : ''}
        ${o.prompt ? `<p class="sc-prompt" ${delay(k++)}>${esc(o.prompt)}</p>` : ''}
      </div>
      <ul class="${o.choices ? 'sc-choices' : 'sc-cont'}">${this.items.map((c, i) => `<li class="${i === this.sel ? 'sel' : ''}" data-i="${i}">${o.choices ? `<kbd>${i + 1}</kbd>` : ''}<span>${esc(c)}</span></li>`).join('')}</ul>
      <div class="sc-help">${o.choices ? 'Number keys, W/S or D-pad + E / A, or tap a choice' : 'E / Enter / A or tap to continue'}</div>`;
    this.el.querySelectorAll('li').forEach((li) => {
      li.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); this.sel = Number(li.dataset.i); this.pick(); });
      li.addEventListener('pointerenter', () => { this.sel = Number(li.dataset.i); this.mark(); });
    });
  }

  mark() { this.el.querySelectorAll('li').forEach((li, i) => li.classList.toggle('sel', i === this.sel)); }

  pick() {
    // Ignore the press that opened the card.
    if (performance.now() - this.openT < 250 || this.p.ui !== this) return;
    audio.play('click', null, 0.5);
    const i = this.sel;
    this.picked = true;
    this.close();
    this.o.onPick?.(i);
  }

  handle(intent) {
    const n = this.items.length;
    if (intent.menuUp) { this.sel = (this.sel - 1 + n) % n; this.mark(); audio.play('click', null, 0.3); }
    if (intent.menuDown) { this.sel = (this.sel + 1) % n; this.mark(); audio.play('click', null, 0.3); }
    if (intent.menuOk || intent.interactPressed) this.pick();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    window.removeEventListener('keydown', this.onKey);
    this.el.remove();
    if (this.p.ui === this) this.p.ui = null;
    this.game.input0Relock?.();
    // A Continue card closed some other way (Esc / Start) still moves the story on.
    // A choice card closed that way just lets you walk; talk again to reopen it.
    if (!this.picked && !this.o.choices) this.o.onPick?.(0);
  }
}
