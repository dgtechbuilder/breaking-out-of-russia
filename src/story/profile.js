// The player's character: name, home and look. Created in whichever opening path they pick
// (the Sweetline dating app or the factory-job application) and carried through every stage:
// it names the hero in briefings, on the HUD and in the squad list, and dresses their 3D model.
const PROFILE_KEY = 'bfr_profile';

export const HOMES = [
  { id: 'ng', country: 'Nigeria', city: 'Lagos', code: 'LOS', money: '₦' },
  { id: 'gh', country: 'Ghana', city: 'Accra', code: 'ACC', money: 'GH₵' },
  { id: 'ke', country: 'Kenya', city: 'Nairobi', code: 'NBO', money: 'KSh' },
  { id: 'zw', country: 'Zimbabwe', city: 'Harare', code: 'HRE', money: 'US$' },
  { id: 'sn', country: 'Senegal', city: 'Dakar', code: 'DSS', money: 'CFA' },
  { id: 'cm', country: 'Cameroon', city: 'Douala', code: 'DLA', money: 'CFA' },
  { id: 'ug', country: 'Uganda', city: 'Kampala', code: 'EBB', money: 'USh' },
];
export const SKINS = ['#5a3420', '#7a4a2c', '#9a6440', '#c08a5e'];
export const HAIRS = ['Short', 'Fade', 'Locs', 'Afro', 'Bald'];
export const SHIRTS = ['#c4231a', '#2a6fdb', '#2f9e55', '#e0a21c', '#222428'];
const HAIR_STYLE = { Short: 'short', Fade: 'fade', Locs: 'locs', Afro: 'afro', Bald: 'bald' };

export const DEFAULT_PROFILE = { name: 'Emeka', home: 'ng', age: 26, skin: 1, hair: 1, shirt: 0, path: 'factory', bio: 'Hard worker. Looking for something real.' };

export function loadProfile() {
  try { return { ...DEFAULT_PROFILE, ...JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}') }; } catch { return { ...DEFAULT_PROFILE }; }
}
export function saveProfile(p) { try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* ignore */ } }
export const homeOf = (p) => HOMES.find((h) => h.id === p.home) || HOMES[0];
export const heroName = (p = loadProfile()) => String(p.name || 'Emeka').trim().split(/\s+/)[0] || 'Emeka';
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const hex = (css) => parseInt(css.slice(1), 16);

const HERO_FACES = ['slim', 'soft', 'angular', 'square', 'round', 'long'];

/** 3D look (makeHumanoid options) for the player's own character. */
export function heroLook(p = loadProfile()) {
  return {
    name: heroName(p), from: homeOf(p).country,
    skin: hex(SKINS[p.skin] || SKINS[1]), top: hex(SHIRTS[p.shirt] || SHIRTS[0]), pants: 0x34363c,
    hat: HAIR_STYLE[HAIRS[p.hair]] || 'fade', band: 0xff5a36, shoes: 0xd9d6cc, face: 'calm',
    // Different choices give a different face, not just a recoloured one.
    faceShape: HERO_FACES[((p.skin || 0) * 2 + (p.hair || 0) + 3) % HERO_FACES.length],
  };
}

/** Fill {hero}, {country}, {city} in story text. */
export function fillHero(text, p = loadProfile()) {
  const h = homeOf(p);
  return String(text).replace(/\{hero\}/g, esc(heroName(p))).replace(/\{country\}/g, h.country).replace(/\{city\}/g, h.city);
}
