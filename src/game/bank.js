// Bank hacks: an always-on balance display, and every few seconds a small pop-up says
// Emeka's Russian salary account was hacked again (−100 ₽, −1,000 ₽ …). The balance
// persists across runs.
import { audio } from '../core/audio.js';
import { rand, pick } from '../core/util.js';

const KEY = 'bfr_bank';
const START_BALANCE = 210000; // the "monthly salary" the recruiter promised, paid once

// Amounts stolen per hack: mostly small, now and then a big one.
const AMOUNTS = [100, 100, 150, 200, 250, 300, 500, 500, 750, 1000, 1000, 1500, 2000, 2500, 5000, 10000];
const LINES = ['You\'ve been hacked', 'Hacked again', 'Card skimmed', 'Unknown transfer', 'Account breached'];

const fmt = (n) => `${n < 0 ? '−' : ''}${Math.abs(Math.round(n)).toLocaleString('ru-RU')} ₽`;

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s.balance === 'number') return s;
  } catch { /* ignore */ }
  return { balance: START_BALANCE, stolen: 0, hacks: 0 };
}

function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

export class BankHacks {
  constructor(game, root) {
    this.game = game;
    this.state = load();
    this.timer = this.nextDelay();
    this.el = document.createElement('div');
    this.el.className = 'bank';
    this.el.innerHTML = `
      <div class="bank-bal"><span class="bb-icon">₽</span><span class="bb-label">BALANCE</span><b class="bb-val"></b></div>
      <div class="bank-pops"></div>`;
    root.appendChild(this.el);
    this.q = { bal: this.el.querySelector('.bank-bal'), val: this.el.querySelector('.bb-val'), pops: this.el.querySelector('.bank-pops') };
    this.render();
  }

  // "Every few seconds".
  nextDelay() { return rand(4, 9); }

  get balance() { return this.state.balance; }

  update(dt) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = this.nextDelay();
    this.hack();
  }

  hack() {
    const s = this.state;
    const amount = pick(AMOUNTS);
    // Once it's empty they keep going: the "hackers" run up loans in your name.
    const text = s.balance > 0 ? pick(LINES) : 'Loan taken in your name';
    s.balance -= amount;
    s.stolen += amount;
    s.hacks++;
    save(s);
    this.pop(text, amount);
    this.render(true);
  }

  render(hit = false) {
    this.q.val.textContent = fmt(this.state.balance);
    this.q.bal.classList.toggle('neg', this.state.balance < 0);
    if (hit) {
      this.q.bal.classList.remove('hit');
      void this.q.bal.offsetWidth; // restart the flash animation
      this.q.bal.classList.add('hit');
    }
  }

  pop(text, amount) {
    const d = document.createElement('div');
    d.className = 'bank-pop';
    d.innerHTML = '<span class="bp-text"></span><b class="bp-amt"></b>';
    d.firstChild.textContent = `${text}: you've lost`;
    d.lastChild.textContent = fmt(amount);
    this.q.pops.appendChild(d);
    while (this.q.pops.children.length > 3) this.q.pops.firstChild.remove();
    setTimeout(() => d.remove(), 3200);
    this.ping();
  }

  // Short, quiet phone tick so it doesn't drown out combat.
  ping() {
    if (!audio.ctx) return;
    const dest = audio.out(null, 0.35, 1000);
    if (!dest) return;
    audio.tone(dest, { dur: 0.08, freq: 1320, vol: 0.18, type: 'sine' });
  }

  destroy() { this.el.remove(); }
}
