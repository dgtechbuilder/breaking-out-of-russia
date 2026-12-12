// Campaign prologue, the other road in: the factory job simulator.
// Find a "factory job in Kazakhstan" on a jobs site, fill in the application (this builds your
// character), haggle with the agent Mr. Tunde over a stack of fees while your savings drain, then
// pass his "trial shift" on a packing line mini-game. Whatever you score, you're hired. The ticket
// routes through Moscow. Nobody is waiting for the connecting flight.
// Self-contained like dating.js: injects its own screen and styles. Calls onDone(profile).
import { audio } from '../core/audio.js';
import { loadProfile, saveProfile, homeOf, esc, heroName } from './profile.js';
import { fieldsHTML, stageHTML, bindCreator } from './creator.js';
import { unmountPreview } from './preview3d.js';

const SEEN_KEY = 'bfr_factory';
function seen() { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } }
function markSeen() { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ } }

const START_SAVINGS = 1650;
const JOBS = [
  { title: 'Warehouse Assistant', where: 'Dubai, UAE', pay: '$1,200 / month', tag: 'Position filled', dead: true },
  { title: 'Factory Packer', where: 'Almaty, Kazakhstan', pay: '$1,800 / month', tag: 'URGENT · 12 places left', perks: ['Free housing', 'Visa sponsored', 'Flight paid back'], hot: true },
  { title: 'Farm Worker', where: 'Poland', pay: '€900 / month', tag: 'Expired', dead: true },
  { title: 'Security Guard', where: 'Doha, Qatar', pay: '$1,000 / month', tag: 'Position filled', dead: true },
];
const SKILLS = ['Warehouse', 'Driving', 'Building', 'Farming', 'Nothing yet'];

const AGENT_AVATAR = `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#cfe9dc"/>
  <path d="M14 100c2-20 16-30 36-30s34 10 36 30z" fill="#1d2b4a"/><path d="M44 70l6 14 6-14z" fill="#f4f1ec"/><path d="M48 74h4l2 18h-8z" fill="#c4231a"/>
  <rect x="43" y="58" width="14" height="14" fill="#6a4128"/><ellipse cx="50" cy="44" rx="19" ry="22" fill="#6a4128"/>
  <path d="M31 38c1-12 9-19 19-19s18 7 19 19c-4-4-10-6-19-6s-15 2-19 6z" fill="#141210"/>
  <rect x="35" y="40" width="12" height="8" rx="2" fill="#141210"/><rect x="53" y="40" width="12" height="8" rx="2" fill="#141210"/><path d="M47 43h6" stroke="#141210" stroke-width="2"/>
  <path d="M42 56q8 6 16 0" stroke="#2a1208" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>`;

// The agent chat. Each step: his lines, then your reply options as [your line, ...his answer].
// fee: dollars that leave your savings once you reply.
const SCRIPT = [
  {
    her: ['Good afternoon {name}! This is Mr. Tunde from Golden Gate Global Recruitment 🌍', 'Your application is very strong. The factory in Almaty wants you.'],
    you: [
      ['Thank you sir! When can I start?', 'I like a man who is ready! First we do the paperwork.'],
      ['Is this company real? 🤔', 'Very real. 300 of my boys are there now, sending money home every month. First we do the paperwork.'],
    ],
  },
  {
    her: ['Processing fee is $450. It covers your file, the medical and the employer letter.'],
    fee: 450,
    you: [
      ['OK. I will send it today.', 'Received ✅ You are a serious man.'],
      ['That is a lot of money...', 'Everybody pays it, my brother. Your first salary covers it in one week. Received ✅'],
    ],
  },
  {
    her: ['Good news: the visa is approved!', 'Small thing: the embassy needs a "visa speed fee" of $600, or the slot goes to the next person.'],
    fee: 600,
    you: [
      ['Fine. Sending.', 'Received ✅ Now the company wants to see you work.'],
      ['You did not tell me about this fee.', 'It is new this month, not my fault. The embassy is the embassy. Received ✅ Now the company wants to see you work.'],
    ],
  },
  {
    her: ['They need a short trial shift on the packing line. Online test, 30 seconds. Don\'t worry, it is easy.'],
    you: [['I\'m ready.', null], ['What if I fail?', 'Nobody fails with Tunde 😄 Go.']],
    game: true,
  },
  {
    her: ['{score}', 'Last thing. Flights to Almaty are full, so you fly through Moscow. My partner meets you there with your connecting ticket.', '[ticket]', 'Airport tax and "partner handling": $480.'],
    fee: 480,
    you: [
      ['Thank you Mr. Tunde! Sending.', 'Received ✅ Safe journey, my brother. Big money is waiting.'],
      ['Why Moscow? The job is in Kazakhstan.', 'It is just a connection, one night. Everybody goes this way. Received ✅ Safe journey, my brother.'],
    ],
  },
];

const CSS = `
#s-factory .inner { max-width: 1120px; padding-top: 28px; }
.fx-wrap { display: flex; gap: 30px; align-items: flex-start; justify-content: center; flex-wrap: wrap; margin-top: 8px; }
.fx-side { flex: 1 1 280px; max-width: 380px; }
.fx-side p { font-size: 18px; line-height: 1.45; opacity: .9; }
.fx-dev { position: relative; flex: 0 1 600px; max-width: 100%; height: min(640px, 80vh); background: #f4f6f8; color: #1b2430; border-radius: 14px; border: 10px solid #1b1d22; border-bottom-width: 22px; box-shadow: 0 30px 70px rgba(0,0,0,.65), 0 0 0 2px #2a2c33; overflow: hidden; display: flex; flex-direction: column; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; user-select: none; }
.fx-dev.phone { flex-basis: 340px; border-radius: 34px; border-bottom-width: 10px; }
.fx-url { display: flex; align-items: center; gap: 8px; padding: 8px 12px; background: #e3e7ec; font-size: 13px; color: #556; }
.fx-url i { width: 10px; height: 10px; border-radius: 50%; background: #ff5f57; display: inline-block; } .fx-url i + i { background: #febc2e; } .fx-url i + i + i { background: #28c840; }
.fx-url span { flex: 1; background: #fff; border-radius: 6px; padding: 4px 10px; margin-left: 6px; }
.fx-bar { display: flex; align-items: center; gap: 10px; padding: 12px 16px; background: linear-gradient(90deg, #1f6f5c, #2a8f6e); color: #fff; }
.fx-bar .fx-logo { font-family: var(--marker); font-size: 22px; flex: 1; }
.fx-bar small { opacity: .9; }
.fx-dev.phone .fx-bar { padding-top: 26px; background: #075e54; }
.fx-bar .fx-av { width: 38px; height: 38px; border-radius: 50%; overflow: hidden; border: 2px solid #fff; flex: none; }
.fx-bar .fx-av svg, .fx-msg .fx-mav svg { width: 100%; height: 100%; display: block; }
.fx-bar .fx-who { flex: 1; line-height: 1.15; } .fx-bar .fx-who b { display: block; font-size: 16px; } .fx-bar .fx-who small { font-size: 12px; }
.fx-body { flex: 1; overflow-y: auto; padding: 16px; }
.fx-dev.phone .fx-body { background: #ece5dd; padding: 12px; }
.fx-body h4 { margin: 0 0 6px; font-size: 20px; }
.fx-note { font-size: 13px; color: #667; margin: 0 0 12px; }
.fx-job { display: flex; gap: 12px; align-items: center; background: #fff; border: 1px solid #dde3ea; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; }
.fx-job.dead { opacity: .45; }
.fx-job.hot { border: 2px solid #2a8f6e; box-shadow: 0 6px 18px rgba(42,143,110,.18); }
.fx-job .fx-ic { width: 44px; height: 44px; border-radius: 10px; background: #e8f3ee; display: grid; place-items: center; font-size: 22px; flex: none; }
.fx-job .fx-jt { flex: 1; line-height: 1.3; } .fx-job b { font-size: 16px; } .fx-job small { color: #667; display: block; }
.fx-job .fx-tag { font-size: 11px; font-weight: 800; letter-spacing: .06em; color: #888; }
.fx-job.hot .fx-tag { color: #d12d1f; animation: fxblink 1.2s infinite; }
.fx-perks { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
.fx-perks span { font-size: 11px; background: #e8f3ee; color: #1f6f5c; padding: 2px 8px; border-radius: 999px; font-weight: 700; }
.fx-btn { font: inherit; font-weight: 800; font-size: 15px; letter-spacing: .03em; padding: 11px 18px; border: 0; border-radius: 10px; color: #fff; background: #2a8f6e; cursor: pointer; }
.fx-btn.wide { display: block; width: 100%; margin-top: 6px; padding: 13px; }
.fx-btn:focus-visible, .fx-btn.padfocus { outline: 3px solid #ffb000; outline-offset: 2px; }
.fx-form { display: grid; grid-template-columns: 1fr; gap: 0; --cr-accent: #2a8f6e; --cr-line: #d5dde5; --cr-radius: 8px; --cr-chip-radius: 8px; --cr-label: #5b6875; }
.fx-wallet { display: flex; align-items: center; gap: 10px; margin-top: 16px; padding: 12px 14px; background: var(--panel); border-left: 4px solid #e0a21c; }
.fx-wallet b { font-family: var(--cond); font-size: 30px; letter-spacing: .04em; }
.fx-wallet small { display: block; opacity: .75; font-size: 13px; letter-spacing: .08em; text-transform: uppercase; }
.fx-wallet .fx-meter { flex: 1; height: 8px; background: rgba(255,255,255,.12); border-radius: 4px; overflow: hidden; }
.fx-wallet .fx-meter div { height: 100%; background: linear-gradient(90deg, #e0a21c, #2fc46a); transition: width .8s; }
.fx-wallet.drop b { animation: fxdrop .6s; }
.fx-msg { display: flex; gap: 7px; align-items: flex-end; margin-bottom: 7px; animation: fxpop .25s; }
.fx-msg .fx-mav { width: 26px; height: 26px; border-radius: 50%; overflow: hidden; flex: none; }
.fx-msg .fx-b { max-width: 80%; padding: 7px 11px; border-radius: 10px 10px 10px 2px; background: #fff; box-shadow: 0 1px 1px rgba(0,0,0,.12); font-size: 15px; line-height: 1.35; }
.fx-msg.me { justify-content: flex-end; }
.fx-msg.me .fx-b { background: #dcf8c6; border-radius: 10px 10px 2px 10px; }
.fx-msg.paid .fx-b { background: #fff7e0; border: 1px dashed #e0a21c; font-weight: 700; }
.fx-typing .fx-b { display: flex; gap: 4px; padding: 11px; }
.fx-typing i { width: 7px; height: 7px; border-radius: 50%; background: #bbb; animation: fxdot 1s infinite; }
.fx-typing i:nth-child(2) { animation-delay: .15s; } .fx-typing i:nth-child(3) { animation-delay: .3s; }
.fx-ticket { width: 236px; border-radius: 12px; overflow: hidden; background: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.15); font-size: 12px; }
.fx-ticket .tk-top { background: #1d3b8f; color: #fff; padding: 6px 10px; font-weight: 700; letter-spacing: .08em; font-size: 11px; }
.fx-ticket .tk-route { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px 2px; font-size: 20px; font-weight: 800; }
.fx-ticket .tk-route span { font-size: 14px; color: #999; } .fx-ticket .tk-route s { color: #aaa; font-size: 16px; }
.fx-ticket .tk-meta { display: flex; justify-content: space-between; padding: 2px 12px 8px; color: #666; }
.fx-ticket .tk-name { border-top: 1px dashed #ccc; padding: 6px 12px 8px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
.fx-replies { padding: 10px; background: #f6f6f6; border-top: 1px solid #ddd; display: flex; flex-direction: column; gap: 6px; min-height: 58px; }
.fx-replies button { font: inherit; font-size: 14px; text-align: left; padding: 9px 12px; border-radius: 14px; border: 2px solid #b9e3cf; background: #fff; color: #075e54; cursor: pointer; animation: fxpop .25s; }
.fx-replies button:hover, .fx-replies button:focus-visible, .fx-replies button.padfocus { background: #128c7e; border-color: #128c7e; color: #fff; outline: none; }
.fx-replies .fx-hint { font-size: 12px; color: #999; text-align: center; padding-top: 10px; }
.fx-end { text-align: center; padding: 20px 8px; color: #667; font-size: 13px; }
.fx-end b { display: block; color: #1b2430; font-size: 16px; margin-bottom: 4px; }
.fx-later h3 { font-family: var(--marker); font-weight: 400; font-size: 32px; margin: 10px 0 8px; color: #fff; }
.fx-later { animation: fadein .6s; }
.fx-skip { position: absolute; top: 14px; right: 18px; }
/* packing-line mini-game */
.fx-game { display: flex; flex-direction: column; height: 100%; }
.fx-hud { display: flex; justify-content: space-between; align-items: center; font-weight: 800; font-size: 15px; margin-bottom: 10px; }
.fx-hud .fx-time { font-family: var(--cond); font-size: 26px; color: #d12d1f; }
.fx-belt { position: relative; height: 170px; border-radius: 12px; background: #39424d; overflow: hidden; box-shadow: inset 0 -12px 0 #2a3038, inset 0 12px 0 #2a3038; touch-action: manipulation; cursor: pointer; }
.fx-belt::before { content: ''; position: absolute; inset: 60px 0 auto 0; height: 50px; background: repeating-linear-gradient(90deg, #4a5560 0 22px, #3f4954 22px 44px); background-size: 44px 100%; animation: fxbelt var(--belt, .6s) linear infinite; }
.fx-zone { position: absolute; top: 18px; bottom: 18px; left: 62%; width: 96px; border: 3px dashed #ffd23a; border-radius: 10px; background: rgba(255,210,58,.08); }
.fx-zone::after { content: 'PACK'; position: absolute; top: -2px; left: 0; right: 0; text-align: center; font-size: 10px; font-weight: 900; letter-spacing: .2em; color: #ffd23a; }
.fx-stamp { position: absolute; left: calc(62% + 18px); top: -70px; width: 60px; height: 70px; transition: top .08s; z-index: 2; }
.fx-stamp div { width: 18px; height: 40px; margin: 0 auto; background: #8b98a6; border-radius: 4px 4px 0 0; }
.fx-stamp span { display: block; width: 60px; height: 22px; background: #c4231a; border-radius: 4px; }
.fx-stamp.down { top: 20px; }
.fx-box { position: absolute; top: 58px; width: 62px; height: 54px; border-radius: 6px; background: linear-gradient(180deg, #d9a35e, #c18a46); box-shadow: inset 0 -6px 0 rgba(0,0,0,.12); display: grid; place-items: center; font-size: 22px; }
.fx-box::before { content: ''; position: absolute; left: 50%; top: 0; bottom: 0; width: 10px; margin-left: -5px; background: rgba(255,255,255,.35); }
.fx-box.bad { background: linear-gradient(180deg, #a5564a, #8a3d33); }
.fx-box.packed { background: linear-gradient(180deg, #7fc98c, #4f9e5d); }
.fx-box.packed::after { content: '✓'; color: #fff; font-weight: 900; position: relative; }
.fx-box.wrong { animation: fxshake .3s; }
.fx-pop { position: absolute; top: 8px; font-weight: 900; font-size: 18px; animation: fxfloat .8s forwards; pointer-events: none; }
.fx-pack { margin-top: 14px; font-size: 22px; padding: 16px; }
.fx-rules { font-size: 13px; color: #556; margin: 10px 0 0; line-height: 1.4; }
.fx-result { text-align: center; padding-top: 20px; }
.fx-result b { font-family: var(--cond); font-size: 60px; display: block; color: #2a8f6e; }
@keyframes fxbelt { to { background-position: 44px 0; } }
@keyframes fxpop { from { transform: scale(.94) translateY(6px); opacity: 0; } }
@keyframes fxdot { 50% { transform: translateY(-4px); background: #999; } }
@keyframes fxblink { 50% { opacity: .4; } }
@keyframes fxdrop { 30% { color: #ff5a4a; transform: translateY(3px); } }
@keyframes fxshake { 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); } }
@keyframes fxfloat { to { transform: translateY(-30px); opacity: 0; } }
@media (max-height: 560px) {
  #s-factory .inner { padding-top: 10px; }
  #s-factory h2 { display: none; }
  .fx-dev { height: 92vh; }
  .fx-side p { font-size: 15px; }
  .fx-belt { height: 130px; } .fx-box { top: 40px; } .fx-belt::before { top: 42px; }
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
  sec.id = 's-factory';
  document.body.appendChild(sec);
}

/** Fill the factory-job screen. The caller shows it (show('factory')); onDone(profile) at the end. */
export function setupFactory(onDone) {
  mount();
  const sec = document.getElementById('s-factory');
  const prof = loadProfile();
  prof.path = 'factory';
  if (!SKILLS.includes(prof.skill)) prof.skill = SKILLS[0];
  let savings = START_SAVINGS, score = 0;
  sec.innerHTML = `<div class="inner">
    ${seen() ? '<button class="b small fx-skip" id="fxSkip">Skip</button>' : ''}
    <div class="sub" id="fxSub">Prologue · home</div>
    <h2 id="fxTitle">A job abroad</h2>
    <div class="fx-wrap">
      <div class="fx-dev" id="fxDev"><div class="fx-url" id="fxUrl"><i></i><i></i><i></i><span>goldengate-global-jobs.com/vacancies</span></div><div class="fx-bar" id="fxBar"></div><div class="fx-body" id="fxBody"></div><div class="fx-replies" id="fxReplies" style="display:none"></div></div>
      <div class="fx-side"><div id="fxSide"></div>
        <div class="fx-wallet" id="fxWallet"><div><small>Your savings</small><b id="fxCash">$${START_SAVINGS.toLocaleString()}</b></div><div class="fx-meter"><div id="fxMeter" style="width:100%"></div></div></div>
      </div>
    </div>
  </div>`;
  const $ = (id) => document.getElementById(id);
  const dev = $('fxDev'), bar = $('fxBar'), body = $('fxBody'), replies = $('fxReplies'), side = $('fxSide');
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  let gameStop = null;
  const fill = (s) => s.replace(/\{name\}/g, heroName(prof)).replace(/\{country\}/g, homeOf(prof).country).replace(/\{city\}/g, homeOf(prof).city).replace(/\{code\}/g, homeOf(prof).code);
  const focusFirst = (root) => setTimeout(() => root.querySelector('button')?.focus({ preventScroll: true }), 30);
  const finish = () => { timers.forEach(clearTimeout); gameStop?.(); unmountPreview(); saveProfile(prof); onDone?.(prof); };
  $('fxSkip')?.addEventListener('click', finish);

  const pay = (amount) => {
    savings = Math.max(0, savings - amount);
    $('fxCash').textContent = '$' + savings.toLocaleString();
    $('fxMeter').style.width = `${(savings / START_SAVINGS) * 100}%`;
    const w = $('fxWallet');
    w.classList.remove('drop'); void w.offsetWidth; w.classList.add('drop');
    audio.play('pickup', null, 0.35);
  };

  // ---------------- 1. the jobs site
  function listStep() {
    bar.innerHTML = '<span class="fx-logo">Golden Gate Global</span><small>Jobs abroad · since 2009</small>';
    side.innerHTML = `<p>Two years of small jobs in ${esc(homeOf(prof).city)}, and nothing left at the end of each month.</p><p>A friend of a friend sent you a link. "They are hiring abroad. Real money."</p>`;
    body.innerHTML = `<h4>Vacancies</h4><p class="fx-note">Verified employers · Visa support · Fast processing ✈</p>
      ${JOBS.map((j, i) => `<div class="fx-job ${j.dead ? 'dead' : ''} ${j.hot ? 'hot' : ''}"><div class="fx-ic">${j.hot ? '🏭' : '📦'}</div><div class="fx-jt"><b>${j.title}</b><small>📍 ${j.where} · ${j.pay}</small>${j.perks ? `<div class="fx-perks">${j.perks.map((p) => `<span>${p}</span>`).join('')}</div>` : ''}<div class="fx-tag">${j.tag}</div></div>${j.hot ? `<button class="fx-btn" id="fxApply" type="button">Apply</button>` : ''}</div>`).join('')}`;
    $('fxApply').addEventListener('click', () => { audio.play('click', null, 0.4); formStep(); });
    focusFirst(body);
  }

  // ---------------- 2. the application form (character creation)
  function formStep() {
    bar.innerHTML = '<span class="fx-logo">Golden Gate Global</span><small>Application · Factory Packer</small>';
    side.innerHTML = `<p>The form wants a photo. You borrow your cousin's good shirt.</p><p>This is who you'll be for the rest of the story.</p>${stageHTML(prof)}`;
    const extra = `<div class="cr-field"><label>Work experience</label><div class="cr-chips" id="fxSkills">${SKILLS.map((s) => `<button type="button" class="${prof.skill === s ? 'on' : ''}" data-s="${s}">${s}</button>`).join('')}</div></div>`;
    body.innerHTML = `<h4>Apply: Factory Packer, Almaty</h4><p class="fx-note">Takes 2 minutes. An agent will contact you on WhatsApp.</p>
      <div class="fx-form">${fieldsHTML(prof, { nameLabel: 'Full name', homeLabel: 'Country', extra })}</div>
      <button class="fx-btn wide" id="fxSend" type="button">Submit application</button>`;
    bindCreator(sec, prof);
    $('fxSkills').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      prof.skill = b.dataset.s;
      $('fxSkills').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      audio.play('click', null, 0.3);
    });
    $('fxSend').addEventListener('click', () => {
      prof.name = (prof.name || '').trim() || 'Emeka';
      saveProfile(prof);
      unmountPreview();
      audio.play('objective', null, 0.4);
      body.innerHTML = `<div class="fx-end"><b>Application received ✅</b>Reference GG-${Math.floor(10000 + Math.random() * 89999)}. An agent will message you shortly.</div>`;
      side.innerHTML = `<p>The next morning, your phone buzzes.</p>`;
      later(chatStep, 1500);
    });
  }

  // ---------------- 3. WhatsApp with the agent
  function chatStep() {
    dev.classList.add('phone');
    $('fxUrl').style.display = 'none';
    bar.innerHTML = `<div class="fx-av">${AGENT_AVATAR}</div><div class="fx-who"><b>Mr. Tunde · Golden Gate</b><small>online</small></div>`;
    body.innerHTML = '';
    replies.style.display = '';
    $('fxSub').textContent = 'Prologue · two weeks of messages';
    side.innerHTML = `<p>He calls you "my brother" from the very first message.</p>`;
    runStep(0);
  }

  const scrollDown = () => { body.scrollTop = body.scrollHeight; };
  function bubble(text, cls = '') {
    const d = document.createElement('div');
    d.className = 'fx-msg ' + cls;
    if (text === '[ticket]') {
      const h = homeOf(prof);
      d.innerHTML = `<div class="fx-mav">${AGENT_AVATAR}</div><div class="fx-ticket"><div class="tk-top">E-TICKET · ONE WAY</div><div class="tk-route">${h.code}<span>✈</span>SVO<span>✈</span><s>ALA</s></div><div class="tk-meta"><span>${esc(h.city)}</span><span>Moscow · Almaty</span></div><div class="tk-name">${esc(prof.name)} · seat 41A</div></div>`;
    } else {
      d.innerHTML = `${cls.includes('me') || cls.includes('paid') ? '' : `<div class="fx-mav">${AGENT_AVATAR}</div>`}<div class="fx-b">${esc(fill(text))}</div>`;
    }
    body.appendChild(d);
    scrollDown();
  }
  function heSays(lines, cb) {
    let i = 0;
    const next = () => {
      if (i >= lines.length) { cb?.(); return; }
      const t = document.createElement('div');
      t.className = 'fx-msg fx-typing';
      t.innerHTML = `<div class="fx-mav">${AGENT_AVATAR}</div><div class="fx-b"><i></i><i></i><i></i></div>`;
      body.appendChild(t);
      scrollDown();
      let line = lines[i++];
      if (line === '{score}') line = scoreLine();
      later(() => { t.remove(); bubble(line); audio.play('click', null, 0.25); later(next, 300); }, 500 + Math.min(1000, fill(line).length * 16));
    };
    next();
  }
  const scoreLine = () => (score >= 12 ? `${score} boxes! The factory manager says you are the best this month 🔥`
    : score >= 5 ? `${score} boxes. Very good! The factory is happy. You are hired 🎉`
      : `${score} boxes... small small, they will train you. You are hired anyway 🎉`);

  function runStep(n) {
    const step = SCRIPT[n];
    replies.innerHTML = '<div class="fx-hint">Mr. Tunde is typing…</div>';
    heSays(step.her, () => {
      replies.innerHTML = step.you.map(([t], i) => `<button type="button" data-i="${i}">${esc(fill(t))}</button>`).join('');
      replies.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        const [mine, ...answer] = step.you[Number(b.dataset.i)];
        audio.play('click', null, 0.4);
        replies.innerHTML = '';
        bubble(mine, 'me');
        if (step.fee) later(() => { bubble(`💸 You sent $${step.fee}`, 'me paid'); pay(step.fee); }, 450);
        later(() => heSays(answer.filter(Boolean), () => {
          if (step.game) gameStep(() => runStep(n + 1));
          else if (n + 1 < SCRIPT.length) runStep(n + 1);
          else ending();
        }), step.fee ? 1100 : 500);
      }));
      focusFirst(replies);
    });
  }

  // ---------------- 4. the trial shift: a packing-line mini-game
  function gameStep(next) {
    const chat = body.innerHTML;
    dev.classList.remove('phone');
    replies.style.display = 'none';
    bar.innerHTML = '<span class="fx-logo">Golden Gate · Trial shift</span><small>Online assessment</small>';
    side.innerHTML = `<p>A link opens on your cousin's laptop. A packing line, a timer, and a big red button.</p>`;
    body.innerHTML = `<div class="fx-game">
      <div class="fx-hud"><span>Packed <b id="fxScore">0</b></span><span id="fxCombo"></span><span class="fx-time" id="fxTime">0:30</span></div>
      <div class="fx-belt" id="fxBelt"><div class="fx-zone"></div><div class="fx-stamp" id="fxStamp"><div></div><span></span></div></div>
      <button class="fx-btn wide fx-pack" id="fxPack" type="button">PACK! (Space / A / tap the belt)</button>
      <p class="fx-rules">Hit PACK when a box is inside the yellow zone. Leave the red, damaged boxes alone. The belt speeds up.</p>
    </div>`;
    const belt = $('fxBelt'), stamp = $('fxStamp');
    const boxes = [];
    let t = 0, spawnIn = 0.4, speed = 150, combo = 0, done = false, raf = 0, last = performance.now();
    score = 0;
    const zone = () => { const w = belt.clientWidth; return [w * 0.62, w * 0.62 + 96]; };
    const pop = (text, color, x) => {
      const d = document.createElement('div');
      d.className = 'fx-pop';
      d.style.left = `${x}px`; d.style.color = color;
      d.textContent = text;
      belt.appendChild(d);
      setTimeout(() => d.remove(), 800);
    };
    const press = () => {
      if (done) return;
      stamp.classList.add('down');
      setTimeout(() => stamp.classList.remove('down'), 110);
      const [z0, z1] = zone();
      const hit = boxes.find((b) => !b.done && b.x + 31 > z0 && b.x + 31 < z1);
      if (!hit) { combo = 0; pop('Miss', '#ffd23a', z0); audio.play('empty', null, 0.4); }
      else if (hit.bad) { hit.done = true; hit.el.classList.add('wrong'); combo = 0; score = Math.max(0, score - 1); pop('Damaged! −1', '#ff6a5a', z0); audio.play('hurt', null, 0.3); }
      else { hit.done = true; hit.el.classList.add('packed'); combo++; score += combo >= 5 ? 2 : 1; pop(combo >= 5 ? `+2 combo ×${combo}` : '+1', '#7dffa0', z0); audio.play('melee', null, 0.35); }
      $('fxScore').textContent = score;
      $('fxCombo').textContent = combo >= 3 ? `🔥 ${combo} in a row` : '';
    };
    $('fxPack').addEventListener('click', press);
    belt.addEventListener('pointerdown', (e) => { e.preventDefault(); press(); });
    const key = (e) => { if (e.code === 'Space' && document.activeElement !== $('fxPack')) { e.preventDefault(); press(); } };
    window.addEventListener('keydown', key);
    const stop = () => { done = true; cancelAnimationFrame(raf); window.removeEventListener('keydown', key); gameStop = null; };
    gameStop = stop;
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!belt.isConnected) { stop(); return; }
      t += dt;
      speed = 150 + t * 7;
      belt.style.setProperty('--belt', `${(44 / speed).toFixed(3)}s`);
      spawnIn -= dt;
      if (spawnIn <= 0) {
        spawnIn = Math.max(0.55, 1.15 - t * 0.02) + Math.random() * 0.35;
        const el = document.createElement('div');
        const bad = t > 3 && Math.random() < 0.22;
        el.className = 'fx-box' + (bad ? ' bad' : '');
        el.textContent = bad ? '✕' : '';
        belt.appendChild(el);
        boxes.push({ el, x: -70, bad, done: false });
      }
      for (let i = boxes.length - 1; i >= 0; i--) {
        const b = boxes[i];
        b.x += speed * dt;
        b.el.style.transform = `translateX(${b.x}px)`;
        if (!b.done && !b.bad && b.x + 31 > zone()[1] + 4) { b.done = true; combo = 0; $('fxCombo').textContent = ''; }
        if (b.x > belt.clientWidth + 10) { b.el.remove(); boxes.splice(i, 1); }
      }
      const left = Math.max(0, 30 - t);
      $('fxTime').textContent = `0:${String(Math.ceil(left)).padStart(2, '0')}`;
      if (left <= 0) {
        stop();
        audio.play('objective', null, 0.5);
        body.innerHTML = `<div class="fx-result"><p>Shift over</p><b>${score}</b><p>boxes packed</p><button class="fx-btn" id="fxBack" type="button">Back to WhatsApp</button></div>`;
        $('fxBack').addEventListener('click', () => {
          dev.classList.add('phone');
          bar.innerHTML = `<div class="fx-av">${AGENT_AVATAR}</div><div class="fx-who"><b>Mr. Tunde · Golden Gate</b><small>online</small></div>`;
          body.innerHTML = chat;
          replies.style.display = '';
          side.innerHTML = `<p>He answers before you can put the phone down.</p>`;
          scrollDown();
          next();
        });
        focusFirst(body);
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    setTimeout(() => $('fxPack')?.focus({ preventScroll: true }), 30);
  }

  // ---------------- 5. Moscow
  function ending() {
    replies.innerHTML = '';
    replies.style.display = 'none';
    markSeen();
    later(() => {
      bar.innerHTML = `<div class="fx-av">${AGENT_AVATAR}</div><div class="fx-who"><b>Mr. Tunde · Golden Gate</b><small>last seen 3 days ago</small></div>`;
      body.insertAdjacentHTML('beforeend', `<div class="fx-msg me"><div class="fx-b">I landed. Where is your partner?</div></div><div class="fx-msg me"><div class="fx-b">Mr. Tunde??</div></div><div class="fx-end"><b>✓ Delivered, never read.</b>This number is no longer on WhatsApp.</div>`);
      scrollDown();
      $('fxSub').textContent = 'Prologue · three weeks later';
      $('fxTitle').textContent = 'Sheremetyevo Airport, Moscow';
      side.innerHTML = `<div class="fx-later"><p>There is no flight to Almaty on the departures board. There never was.</p>
        <p>You have $${savings.toLocaleString()} left of $${START_SAVINGS.toLocaleString()} saved. Mr. Tunde's number is switched off.</p>
        <p>Two men in uniform are holding a card with your name on it. "Your agent sent us," one says, and takes your passport "for registration".</p>
        <div class="btns"><button class="b primary" id="fxGo">Go with them</button></div></div>`;
      $('fxGo').addEventListener('click', finish);
      focusFirst(side);
    }, 1400);
  }

  listStep();
}
