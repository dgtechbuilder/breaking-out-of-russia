// Opening scene for the campaign: a back office in Moscow, a contract in Russian you cannot read,
// and an officer who will not let you leave until you sign it. Asking for a translation and
// refusing both fail; the only way on is to sign. Then the stamp comes down and you learn what
// it said. Self-contained: injects its own screen and styles, so main.js only has to call it.
//
// Sign by drawing in the box (mouse / touch / pen). On a controller or keyboard, focus the box
// and press A / Enter to scrawl a signature.
import { audio } from '../core/audio.js';

const SEEN_KEY = 'bfr_contract';

const CONTRACT_RU = [
  ['h', 'КОНТРАКТ'],
  ['c', 'о прохождении военной службы'],
  ['r', 'г. Москва<span>«___» ____________ 20__ г.</span>'],
  ['p', 'Министерство обороны Российской Федерации в лице командира войсковой части № 00-117, именуемое в дальнейшем «Командование», с одной стороны, и иностранный гражданин <u>{NAME}</u>, именуемый в дальнейшем «Военнослужащий», с другой стороны, заключили настоящий контракт о нижеследующем:'],
  ['p', '1. Военнослужащий добровольно поступает на военную службу и обязуется проходить её в Вооружённых Силах Российской Федерации в течение <u>1 (одного) года</u>.'],
  ['p', '2. Военнослужащий обязуется выполнять боевые задачи, в том числе в зоне проведения специальной военной операции, в соответствии с приказами Командования.'],
  ['p', '3. Срок действия настоящего контракта продлевается автоматически до окончания периода частичной мобилизации.'],
  ['p', '4. Досрочное расторжение контракта по инициативе Военнослужащего не допускается.'],
  ['p', '5. Документы, удостоверяющие личность Военнослужащего, передаются на хранение командиру войсковой части на весь срок службы.'],
  ['p', '6. Денежное довольствие выплачивается в рублях на банковскую карту, оформленную войсковой частью.'],
  ['p', '7. Военнослужащий ознакомлен с текстом контракта, содержание ему понятно, претензий не имеет.'],
  ['p', '8. Контракт составлен на русском языке. Перевод не предоставляется.'],
];

const CONTRACT_EN = [
  'You <b>volunteered</b> to serve in the Russian Armed Forces for one year.',
  'You will carry out <b>combat tasks</b>, including in the "special military operation" zone.',
  'The contract <b>renews automatically</b> until mobilisation ends.',
  'You <b>may not end it</b> early.',
  'Your <b>passport</b> stays with the unit commander for your whole service.',
  'Your pay goes to a bank card <b>the unit</b> opens for you.',
  'You have read this contract, <b>understood it</b>, and have no complaints.',
  'It is written in Russian. <b>No translation is provided.</b>',
];

// Latin to Cyrillic, roughly the way a clerk would write a foreign name.
const TRANSLIT = [['shch', 'щ'], ['sh', 'ш'], ['ch', 'ч'], ['zh', 'ж'], ['kh', 'х'], ['ts', 'ц'], ['yu', 'ю'], ['ya', 'я'], ['yo', 'ё'], ['ph', 'ф'], ['th', 'т'], ['ou', 'у'], ['oh', 'о'], ['ss', 'сс'],
  ['a', 'а'], ['b', 'б'], ['c', 'к'], ['d', 'д'], ['e', 'е'], ['f', 'ф'], ['g', 'г'], ['h', 'х'], ['i', 'и'], ['j', 'дж'], ['k', 'к'], ['l', 'л'], ['m', 'м'],
  ['n', 'н'], ['o', 'о'], ['p', 'п'], ['q', 'к'], ['r', 'р'], ['s', 'с'], ['t', 'т'], ['u', 'у'], ['v', 'в'], ['w', 'у'], ['x', 'кс'], ['y', 'й'], ['z', 'з']];
export function toCyrillic(name) {
  let s = String(name || '').toLowerCase(), out = '';
  while (s.length) {
    const hit = TRANSLIT.find(([l]) => s.startsWith(l));
    if (hit) { out += hit[1]; s = s.slice(hit[0].length); } else { out += s[0]; s = s.slice(1); }
  }
  // An initial e reads as э in Russian (Emeka → Эмека).
  return out.replace(/^е/, 'э').toUpperCase();
}
const escHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const OFFICER = {
  start: ['«Подпишите здесь.»', 'He taps the last line of the last page. Fourteen pages, every word in Russian.'],
  ask: ['«Перевода нет.»', 'No translation. "Marriage papers," he says in English, and the other one laughs. "Sign."'],
  askWork: ['«Перевода нет.»', 'No translation. "Work permit," he says in English, and the other one laughs. "Factory. Sign."'],
  refuse: ['«Нет подписи — нет паспорта.»', 'He holds up your passport, then drops it into his drawer and locks it. No signature, no passport. No ticket home.'],
  both: ['«Подписывай.»', 'The soldier at the door shifts his rifle. There is only one way out of this room.'],
  ready: ['«Хорошо. Хорошо.»', 'He is already reaching for the stamp.'],
};

const CSS = `
#s-contract .inner { max-width: 1180px; padding-top: 32px; }
.ct-grid { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 26px; align-items: start; margin-top: 14px; }
.ct-paper { position: relative; background: linear-gradient(180deg, #f1ead8, #e4dbc3); color: #1c1a16; padding: 26px 30px 30px; font-family: 'Times New Roman', Georgia, serif; font-size: 15px; line-height: 1.45; box-shadow: 0 18px 50px rgba(0,0,0,.6), 0 0 0 1px rgba(0,0,0,.4); transform: rotate(-.6deg); max-height: 70vh; overflow-y: auto; user-select: none; }
.ct-paper::before { content: ''; position: absolute; inset: 0; pointer-events: none; background: repeating-linear-gradient(0deg, transparent 0 27px, rgba(60,40,10,.035) 27px 28px); }
.ct-paper .ct-page { position: absolute; right: 14px; top: 10px; font-size: 12px; opacity: .55; }
.ct-paper h4 { text-align: center; font-size: 22px; letter-spacing: .25em; margin: 6px 0 0; }
.ct-paper .ct-c { text-align: center; font-weight: 700; margin-bottom: 12px; }
.ct-paper .ct-r { display: flex; justify-content: space-between; margin-bottom: 10px; }
.ct-paper p { margin: 0 0 8px; text-align: justify; }
.ct-paper u { text-decoration: none; border-bottom: 1px solid #1c1a16; font-family: 'Courier New', monospace; font-weight: 700; padding: 0 4px; }
.ct-sigline { display: flex; align-items: flex-end; gap: 10px; margin-top: 16px; font-weight: 700; }
.ct-sigline span { flex: 1; border-bottom: 1px solid #1c1a16; height: 34px; position: relative; }
.ct-sigline canvas { position: absolute; left: 0; bottom: 0; width: 100%; height: 60px; pointer-events: none; }
.ct-stamp { position: absolute; right: 8%; bottom: 13%; font-family: var(--cond); font-weight: 800; font-size: 34px; letter-spacing: .12em; color: rgba(190,20,20,.85); border: 5px double rgba(190,20,20,.85); padding: 4px 16px; border-radius: 8px; transform: rotate(-14deg) scale(3); opacity: 0; pointer-events: none; mix-blend-mode: multiply; }
.ct-stamp small { display: block; font-size: 12px; letter-spacing: .2em; text-align: center; }
.ct-paper.stamped .ct-stamp { animation: ctstamp .28s cubic-bezier(.3,1.6,.6,1) forwards; }
@keyframes ctstamp { to { transform: rotate(-14deg) scale(1); opacity: 1; } }
.ct-side { display: flex; flex-direction: column; gap: 14px; }
.ct-officer { background: var(--panel); border-left: 4px solid var(--red); padding: 12px 16px; min-height: 92px; }
.ct-officer b { display: block; font-family: var(--marker); font-weight: 400; font-size: 26px; color: #fff; }
.ct-officer p { margin: 4px 0 0; font-size: 17px; line-height: 1.35; opacity: .9; }
.ct-officer.new { animation: ctshake .35s; }
@keyframes ctshake { 20% { transform: translateX(-6px); } 40% { transform: translateX(5px); } 60% { transform: translateX(-3px); } 80% { transform: translateX(2px); } }
.ct-pad { position: relative; display: block; width: 100%; height: 170px; padding: 0; background: #f1ead8; border: 2px dashed rgba(28,26,22,.45); outline: 3px solid transparent; cursor: crosshair; touch-action: none; }
.ct-pad canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.ct-pad .ct-x { position: absolute; left: 14px; bottom: 34px; font-family: 'Times New Roman', serif; font-size: 30px; color: #1c1a16; opacity: .6; pointer-events: none; }
.ct-pad .ct-line { position: absolute; left: 44px; right: 18px; bottom: 40px; border-bottom: 1px solid rgba(28,26,22,.6); pointer-events: none; }
.ct-pad .ct-hint { position: absolute; left: 0; right: 0; bottom: 10px; text-align: center; font-family: var(--cond); font-weight: 700; letter-spacing: .1em; font-size: 13px; color: rgba(28,26,22,.65); pointer-events: none; text-transform: uppercase; }
.ct-pad:focus-visible, .ct-pad.padfocus { outline-color: var(--gold); }
.ct-pad.locked { cursor: default; }
.ct-acts { display: flex; flex-wrap: wrap; gap: 10px; }
.ct-acts button.b { flex: 1 1 auto; }
button.b.ct-no { opacity: .4; text-decoration: line-through; pointer-events: none; }
button.b:disabled { opacity: .35; cursor: default; background: rgba(255,255,255,.05); border-color: rgba(255,255,255,.2); }
.ct-reveal { display: none; margin-top: 4px; }
.ct-reveal.show { display: block; animation: fadein .5s; }
.ct-reveal h3 { font-family: var(--marker); font-weight: 400; font-size: 30px; margin: 0 0 8px; color: #fff; }
.ct-reveal ol { margin: 0; padding-left: 22px; font-size: 17px; line-height: 1.4; }
.ct-reveal li { margin-bottom: 5px; opacity: 0; animation: briefin .4s forwards; }
.ct-reveal li b { color: var(--gold); font-weight: 700; }
.ct-reveal .ct-coda { margin-top: 12px; font-size: 17px; opacity: .85; }
.ct-skip { position: absolute; top: 14px; right: 18px; }
@media (max-width: 820px) {
  .ct-grid { grid-template-columns: 1fr; }
  .ct-paper { max-height: 46vh; font-size: 14px; padding: 20px 18px 24px; }
}
@media (max-height: 500px) {
  #s-contract .inner { padding-top: 12px; }
  .ct-paper { max-height: 78vh; }
  .ct-pad { height: 120px; }
  .ct-officer { min-height: 0; }
  .ct-officer b { font-size: 20px; }
  .ct-officer p { font-size: 15px; }
}
`;

let mounted = false;
function mount() {
  if (mounted) return;
  mounted = true;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const sec = document.createElement('section');
  sec.className = 'screen';
  sec.id = 's-contract';
  document.body.appendChild(sec);
}

function seen() { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } }
function markSeen() { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ } }

/**
 * Fill the contract screen and wire it up. The caller shows the screen (show('contract')) and
 * gets onDone() once the player has signed and read what they signed.
 */
export function setupContract(onDone, profile = {}) {
  const ruName = escHtml(toCyrillic(profile.name || 'Emeka'));
  mount();
  const sec = document.getElementById('s-contract');
  sec.innerHTML = `<div class="inner">
    ${seen() ? '<button class="b small ct-skip" id="ctSkip">Skip</button>' : ''}
    <div class="sub">Moscow · Sheremetyevo · a back office past arrivals</div>
    <h2>Sign the papers</h2>
    <div class="ct-grid">
      <div class="ct-paper" id="ctPaper">
        <div class="ct-page">стр. 14 из 14</div>
        ${CONTRACT_RU.map(([k, t]) => [k, t.replace('{NAME}', ruName)]).map(([k, t]) => (k === 'h' ? `<h4>${t}</h4>` : k === 'p' ? `<p>${t}</p>` : `<div class="ct-${k}">${t}</div>`)).join('')}
        <div class="ct-sigline">Подпись Военнослужащего:<span><canvas id="ctInk" width="600" height="120"></canvas></span></div>
        <div class="ct-stamp">ПОДПИСАНО<small>в/ч 00-117</small></div>
      </div>
      <div class="ct-side">
        <div class="ct-officer" id="ctOfficer"></div>
        <div id="ctSignArea">
          <button class="ct-pad" id="ctPad" type="button" aria-label="Signature box: draw your signature, or press to sign">
            <canvas id="ctPadCv"></canvas><span class="ct-x">✕</span><span class="ct-line"></span>
            <span class="ct-hint" id="ctHint">Draw your signature · A / Enter to scrawl it</span>
          </button>
          <div class="ct-acts btns">
            <button class="b small" id="ctAsk">Ask for a translation</button>
            <button class="b small" id="ctRefuse">Refuse to sign</button>
            <button class="b small" id="ctClear">Clear</button>
            <button class="b primary" id="ctSign" disabled>Sign</button>
          </div>
        </div>
        <div class="ct-reveal" id="ctReveal">
          <h3>What you just signed</h3>
          <ol>${CONTRACT_EN.map((l, i) => `<li style="animation-delay:${0.2 + i * 0.28}s">${l}</li>`).join('')}</ol>
          <p class="ct-coda">Two weeks of training. Then a bus west, into occupied Ukraine.</p>
          <div class="btns"><button class="b primary" id="ctGo">Continue</button></div>
        </div>
      </div>
    </div>
  </div>`;

  const $ = (id) => document.getElementById(id);
  const officer = $('ctOfficer');
  const say = ([ru, en]) => {
    officer.innerHTML = `<b>${ru}</b><p>${en}</p>`;
    officer.classList.remove('new');
    void officer.offsetWidth;
    officer.classList.add('new');
  };
  say(OFFICER.start);

  // ---- signature pad
  const pad = $('ctPad'), cv = $('ctPadCv'), ctx = cv.getContext('2d');
  let strokes = [], cur = null, ink = 0, locked = false, scrawling = false;
  const fit = () => {
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.max(1, Math.round(r.width * dpr));
    cv.height = Math.max(1, Math.round(r.height * dpr));
    redraw();
  };
  const redraw = () => {
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const s of strokes) drawStroke(ctx, s, cv.width, cv.height);
  };
  const ptr = (e) => {
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  const addPoint = (p) => {
    const last = cur[cur.length - 1];
    if (last) ink += Math.hypot((p[0] - last[0]) * 3, p[1] - last[1]);
    cur.push(p);
    redraw();
    updateSign();
  };
  pad.addEventListener('pointerdown', (e) => {
    if (locked || scrawling) return;
    e.preventDefault();
    audio.init();
    pad.setPointerCapture?.(e.pointerId);
    cur = [];
    strokes.push(cur);
    addPoint(ptr(e));
  });
  pad.addEventListener('pointermove', (e) => { if (cur) addPoint(ptr(e)); });
  const end = () => { cur = null; };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  // Keyboard / controller press (no pointer): scrawl a signature for the player.
  pad.addEventListener('click', (e) => { if (e.detail === 0 && !locked) scrawl(); });

  function scrawl() {
    if (scrawling) return;
    scrawling = true;
    strokes = [];
    const pts = scrawlPath();
    cur = [];
    strokes.push(cur);
    let i = 0;
    const step = () => {
      for (let k = 0; k < 4 && i < pts.length; k++) addPoint(pts[i++]);
      if (i < pts.length) requestAnimationFrame(step);
      else { cur = null; scrawling = false; ink = Math.max(ink, 2); updateSign(); $('ctSign').focus(); }
    };
    step();
  }

  function updateSign() {
    const ok = ink > 0.9 && !locked;
    const btn = $('ctSign');
    if (ok && btn.disabled) { btn.disabled = false; say(OFFICER.ready); }
    btn.disabled = !ok;
  }

  $('ctClear').addEventListener('click', () => {
    if (locked) return;
    strokes = []; ink = 0; redraw();
    $('ctSign').disabled = true;
  });

  let asked = false, refused = false;
  const refuseLine = () => (asked && refused ? OFFICER.both : null);
  $('ctAsk').addEventListener('click', () => {
    asked = true;
    $('ctAsk').classList.add('ct-no');
    say(refuseLine() || (profile.path === 'factory' ? OFFICER.askWork : OFFICER.ask));
    pad.focus({ preventScroll: true });
  });
  $('ctRefuse').addEventListener('click', () => {
    refused = true;
    $('ctRefuse').classList.add('ct-no');
    audio.play('melee', null, 0.6);
    say(refuseLine() || OFFICER.refuse);
    pad.focus({ preventScroll: true });
  });

  $('ctSign').addEventListener('click', () => {
    if (locked || ink <= 0.9) return;
    locked = true;
    pad.classList.add('locked');
    markSeen();
    // Copy the signature onto the contract's signature line, then stamp it.
    const inkCv = $('ctInk'), ic = inkCv.getContext('2d');
    ic.clearRect(0, 0, inkCv.width, inkCv.height);
    for (const s of strokes) drawStroke(ic, s, inkCv.width, inkCv.height);
    const paper = $('ctPaper');
    paper.scrollTo({ top: paper.scrollHeight, behavior: 'smooth' });
    $('ctSignArea').style.display = 'none';
    officer.innerHTML = '<b>«Добро пожаловать.»</b><p>Welcome. He brings the stamp down hard.</p>';
    setTimeout(() => {
      paper.classList.add('stamped');
      audio.play('truckHit', null, 0.8);
    }, 450);
    setTimeout(() => {
      $('ctReveal').classList.add('show');
      $('ctGo').focus({ preventScroll: true });
    }, 1300);
  });

  const finish = () => { window.removeEventListener('resize', fit); onDone?.(); };
  $('ctGo').addEventListener('click', finish);
  $('ctSkip')?.addEventListener('click', finish);
  window.addEventListener('resize', fit);
  requestAnimationFrame(fit);
}

// Strokes are stored in 0..1 box coordinates and drawn in pixels, in blue ballpoint.
function drawStroke(c, s, w, h) {
  if (!s.length) return;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = '#1b2a6b';
  c.lineWidth = Math.max(2, Math.min(w, h) * 0.022);
  c.beginPath();
  c.moveTo(s[0][0] * w, s[0][1] * h);
  if (s.length === 1) c.lineTo(s[0][0] * w + 0.5, s[0][1] * h);
  for (let i = 1; i < s.length; i++) c.lineTo(s[i][0] * w, s[i][1] * h);
  c.stroke();
}

// A hurried looping scrawl along the signature line, in box coordinates.
function scrawlPath() {
  const pts = [];
  const n = 90;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = 0.14 + t * 0.7;
    const loop = Math.sin(t * Math.PI * 7) * 0.16 * (1 - t * 0.5);
    const y = 0.62 - loop - Math.sin(t * Math.PI) * 0.08 + (Math.random() - 0.5) * 0.015;
    pts.push([x + Math.cos(t * Math.PI * 7) * 0.02, y]);
  }
  pts.push([0.86, 0.66], [0.9, 0.7]);
  return pts;
}
