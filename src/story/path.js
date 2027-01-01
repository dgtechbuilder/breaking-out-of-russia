// The first choice of the campaign: how does it start? Two opening simulators, one ending.
//  - Looking for love: the Sweetline dating app (dating.js)
//  - A job abroad: the factory-job application and agent (factory.js)
// Both build your character (name and look), which then carries through every stage.
import { audio } from '../core/audio.js';
import { loadProfile } from './profile.js';
import { squadLooks, squadBody } from '../game/player.js';
import { mountPreview, unmountPreview } from './preview3d.js';

const CSS = `
#s-path .inner { max-width: 1120px; padding-top: 30px; }
.pt-lineup { height: min(300px, 34vh); margin: 4px auto 0; max-width: 760px; position: relative; }
.pt-lineup canvas { display: block; cursor: grab; }
.pt-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px; margin-top: 8px; }
.pt-card { position: relative; text-align: left; font: inherit; color: #fff; cursor: pointer; border: 0; border-radius: 22px; padding: 22px 24px 24px; overflow: hidden; transition: transform .18s, box-shadow .18s; box-shadow: 0 16px 40px rgba(0,0,0,.45); }
.pt-card:hover, .pt-card:focus-visible, .pt-card.padfocus { transform: translateY(-4px) rotate(-.4deg); outline: 3px solid #ffb000; outline-offset: 3px; }
.pt-card.love { background: linear-gradient(135deg, #ff5a7e, #ff8a5b 70%, #ffb36b); }
.pt-card.work { background: linear-gradient(135deg, #1f6f5c, #2a8f6e 60%, #e0a21c); }
.pt-card .pt-kind { font-weight: 800; letter-spacing: .2em; font-size: 13px; opacity: .85; }
.pt-card h3 { font-family: var(--marker); font-weight: 400; font-size: 36px; margin: 6px 0 8px; line-height: 1; }
.pt-card p { margin: 0 0 8px; font-size: 16px; line-height: 1.4; max-width: 34ch; }
.pt-card .pt-go { display: inline-block; margin-top: 8px; font-family: var(--cond); font-weight: 800; letter-spacing: .12em; text-transform: uppercase; background: rgba(0,0,0,.25); padding: 8px 14px; border-radius: 999px; }
.pt-card .pt-art { position: absolute; right: -6px; bottom: -8px; font-size: 120px; line-height: 1; opacity: .22; transform: rotate(-10deg); pointer-events: none; }
.pt-note { margin-top: 18px; opacity: .7; font-size: 15px; }
@media (max-height: 560px) { .pt-lineup { height: 40vh; } #s-path h2 { font-size: 30px; margin-bottom: 4px; } .pt-card h3 { font-size: 28px; } .pt-card p { font-size: 14px; } }
@media (max-height: 500px) and (orientation: landscape) { #s-path .inner { padding-top: 12px; } .pt-lineup { height: 26vh; } .pt-cards { grid-template-columns: 1fr 1fr; gap: 12px; } .pt-card { padding: 12px 16px; border-radius: 16px; } .pt-card h3 { font-size: 22px; margin: 2px 0 4px; } .pt-card p { line-height: 1.25; margin: 0; } .pt-card .pt-go { padding: 6px 12px; } .pt-card .pt-art { font-size: 70px; } }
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
  sec.id = 's-path';
  document.body.appendChild(sec);
}

/** Fill the path-choice screen; the caller shows it. onPick('dating' | 'factory'). */
export function setupPath(onPick) {
  mount();
  const sec = document.getElementById('s-path');
  const p = loadProfile();
  let returning = false;
  try { returning = !!localStorage.getItem('bfr_profile'); } catch { /* ignore */ }
  sec.innerHTML = `<div class="inner">
    <div class="sub">Prologue · how it starts</div>
    <h2>Every road leads to Russia</h2>
    <div class="pt-lineup" id="ptLineup"></div>
    <div class="pt-cards">
      <button class="pt-card love" type="button" data-path="dating">
        <div class="pt-kind">DATING SIMULATOR</div>
        <h3>Looking for love</h3>
        <p>Make a profile on the Sweetline app. Choose between Anastasia, Daria, Alina, Yulia and Polina. Pick your replies as she falls for you, fast.</p>
        <span class="pt-go">Open the app ♥</span><span class="pt-art">♥</span>
      </button>
      <button class="pt-card work" type="button" data-path="factory">
        <div class="pt-kind">FACTORY JOB SIMULATOR</div>
        <h3>A job abroad</h3>
        <p>Apply for a factory job in Kazakhstan. Then the agent messages you, and the fees begin.</p>
        <span class="pt-go">Apply now ✈</span><span class="pt-art">⚙</span>
      </button>
    </div>
    <p class="pt-note">Both paths let you create your character. Your name and look carry through every stage.${returning ? ` Last time you played as <b>${p.name.replace(/[<>&"]/g, '')}</b>.` : ''}</p>
    <div class="btns"><button class="b small" data-go="title">Back</button></div>
  </div>`;
  mountPreview(document.getElementById('ptLineup'), squadLooks().map(squadBody), { wave: true });
  sec.querySelectorAll('[data-path]').forEach((b) => b.addEventListener('click', () => {
    audio.init();
    audio.play('pickup', null, 0.4);
    unmountPreview();
    onPick(b.dataset.path);
  }));
  sec.querySelector('[data-go=title]').addEventListener('click', unmountPreview);
}
