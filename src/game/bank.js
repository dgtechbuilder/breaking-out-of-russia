// Bank hack alerts: every 2–3 minutes of play, Emeka's Russian salary account gets
// "hacked" and a different random amount is stolen. The balance persists across runs.
import { audio } from '../core/audio.js';
import { rand, pick } from '../core/util.js';

const KEY = 'bfr_bank';
const START_BALANCE = 210000; // the "monthly salary" the recruiter promised, paid once

const PAYEES = [
  'SBP transfer to +7 9** *** 41 17',
  'Card payment · electronics store, Moscow',
  'Transfer to "Sergeant\'s cousin"',
  'Crypto exchange top-up',
  'Mobile top-up ×14',
  'Online casino deposit',
  'Transfer to unknown card ••0912',
  '"Uniform and boots" deduction',
  'Taxi Rostov-on-Don ×31',
  '"Processing fee" · recruitment office',
  'Cash withdrawal · ATM, Donetsk',
  'Subscription "Premium Patriot"',
];

const HEADERS = [
  'Your account has been hacked',
  'Suspicious activity detected',
  'Unauthorised transaction',
  'Card compromised',
  'Security alert',
];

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
    this.el.className = 'bank-alerts';
    root.appendChild(this.el);
  }

  nextDelay() { return rand(120, 180); }

  get balance() { return this.state.balance; }

  update(dt) {
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = this.nextDelay();
    this.hack();
  }

  hack() {
    const s = this.state;
    let amount, title, line;
    if (s.balance > 0) {
      // A different, oddly specific amount every time; never more than what's left.
      amount = Math.min(s.balance, Math.round(rand(3500, 72000)));
      title = pick(HEADERS);
      line = pick(PAYEES);
    } else {
      // Nothing left to steal, so they take out a loan in your name instead.
      amount = Math.round(rand(15000, 50000) / 500) * 500;
      title = 'New loan opened in your name';
      line = 'Microloan · "QuickMoney 24/7" · 1.5% per day';
    }
    s.balance -= amount;
    s.stolen += amount;
    s.hacks++;
    save(s);
    this.show(title, line, amount, s.balance);
    this.game.feed(`BANK HACKED: −${fmt(amount)} · balance ${fmt(s.balance)}`, '#ff3b2a');
  }

  show(title, line, amount, balance) {
    const d = document.createElement('div');
    d.className = 'bank-alert';
    d.innerHTML = `
      <div class="ba-head"><span class="ba-icon">₽</span><span class="ba-app">RUB ACCOUNT ••4417</span><span class="ba-now">now</span></div>
      <div class="ba-title"></div>
      <div class="ba-line"></div>
      <div class="ba-amt"></div>
      <div class="ba-bal"></div>`;
    d.querySelector('.ba-title').textContent = title;
    d.querySelector('.ba-line').textContent = line;
    d.querySelector('.ba-amt').textContent = `−${fmt(amount)}`;
    d.querySelector('.ba-bal').textContent = `Available balance: ${fmt(balance)}`;
    this.el.appendChild(d);
    while (this.el.children.length > 2) this.el.firstChild.remove();
    setTimeout(() => d.remove(), 7500);
    this.ping();
  }

  // Two-note phone buzz, non-spatial.
  ping() {
    if (!audio.ctx) return;
    const dest = audio.out(null, 0.6, 1000);
    if (!dest) return;
    audio.tone(dest, { dur: 0.12, freq: 1320, vol: 0.22, type: 'sine' });
    audio.tone(dest, { t: 0.16, dur: 0.2, freq: 990, vol: 0.22, type: 'sine' });
  }

  destroy() { this.el.remove(); }
}
