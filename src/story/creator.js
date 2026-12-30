// Character creation fields shared by both opening paths: name, home, age, skin, hair, shirt.
// The dating app dresses them up as a Sweetline profile; the factory path as a job application.
// A live 3D preview (the same model you play in every stage) updates as you change them.
import { audio } from '../core/audio.js';
import { HOMES, SKINS, HAIRS, SHIRTS, homeOf, esc, heroLook } from './profile.js';
import { squadBody } from '../game/player.js';
import { mountPreview, setLooks } from './preview3d.js';

const CSS = `
.cr-field { margin-bottom: 12px; }
.cr-field > label { display: block; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--cr-label, #8a7d82); margin-bottom: 5px; }
.cr-field input[type=text] { width: 100%; box-sizing: border-box; font: inherit; font-size: 16px; padding: 9px 11px; border: 2px solid var(--cr-line, #ead9df); border-radius: var(--cr-radius, 10px); background: #fff; color: #1d1b22; user-select: text; }
.cr-field input[type=text]:focus { outline: none; border-color: var(--cr-accent, #ff5a7e); }
.cr-field input[type=range] { width: 100%; accent-color: var(--cr-accent, #ff5a7e); }
.cr-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.cr-chips button { font: inherit; font-size: 13px; font-weight: 600; padding: 6px 10px; border-radius: var(--cr-chip-radius, 999px); border: 2px solid var(--cr-line, #ead9df); background: #fff; color: #1d1b22; cursor: pointer; }
.cr-chips button.on { background: var(--cr-accent, #ff5a7e); border-color: var(--cr-accent, #ff5a7e); color: #fff; }
.cr-chips button.sw { width: 30px; height: 30px; padding: 0; border-radius: 50%; }
.cr-chips button.sw.on { box-shadow: 0 0 0 3px #fff, 0 0 0 5px var(--cr-accent, #ff5a7e); }
.cr-chips button:focus-visible, .cr-chips button.padfocus { outline: 3px solid #ffb000; }
.cr-stage { position: relative; width: 100%; height: min(380px, 48vh); border-radius: 18px; overflow: hidden; background: radial-gradient(ellipse at 50% 85%, rgba(255,255,255,.16), transparent 60%), linear-gradient(180deg, rgba(255,255,255,.06), rgba(255,255,255,.02)); }
.cr-stage canvas { display: block; cursor: grab; }
.cr-stage .cr-tag { position: absolute; left: 0; right: 0; bottom: 10px; text-align: center; font-family: var(--marker); font-size: 26px; color: #fff; text-shadow: 2px 2px 0 rgba(0,0,0,.5); pointer-events: none; }
.cr-stage .cr-hint { position: absolute; top: 10px; right: 12px; font-size: 12px; opacity: .55; pointer-events: none; }
@media (max-height: 560px) { .cr-stage { height: 60vh; } }
`;
let styled = false;
function style() {
  if (styled) return;
  styled = true;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.appendChild(s);
}

/** HTML for the 3D stage that shows your character. Put it anywhere, then call bindCreator. */
export const stageHTML = (prof) => `<div class="cr-stage" id="crStage"><span class="cr-hint">drag to turn</span><div class="cr-tag" id="crTag">${esc(prof.name || '')}</div></div>`;

/** HTML for the fields. extra: more field HTML to insert after age (e.g. work experience). */
export function fieldsHTML(prof, { nameLabel = 'Name', homeLabel = 'From', extra = '' } = {}) {
  style();
  const chips = (key, opts, sw = false) => `<div class="cr-chips" data-key="${key}">${opts.map((o, i) => {
    const v = key === 'home' ? o.id : i;
    return `<button type="button" class="${sw ? 'sw' : ''} ${prof[key] === v ? 'on' : ''}" data-v="${v}" ${sw ? `style="background:${o}" aria-label="colour ${i + 1}"` : ''}>${sw ? '' : esc(key === 'home' ? o.country : o)}</button>`;
  }).join('')}</div>`;
  return `<div class="cr-field"><label for="crName">${nameLabel}</label><input type="text" id="crName" maxlength="16" value="${esc(prof.name)}" autocomplete="off" spellcheck="false"></div>
    <div class="cr-field"><label>${homeLabel}</label>${chips('home', HOMES)}</div>
    <div class="cr-field"><label for="crAge">Age · <span id="crAgeV">${prof.age}</span></label><input type="range" id="crAge" min="19" max="45" step="1" value="${prof.age}"></div>
    ${extra}
    <div class="cr-field"><label>Skin</label>${chips('skin', SKINS, true)}</div>
    <div class="cr-field"><label>Hair</label>${chips('hair', HAIRS)}</div>
    <div class="cr-field"><label>Shirt</label>${chips('shirt', SHIRTS, true)}</div>`;
}

/** Start the 3D stage on its own, for screens with their own fields. Call the result after each edit. */
export function bindStage(prof) {
  style();
  const look = () => squadBody(heroLook(prof));
  const el = document.getElementById('crStage');
  if (el) mountPreview(el, [look()], { wave: true });
  return (rebuild) => {
    const tag = document.getElementById('crTag');
    if (tag) tag.textContent = prof.name;
    if (rebuild && el) setLooks([look()], { wave: true });
  };
}

/** Wire up the fields inside `root` (and the 3D stage, if present). onChange(prof) after each edit. */
export function bindCreator(root, prof, onChange) {
  const $ = (id) => root.querySelector('#' + id) || document.getElementById(id);
  const stage = $('crStage');
  const look = () => squadBody(heroLook(prof));
  if (stage) mountPreview(stage, [look()], { wave: true });
  const changed = (rebuild) => {
    const tag = $('crTag');
    if (tag) tag.textContent = prof.name;
    if (rebuild && stage) setLooks([look()], { wave: true });
    onChange?.(prof);
  };
  const name = $('crName');
  name.addEventListener('input', (e) => { prof.name = e.target.value.replace(/[^\p{L} '-]/gu, '').slice(0, 16) || ''; changed(false); });
  name.addEventListener('keydown', (e) => e.stopPropagation());
  $('crAge').addEventListener('input', (e) => { prof.age = Number(e.target.value); $('crAgeV').textContent = prof.age; changed(false); });
  root.querySelectorAll('.cr-chips').forEach((g) => g.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const key = g.dataset.key;
    prof[key] = key === 'home' ? b.dataset.v : Number(b.dataset.v);
    g.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    audio.play('click', null, 0.3);
    changed(key !== 'home');
  }));
}

export { homeOf };
