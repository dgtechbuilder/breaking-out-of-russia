// Campaign prologue, part one: make a profile on a dating app, match with "Anastasia" and chat.
// She is sweet, fast and very interested. Every road in the conversation ends with a plane ticket
// to Moscow and a promise that she'll be waiting at arrivals. She won't be.
// Self-contained like contract.js: injects its own screen and styles. Calls onDone(profile).
import { audio } from '../core/audio.js';

const PROFILE_KEY = 'bfr_profile';
const SEEN_KEY = 'bfr_dating';

export const HOMES = [
  { id: 'ng', country: 'Nigeria', city: 'Lagos', code: 'LOS' },
  { id: 'gh', country: 'Ghana', city: 'Accra', code: 'ACC' },
  { id: 'ke', country: 'Kenya', city: 'Nairobi', code: 'NBO' },
  { id: 'zw', country: 'Zimbabwe', city: 'Harare', code: 'HRE' },
  { id: 'sn', country: 'Senegal', city: 'Dakar', code: 'DSS' },
  { id: 'cm', country: 'Cameroon', city: 'Douala', code: 'DLA' },
  { id: 'ug', country: 'Uganda', city: 'Kampala', code: 'EBB' },
];
const SKINS = ['#5a3420', '#7a4a2c', '#9a6440', '#c08a5e'];
const HAIRS = ['Short', 'Fade', 'Locs', 'Bald'];
const SHIRTS = ['#c4231a', '#2a6fdb', '#2f9e55', '#e0a21c', '#222428'];

const DEFAULT_PROFILE = { name: 'Emeka', home: 'ng', age: 26, skin: 1, hair: 1, shirt: 0, bio: 'Hard worker. Looking for something real.' };

export function loadProfile() {
  try { return { ...DEFAULT_PROFILE, ...JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}') }; } catch { return { ...DEFAULT_PROFILE }; }
}
function saveProfile(p) { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* ignore */ } }
function seen() { try { return localStorage.getItem(SEEN_KEY) === '1'; } catch { return false; } }
function markSeen() { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* ignore */ } }
export const homeOf = (p) => HOMES.find((h) => h.id === p.home) || HOMES[0];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ------------------------------------------------------------------ avatars (inline SVG)
function playerAvatar(p) {
  const skin = SKINS[p.skin] || SKINS[0], shirt = SHIRTS[p.shirt] || SHIRTS[0];
  const hair = {
    Short: '<path d="M30 40c0-14 9-22 20-22s20 8 20 22c-3-6-9-9-20-9s-17 3-20 9z" fill="#141210"/>',
    Fade: '<path d="M31 38c1-12 9-19 19-19s18 7 19 19c-4-4-10-6-19-6s-15 2-19 6z" fill="#141210"/><path d="M31 38c0 4 1 7 2 9M69 38c0 4-1 7-2 9" stroke="#141210" stroke-width="2" opacity=".5"/>',
    Locs: '<path d="M28 44c0-17 10-26 22-26s22 9 22 26" fill="#1a1512"/>' + [30, 36, 42, 58, 64, 70].map((x) => `<rect x="${x - 2.5}" y="38" width="5" height="30" rx="2.5" fill="#1a1512"/>`).join(''),
    Bald: '<path d="M38 26c6-3 14-3 20 0" stroke="#fff" stroke-width="2" opacity=".25" fill="none"/>',
  }[HAIRS[p.hair]] || '';
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#d9e4f2"/>
    <path d="M14 100c2-20 16-30 36-30s34 10 36 30z" fill="${shirt}"/>
    <rect x="43" y="58" width="14" height="14" fill="${skin}"/>
    <ellipse cx="50" cy="44" rx="19" ry="22" fill="${skin}"/>
    <ellipse cx="31" cy="46" rx="3.5" ry="5" fill="${skin}"/><ellipse cx="69" cy="46" rx="3.5" ry="5" fill="${skin}"/>
    ${hair}
    <circle cx="43" cy="45" r="2.2" fill="#111"/><circle cx="57" cy="45" r="2.2" fill="#111"/>
    <path d="M44 55q6 5 12 0" stroke="#2a1208" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>`;
}

const HER_AVATAR = `<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="dtBg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb0c4"/><stop offset="1" stop-color="#ff6f91"/></linearGradient></defs>
  <rect width="100" height="100" fill="url(#dtBg)"/>
  <path d="M22 100c0-26 10-56 28-56s28 30 28 56z" fill="#e8c46a"/>
  <path d="M16 100c2-18 16-26 34-26s32 8 34 26z" fill="#f4f1ec"/>
  <rect x="44" y="58" width="12" height="14" fill="#f2cfb6"/>
  <ellipse cx="50" cy="44" rx="17" ry="20" fill="#f6d8c2"/>
  <path d="M31 46c-2-20 8-29 19-29s22 8 19 29c-2-12-9-17-19-18-9 1-17 6-19 18z" fill="#f0cf74"/>
  <path d="M42 44q2-2 4 0M54 44q2-2 4 0" stroke="#3a2a1a" stroke-width="2" fill="none" stroke-linecap="round"/>
  <ellipse cx="41" cy="52" rx="3.5" ry="2" fill="#ff9aa8" opacity=".6"/><ellipse cx="59" cy="52" rx="3.5" ry="2" fill="#ff9aa8" opacity=".6"/>
  <path d="M45 56q5 4 10 0" stroke="#c43a55" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>`;

// ------------------------------------------------------------------ the conversation
// Each step: her messages, then the player's reply options. Every option moves the story on;
// some get a different answer first. {name}, {country}, {city}, {code} are filled in.
const SCRIPT = [
  {
    her: ['Привет {name}! 😊', 'Sorry, my English is not perfect.', 'I saw your photo and I could not stop smiling.'],
    you: [
      ['Hi Anastasia! Your smile is beautiful too.', 'You make me blush ☺️ Tell me about {country}? I have never been.'],
      ['Is this real? 😅', 'Very real! I am real girl, not robot 😂 Tell me about {country}?'],
    ],
  },
  {
    her: [],
    you: [
      ['The food, the music, the people. You would love it.', 'I want to taste everything with you one day 🥰'],
      ['Honestly, it is hard here right now. Not much work.', 'My poor sweetheart. You work so hard. You deserve a better life ❤️'],
    ],
  },
  {
    her: ['Every night I look at your photo before I sleep.', 'Can I tell you something crazy?', 'I think I am falling for you.'],
    you: [
      ['I feel it too.', 'I knew it! My heart knew it ❤️❤️'],
      ['We have only been talking for a week...', 'Time is nothing when hearts know. My babushka married my grandfather after one month!'],
    ],
  },
  {
    her: ['Come to Moscow. Meet me. Meet my family. 💍', 'I want to be your wife, {name}.'],
    you: [
      ["I can't afford a ticket.", 'Don\'t worry about money, my love.'],
      ["I don't have a visa.", 'Don\'t worry about visa, my love.'],
    ],
  },
  {
    her: ['My cousin works with an agency. They arrange everything: ticket, visa, even a good job so we can build our home together.', '[ticket]', 'Just say yes. I will wait at arrivals with flowers 🌷'],
    you: [
      ['Yes. I\'m coming. ❤️', null],
      ['Let me think about it...', 'You don\'t love me? 💔', 'The agency says the ticket expires tonight.'],
    ],
    // "Think about it" loops back here with only the yes left.
    repeatUntil: 0,
  },
];
const AFTER = ['Yesss!!! 😭❤️ I am the happiest girl in Russia', 'See you in Moscow, my husband 💍'];

const CSS = `
#s-dating .inner { max-width: 1000px; padding-top: 28px; }
.dt-wrap { display: flex; gap: 34px; align-items: center; justify-content: center; flex-wrap: wrap; margin-top: 8px; }
.dt-side { flex: 1 1 280px; max-width: 380px; }
.dt-side p { font-size: 18px; line-height: 1.45; opacity: .9; }
.dt-phone { position: relative; width: 340px; max-width: 100%; height: min(660px, 82vh); background: #fff; color: #1d1b22; border-radius: 34px; border: 10px solid #111216; box-shadow: 0 30px 70px rgba(0,0,0,.65), 0 0 0 2px #2a2c33; overflow: hidden; display: flex; flex-direction: column; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; user-select: none; }
.dt-notch { position: absolute; top: 0; left: 50%; transform: translateX(-50%); width: 110px; height: 20px; background: #111216; border-radius: 0 0 14px 14px; z-index: 3; }
.dt-bar { display: flex; align-items: center; gap: 10px; padding: 26px 16px 10px; background: linear-gradient(90deg, #ff5a7e, #ff8a5b); color: #fff; }
.dt-bar .dt-logo { font-family: var(--marker); font-size: 24px; flex: 1; }
.dt-bar .dt-av { width: 38px; height: 38px; border-radius: 50%; overflow: hidden; border: 2px solid #fff; flex: none; }
.dt-bar .dt-who { flex: 1; line-height: 1.15; }
.dt-bar .dt-who b { display: block; font-size: 16px; }
.dt-bar .dt-who small { font-size: 12px; opacity: .9; }
.dt-body { flex: 1; overflow-y: auto; padding: 14px; background: #fbf7f8; }
.dt-body h4 { margin: 0 0 4px; font-size: 20px; }
.dt-body .dt-note { font-size: 13px; color: #776; margin: 0 0 12px; }
.dt-field { margin-bottom: 12px; }
.dt-field > label { display: block; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #8a7d82; margin-bottom: 5px; }
.dt-field input[type=text] { width: 100%; font: inherit; font-size: 16px; padding: 9px 11px; border: 2px solid #ead9df; border-radius: 10px; background: #fff; color: #1d1b22; user-select: text; }
.dt-field input[type=text]:focus { outline: none; border-color: #ff5a7e; }
.dt-field input[type=range] { width: 100%; accent-color: #ff5a7e; }
.dt-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.dt-chips button { font: inherit; font-size: 13px; font-weight: 600; padding: 6px 10px; border-radius: 999px; border: 2px solid #ead9df; background: #fff; color: #1d1b22; cursor: pointer; }
.dt-chips button.on { background: #ff5a7e; border-color: #ff5a7e; color: #fff; }
.dt-chips button.sw { width: 30px; height: 30px; padding: 0; }
.dt-chips button.sw.on { box-shadow: 0 0 0 3px #fff, 0 0 0 5px #ff5a7e; }
.dt-chips button:focus-visible, .dt-chips button.padfocus { outline: 3px solid #ffb000; }
.dt-preview { display: flex; gap: 12px; align-items: center; margin-bottom: 12px; }
.dt-preview .dt-big { width: 84px; height: 84px; border-radius: 18px; overflow: hidden; flex: none; box-shadow: 0 4px 12px rgba(0,0,0,.15); }
.dt-preview b { font-size: 19px; }
.dt-cta { display: block; width: 100%; font: inherit; font-weight: 800; font-size: 16px; letter-spacing: .04em; padding: 13px; border: 0; border-radius: 999px; color: #fff; background: linear-gradient(90deg, #ff5a7e, #ff8a5b); cursor: pointer; margin-top: 6px; }
.dt-cta:focus-visible, .dt-cta.padfocus { outline: 3px solid #ffb000; outline-offset: 2px; }
.dt-make { min-height: 100%; display: flex; flex-direction: column; }
.dt-steps { display: flex; gap: 6px; margin-bottom: 14px; }
.dt-steps i { flex: 1; height: 5px; border-radius: 3px; background: #ead9df; }
.dt-steps i.on { background: #ff5a7e; }
.dt-make .dt-preview { flex-direction: column; text-align: center; gap: 8px; margin: 0 0 12px; }
.dt-make .dt-big { width: 96px; height: 96px; border-radius: 22px; }
.dt-make .dt-field { margin-bottom: 16px; }
.dt-make .dt-chips button { padding: 8px 12px; }
.dt-make .dt-chips { gap: 8px; }
.dt-make .dt-chips button.sw { width: 40px; height: 40px; padding: 0; }
.dt-nav { display: flex; gap: 10px; margin-top: auto; }
.dt-nav .dt-cta { flex: 1; margin: 0; padding-left: 8px; padding-right: 8px; white-space: nowrap; }
.dt-back { font: inherit; font-weight: 700; font-size: 16px; padding: 11px 18px; border-radius: 999px; border: 2px solid #ead9df; background: #fff; color: #1d1b22; cursor: pointer; }
.dt-back:focus-visible, .dt-back.padfocus { outline: 3px solid #ffb000; outline-offset: 2px; }
.dt-card { position: relative; border-radius: 18px; overflow: hidden; box-shadow: 0 8px 24px rgba(0,0,0,.18); background: #fff; animation: dtpop .35s; }
.dt-card .dt-photo { height: 300px; }
.dt-card .dt-photo svg, .dt-av svg, .dt-big svg, .dt-msg .dt-mav svg { width: 100%; height: 100%; display: block; }
.dt-card .dt-info { padding: 10px 14px 14px; }
.dt-card .dt-info b { font-size: 22px; }
.dt-card .dt-info p { margin: 4px 0 0; font-size: 14px; color: #555; }
.dt-card .dt-online { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: #2fc46a; margin-left: 6px; }
.dt-swipe { display: flex; justify-content: center; gap: 26px; margin-top: 14px; }
.dt-swipe button { width: 62px; height: 62px; border-radius: 50%; border: 0; font-size: 26px; cursor: pointer; background: #fff; box-shadow: 0 4px 14px rgba(0,0,0,.18); }
.dt-swipe button.like { color: #ff5a7e; }
.dt-swipe button.pass { color: #888; }
.dt-swipe button:focus-visible, .dt-swipe button.padfocus { outline: 3px solid #ffb000; }
.dt-match { text-align: center; padding-top: 30px; animation: dtpop .4s; }
.dt-match h4 { font-family: var(--marker); font-weight: 400; font-size: 34px; color: #ff5a7e; }
.dt-match .dt-pair { display: flex; justify-content: center; gap: 0; margin: 18px 0; }
.dt-match .dt-pair div { width: 96px; height: 96px; border-radius: 50%; overflow: hidden; border: 4px solid #fff; box-shadow: 0 6px 16px rgba(0,0,0,.2); }
.dt-match .dt-pair div + div { margin-left: -16px; }
.dt-msg { display: flex; gap: 7px; align-items: flex-end; margin-bottom: 7px; animation: dtpop .25s; }
.dt-msg .dt-mav { width: 26px; height: 26px; border-radius: 50%; overflow: hidden; flex: none; }
.dt-msg .dt-b { max-width: 78%; padding: 8px 12px; border-radius: 18px 18px 18px 4px; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.1); font-size: 15px; line-height: 1.35; }
.dt-msg.me { justify-content: flex-end; }
.dt-msg.me .dt-b { background: linear-gradient(90deg, #ff5a7e, #ff7a6a); color: #fff; border-radius: 18px 18px 4px 18px; }
.dt-typing .dt-b { display: flex; gap: 4px; padding: 12px; }
.dt-typing i { width: 7px; height: 7px; border-radius: 50%; background: #bbb; animation: dtdot 1s infinite; }
.dt-typing i:nth-child(2) { animation-delay: .15s; } .dt-typing i:nth-child(3) { animation-delay: .3s; }
.dt-ticket { width: 230px; border-radius: 12px; overflow: hidden; background: #fff; box-shadow: 0 2px 8px rgba(0,0,0,.15); font-size: 12px; }
.dt-ticket .tk-top { background: #1d3b8f; color: #fff; padding: 6px 10px; font-weight: 700; letter-spacing: .08em; font-size: 11px; }
.dt-ticket .tk-route { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px 2px; font-size: 24px; font-weight: 800; }
.dt-ticket .tk-route span { font-size: 16px; color: #999; }
.dt-ticket .tk-meta { display: flex; justify-content: space-between; padding: 2px 12px 8px; color: #666; }
.dt-ticket .tk-name { border-top: 1px dashed #ccc; padding: 6px 12px 8px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
.dt-replies { padding: 10px; background: #fff; border-top: 1px solid #eee; display: flex; flex-direction: column; gap: 6px; min-height: 58px; }
.dt-replies button { font: inherit; font-size: 14px; text-align: left; padding: 9px 12px; border-radius: 14px; border: 2px solid #ffd0db; background: #fff5f7; color: #c2264a; cursor: pointer; animation: dtpop .25s; }
.dt-replies button:hover, .dt-replies button:focus-visible, .dt-replies button.padfocus { background: #ff5a7e; border-color: #ff5a7e; color: #fff; outline: none; }
.dt-replies .dt-hint { font-size: 12px; color: #aaa; text-align: center; padding-top: 10px; }
.dt-end { text-align: center; padding: 20px 8px; color: #8a7d82; font-size: 13px; }
.dt-end b { display: block; color: #1d1b22; font-size: 16px; margin-bottom: 4px; }
.dt-later { display: none; }
.dt-later.show { display: block; animation: fadein .6s; }
.dt-later h3 { font-family: var(--marker); font-weight: 400; font-size: 32px; margin: 10px 0 8px; color: #fff; }
.dt-skip { position: absolute; top: 14px; right: 18px; }
@keyframes dtpop { from { transform: scale(.94) translateY(6px); opacity: 0; } }
@keyframes dtdot { 50% { transform: translateY(-4px); background: #999; } }
@media (max-height: 560px) {
  #s-dating .inner { padding-top: 10px; }
  #s-dating h2 { display: none; }
  .dt-phone { height: 94vh; border-width: 7px; border-radius: 24px; }
  .dt-bar { padding-top: 18px; padding-bottom: 6px; }
  .dt-card .dt-photo { height: 150px; }
}
@media (max-width: 700px) and (min-height: 561px) {
  #s-dating .inner { padding-top: 14px; }
  #s-dating h2 { font-size: 30px; line-height: 1.1; margin: 2px 0 4px; padding-right: 70px; }
  .dt-wrap { margin-top: 0; }
  .dt-phone { height: min(660px, calc(100vh - 100px)); height: min(660px, calc(100dvh - 100px)); }
}
@media (max-height: 740px) {
  .dt-body:has(.dt-make) { padding: 8px 12px; }
  .dt-steps { margin-bottom: 8px; }
  .dt-make h4, .dt-make .dt-note { display: none; }
  .dt-make .dt-preview { flex-direction: row; text-align: left; margin: 0 0 6px; }
  .dt-make .dt-big { width: 44px; height: 44px; border-radius: 12px; }
  .dt-make .dt-preview b { font-size: 16px; }
  .dt-make .dt-field { margin-bottom: 7px; }
  .dt-make .dt-field > label { margin-bottom: 3px; }
  .dt-make .dt-field input[type=text] { padding: 5px 10px; }
  .dt-make .dt-chips { gap: 5px; }
  .dt-make .dt-chips button { padding: 4px 9px; }
  .dt-make .dt-chips button.sw { width: 32px; height: 32px; }
  .dt-nav .dt-cta, .dt-back { padding-top: 7px; padding-bottom: 7px; font-size: 15px; }
  .dt-side p { font-size: 15px; }
}
@media (min-height: 640px) and (max-height: 740px) {
  .dt-make .dt-preview { margin-bottom: 14px; }
  .dt-make .dt-big { width: 92px; height: 92px; border-radius: 20px; }
  .dt-make .dt-preview b { font-size: 19px; }
  .dt-make .dt-field { margin-bottom: 14px; }
  .dt-make .dt-chips { gap: 7px; }
  .dt-make .dt-chips button { padding: 7px 11px; }
  .dt-make .dt-chips button.sw { width: 38px; height: 38px; }
}
@media (max-height: 560px) {
  #s-dating .inner:has(.dt-make) { padding-top: 0; }
  #s-dating .inner:has(.dt-make) .sub { display: none; }
}
@media (max-height: 360px) {
  .dt-make .dt-big { width: 34px; height: 34px; border-radius: 9px; }
  .dt-make .dt-field { margin-bottom: 4px; }
  .dt-steps { margin-bottom: 5px; }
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
  sec.id = 's-dating';
  document.body.appendChild(sec);
}

/** Fill the dating-app screen. The caller shows it (show('dating')); onDone(profile) at the end. */
export function setupDating(onDone) {
  mount();
  const sec = document.getElementById('s-dating');
  const prof = loadProfile();
  sec.innerHTML = `<div class="inner">
    ${seen() ? '<button class="b small dt-skip" id="dtSkip">Skip</button>' : ''}
    <div class="sub" id="dtSub">Prologue · home</div>
    <h2 id="dtTitle">Looking for love</h2>
    <div class="dt-wrap">
      <div class="dt-phone"><div class="dt-notch"></div><div class="dt-bar" id="dtBar"></div><div class="dt-body" id="dtBody"></div><div class="dt-replies" id="dtReplies" style="display:none"></div></div>
      <div class="dt-side" id="dtSide"></div>
    </div>
  </div>`;
  const $ = (id) => document.getElementById(id);
  const bar = $('dtBar'), body = $('dtBody'), replies = $('dtReplies'), side = $('dtSide');
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const fill = (s) => s.replace(/\{name\}/g, prof.name.split(' ')[0]).replace(/\{country\}/g, homeOf(prof).country).replace(/\{city\}/g, homeOf(prof).city).replace(/\{code\}/g, homeOf(prof).code);
  const focusFirst = (root) => setTimeout(() => root.querySelector('button')?.focus({ preventScroll: true }), 30);
  const finish = () => { timers.forEach(clearTimeout); saveProfile(prof); onDone?.(prof); };
  $('dtSkip')?.addEventListener('click', finish);

  // ---------------- 1. create your profile
  function profileStep() {
    bar.innerHTML = '<span class="dt-logo">♥ Sweetline</span>';
    side.innerHTML = `<p>Work has been scarce for months. Your cousin says everyone is on <b>Sweetline</b> now. Foreign girls, serious ones.</p><p>Make your profile.</p>`;
    const chips = (key, opts, cls = '') => `<div class="dt-chips" data-key="${key}">${opts.map((o, i) => `<button type="button" class="${cls} ${prof[key] === (key === 'home' ? o.id : i) ? 'on' : ''}" data-v="${key === 'home' ? o.id : i}" ${cls ? `style="background:${o}" aria-label="colour ${i + 1}"` : ''}>${cls ? '' : esc(key === 'home' ? o.country : o)}</button>`).join('')}</div>`;
    // Three short pages, two choices each. The picture stays on every page and changes as you go.
    const pages = [
      { title: 'Who are you?', note: 'Real people. Real love. 💕', next: 'Next', fields: () => `
        <div class="dt-field"><label for="dtName">Name</label><input type="text" id="dtName" maxlength="16" value="${esc(prof.name)}" autocomplete="off" spellcheck="false" enterkeyhint="next"></div>
        <div class="dt-field"><label>From</label>${chips('home', HOMES)}</div>` },
      { title: 'A bit about you', note: 'She will want to know.', next: 'Next', fields: () => `
        <div class="dt-field"><label for="dtAge">Age · <span id="dtAgeV">${prof.age}</span></label><input type="range" id="dtAge" min="19" max="45" step="1" value="${prof.age}"></div>
        <div class="dt-field"><label>Skin</label>${chips('skin', SKINS, 'sw')}</div>` },
      { title: 'Look your best', note: 'First impressions matter.', next: 'Start matching ♥', fields: () => `
        <div class="dt-field"><label>Hair</label>${chips('hair', HAIRS)}</div>
        <div class="dt-field"><label>Shirt</label>${chips('shirt', SHIRTS, 'sw')}</div>` },
    ];
    const refresh = () => {
      $('dtBig').innerHTML = playerAvatar(prof);
      $('dtPName').textContent = `${prof.name}, ${prof.age}`;
      $('dtPHome').textContent = `${homeOf(prof).city}, ${homeOf(prof).country}`;
    };
    const go = (n) => {
      prof.name = (prof.name || '').trim() || 'Emeka';
      saveProfile(prof);
      if (n >= pages.length) { audio.play('pickup', null, 0.4); swipeStep(); return; }
      audio.play('click', null, 0.4);
      render(n);
      // Keep keyboard and controller players on the page: start them on its first control.
      setTimeout(() => body.querySelector('.dt-fields input[type=range], .dt-fields button.on')?.focus({ preventScroll: true }), 30);
    };
    const render = (n) => {
      const page = pages[n];
      body.innerHTML = `<div class="dt-make">
        <div class="dt-steps" role="img" aria-label="Step ${n + 1} of ${pages.length}">${pages.map((_, i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</div>
        <h4>${page.title}</h4><p class="dt-note">${page.note}</p>
        <div class="dt-preview"><div class="dt-big" id="dtBig"></div><div><b id="dtPName"></b><br><small id="dtPHome"></small></div></div>
        <div class="dt-fields">${page.fields()}</div>
        <div class="dt-nav">${n ? '<button class="dt-back" id="dtBack" type="button">Back</button>' : ''}<button class="dt-cta" id="dtNext" type="button">${page.next}</button></div></div>`;
      body.scrollTop = 0;
      refresh();
      $('dtName')?.addEventListener('input', (e) => { prof.name = e.target.value.replace(/[^\p{L} '-]/gu, '').slice(0, 16) || ''; refresh(); });
      $('dtName')?.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(n + 1); } });
      $('dtAge')?.addEventListener('input', (e) => { prof.age = Number(e.target.value); $('dtAgeV').textContent = prof.age; refresh(); });
      body.querySelectorAll('.dt-chips').forEach((g) => g.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const key = g.dataset.key;
        prof[key] = key === 'home' ? b.dataset.v : Number(b.dataset.v);
        g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        audio.play('click', null, 0.3);
        refresh();
      }));
      $('dtNext').addEventListener('click', () => go(n + 1));
      $('dtBack')?.addEventListener('click', () => go(n - 1));
    };
    render(0);
  }

  // ---------------- 2. one profile shows up. Whatever you press, it's a match.
  function swipeStep() {
    bar.innerHTML = '<span class="dt-logo">♥ Sweetline</span>';
    side.innerHTML = `<p>Three days of nothing. Then, at 2 a.m., one new profile.</p>`;
    body.innerHTML = `<div class="dt-card"><div class="dt-photo">${HER_AVATAR}</div><div class="dt-info"><b>Anastasia, 24</b><span class="dt-online"></span><p>📍 Moscow, Russia · 6,312 km away</p><p>Nurse. Kind heart. Looking for a serious man to start a family 🌷 I don't care about distance, only about soul.</p></div></div>
      <div class="dt-swipe"><button class="pass" type="button" id="dtPass" aria-label="Pass">✕</button><button class="like" type="button" id="dtLike" aria-label="Like">♥</button></div>`;
    $('dtPass').addEventListener('click', () => {
      side.innerHTML += `<p>You pass. The app shows her again a minute later. <i>She liked you first.</i></p>`;
      matchStep();
    });
    $('dtLike').addEventListener('click', matchStep);
    setTimeout(() => $('dtLike')?.focus({ preventScroll: true }), 30);
  }

  function matchStep() {
    audio.play('rally', null, 0.5);
    body.innerHTML = `<div class="dt-match"><h4>It's a match!</h4><p>You and Anastasia liked each other.</p>
      <div class="dt-pair"><div>${playerAvatar(prof)}</div><div>${HER_AVATAR}</div></div>
      <button class="dt-cta" type="button" id="dtChat">Send a message</button></div>`;
    $('dtChat').addEventListener('click', chatStep);
    focusFirst(body);
  }

  // ---------------- 3. the chat
  function chatStep() {
    bar.innerHTML = `<div class="dt-av">${HER_AVATAR}</div><div class="dt-who"><b>Anastasia</b><small>● online</small></div>`;
    body.innerHTML = '';
    replies.style.display = '';
    side.innerHTML = `<p>She writes back before you have finished typing hello.</p>`;
    $('dtSub').textContent = 'Prologue · a week of messages';
    runStep(0, false);
  }

  const scrollDown = () => { body.scrollTop = body.scrollHeight; };
  function bubble(text, me) {
    const d = document.createElement('div');
    d.className = 'dt-msg' + (me ? ' me' : '');
    if (text === '[ticket]') {
      const h = homeOf(prof);
      d.innerHTML = `<div class="dt-mav">${HER_AVATAR}</div><div class="dt-ticket"><div class="tk-top">E-TICKET · ONE WAY</div><div class="tk-route">${h.code}<span>✈</span>SVO</div><div class="tk-meta"><span>${esc(h.city)}</span><span>Moscow</span></div><div class="tk-name">${esc(prof.name)} · seat 34C</div></div>`;
    } else {
      d.innerHTML = `${me ? '' : `<div class="dt-mav">${HER_AVATAR}</div>`}<div class="dt-b">${esc(fill(text))}</div>`;
    }
    body.appendChild(d);
    scrollDown();
  }
  // Her messages, one at a time with a typing indicator. cb() when she's done.
  function herSays(lines, cb) {
    let i = 0;
    const next = () => {
      if (i >= lines.length) { cb?.(); return; }
      const t = document.createElement('div');
      t.className = 'dt-msg dt-typing';
      t.innerHTML = `<div class="dt-mav">${HER_AVATAR}</div><div class="dt-b"><i></i><i></i><i></i></div>`;
      body.appendChild(t);
      scrollDown();
      const line = lines[i++];
      later(() => { t.remove(); bubble(line, false); audio.play('click', null, 0.25); later(next, 300); }, 550 + Math.min(1100, fill(line).length * 18));
    };
    next();
  }

  function runStep(n, again) {
    const step = SCRIPT[n];
    replies.innerHTML = '<div class="dt-hint">Anastasia is typing…</div>';
    herSays(again ? [] : step.her, () => {
      const opts = again && step.repeatUntil != null ? [step.you[step.repeatUntil]] : step.you;
      replies.innerHTML = opts.map(([t], i) => `<button type="button" data-i="${i}">${esc(fill(t))}</button>`).join('');
      replies.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        const [mine, ...answer] = opts[Number(b.dataset.i)];
        audio.play('click', null, 0.4);
        replies.innerHTML = '';
        bubble(mine, true);
        const picked = step.you.indexOf(opts[Number(b.dataset.i)]);
        const loops = step.repeatUntil != null && picked !== step.repeatUntil;
        later(() => herSays(answer.filter(Boolean), () => {
          if (loops) runStep(n, true);
          else if (n + 1 < SCRIPT.length) runStep(n + 1, false);
          else herSays(AFTER, ending);
        }), 500);
      }));
      focusFirst(replies);
    });
  }

  // ---------------- 4. three weeks later
  function ending() {
    replies.innerHTML = '';
    replies.style.display = 'none';
    markSeen();
    later(() => {
      bar.innerHTML = '<span class="dt-logo">♥ Sweetline</span>';
      body.innerHTML = `<div class="dt-end"><b>This account no longer exists.</b>Messages to Anastasia can't be delivered.</div>`;
      $('dtSub').textContent = 'Prologue · three weeks later';
      $('dtTitle').textContent = 'Sheremetyevo Airport, Moscow';
      side.innerHTML = `<div class="dt-later show"><p>You land at night with a new shirt and a ring you couldn't afford.</p>
        <p>There are no flowers at arrivals. Her profile is gone. Your calls don't connect.</p>
        <p>Two men in uniform are holding a card with your name on it. "Your fiancée sent us," one says, and takes your passport "for registration".</p>
        <div class="btns"><button class="b primary" id="dtGo">Go with them</button></div></div>`;
      $('dtGo').addEventListener('click', finish);
      focusFirst(side);
    }, 1400);
  }

  profileStep();
}
