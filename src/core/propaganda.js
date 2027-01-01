// Propaganda posters and murals for the inside of buildings. All of them are painted once, in code, on
// one sheet that every stage shares, so the lot costs one small texture and one draw call per area.
// The art is original. Lettering is squeezed to fit its box, so any phone's fallback font will do.
import * as THREE from 'three';
import { settings } from './input.js';

const RED = '#b3241b', DEEP = '#6f1512', INK = '#1b1a1c', CREAM = '#e6d6b0', GOLD = '#d59a2c', STEEL = '#5d6a6c', OLIVE = '#4f5736', SKIN = '#d9a77c', SHADE = '#8a4a32';

// ------------------------------------------------------------------ drawing helpers
let c = null; // the 2D context while painting
const poly = (fill, ...p) => { c.fillStyle = fill; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill(); };
const disc = (fill, x, y, r, a = 0, b = 7) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, a, b); c.fill(); };
const rect = (fill, x, y, w, h) => { c.fillStyle = fill; c.fillRect(x, y, w, h); };
const at = (x, y, s, f, turn = 0, flip = 1) => { c.save(); c.translate(x, y); c.rotate(turn); c.scale(s * flip, s); f(); c.restore(); };
function rays(fill, x, y, n, r = 700, from = 0) {
  for (let i = 0; i < n; i++) { const a = from + (i / n) * Math.PI * 2, b = a + Math.PI / n; poly(fill, x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, x + Math.cos(b) * r, y + Math.sin(b) * r); }
}
function star(fill, x, y, r) {
  const p = [];
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * 0.4 : r; p.push(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  poly(fill, ...p);
}
/** Heavy capitals stretched to fill the box exactly. */
function words(s, x, y, w, h, fill = CREAM) {
  c.save();
  c.font = '900 100px "Arial Black", Impact, "Roboto Black", Roboto, Arial, sans-serif';
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  const m = c.measureText(s), up = m.actualBoundingBoxAscent || 72, down = Math.min(m.actualBoundingBoxDescent || 0, 4);
  const l = -(m.actualBoundingBoxLeft || 0), wide = (m.actualBoundingBoxRight || m.width) - l;
  c.translate(x, y); c.scale(w / wide, h / (up + down));
  c.fillStyle = fill; c.fillText(s, -l, up);
  c.restore();
}

/** Helmeted head and shoulders, facing us, lit hard from the left. About 120 wide, chin at y 60. */
function soldier(coat = OLIVE) {
  poly(coat, -84, 150, -76, 92, -30, 66, 30, 66, 76, 92, 84, 150);
  poly('#343a25', 6, 66, 30, 66, 76, 92, 84, 150, 6, 150);
  poly(SHADE, -22, 40, 22, 40, 26, 74, 0, 92, -26, 74);
  poly('#343a25', -30, 66, 0, 96, -14, 116, -42, 78); poly(INK, 30, 66, 0, 96, 14, 116, 42, 78);
  poly(SKIN, -38, -16, 38, -16, 36, 28, 20, 56, 8, 62, -8, 62, -20, 56, -36, 28);
  poly(SHADE, 4, -16, 38, -16, 36, 28, 20, 56, 8, 62, 2, 62, 4, 44, 13, 26, 4, 20);
  poly(INK, -32, -6, -7, 0, -8, 7, -31, 2); poly(INK, 32, -6, 7, 0, 8, 7, 31, 2); // brows
  poly('#f1e2c4', -26, 6, -12, 8, -14, 12, -25, 11); poly('#c99a78', 26, 6, 12, 8, 14, 12, 25, 11);
  disc(INK, -18, 9, 3); disc(INK, 18, 9, 3);
  poly(INK, -14, 40, 14, 40, 10, 45, -10, 45); poly(SHADE, -8, 50, 8, 50, 0, 53);
  c.fillStyle = STEEL; c.beginPath(); c.moveTo(-50, -10); c.bezierCurveTo(-52, -86, 52, -86, 50, -10); c.closePath(); c.fill();
  c.fillStyle = '#37413f'; c.beginPath(); c.moveTo(8, -10); c.bezierCurveTo(30, -36, 26, -58, 10, -67); c.bezierCurveTo(40, -66, 52, -44, 50, -10); c.closePath(); c.fill();
  poly('#2a3130', -56, -14, 56, -14, 52, -3, -52, -3);
  star(RED, -6, -38, 13);
  c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.moveTo(-38, -4); c.lineTo(-30, 44); c.lineTo(0, 66); c.lineTo(30, 44); c.lineTo(38, -4); c.stroke();
}
/** Helmeted head in profile, facing right. Chin about (30, 52). */
function profile(skin = SKIN, steel = STEEL) {
  poly(OLIVE, -80, 150, -70, 84, -34, 58, 24, 70, 50, 96, 60, 150);
  poly(SHADE, -34, 10, 10, 30, 14, 66, 20, 84, -36, 70);
  poly(skin, -30, -14, 32, -14, 34, 0, 48, 22, 38, 26, 40, 34, 36, 38, 38, 46, 30, 58, 14, 58, -10, 42, -30, 22);
  poly(SHADE, -30, -6, -4, -6, 4, 22, 0, 40, 18, 58, 14, 58, -10, 42, -30, 22);
  poly(INK, 14, -4, 34, -2, 33, 3, 16, 2); poly(INK, 20, 6, 32, 6, 30, 10, 22, 10); poly(INK, 24, 36, 40, 35, 36, 39, 25, 39);
  c.fillStyle = steel; c.beginPath(); c.moveTo(-48, 2); c.bezierCurveTo(-60, -76, 40, -84, 44, -12); c.lineTo(56, -8); c.lineTo(54, -2); c.lineTo(-20, -6); c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.moveTo(-48, 2); c.bezierCurveTo(-56, -40, -34, -60, -20, -62); c.bezierCurveTo(-34, -40, -30, -20, -20, -6); c.closePath(); c.fill();
  c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.moveTo(-16, -6); c.lineTo(8, 56); c.lineTo(20, 60); c.stroke();
}
/** Marching rifleman, seen from the side as a flat shape. Feet at y 0, about 110 tall. */
function marcher(fill) {
  disc(fill, 4, -96, 10); c.fillStyle = fill; c.beginPath(); c.arc(4, -99, 13, Math.PI, 0); c.fill();
  poly(fill, -12, -86, 12, -86, 14, -44, -13, -44);
  poly(fill, -12, -46, 4, -46, -10, -22, -26, 0, -38, 0, -22, -26); poly(fill, 0, -46, 14, -46, 24, -24, 24, 0, 36, 0, 36, -5, 32, -5, 32, -26);
  poly(fill, 4, -80, 12, -76, 24, -60, 38, -66, 40, -60, 24, -50, 8, -64);
  poly(fill, -20, -54, -16, -50, 12, -126, 8, -128); poly(fill, -14, -84, -24, -82, -24, -50, -12, -48);
}
function tank(body, dark) {
  poly(body, -92, -24, -78, -44, 70, -44, 100, -24); poly(body, -44, -44, -34, -70, 30, -70, 46, -44);
  poly(dark, 10, -70, 30, -70, 46, -44, 18, -44); rect(body, 34, -63, 98, 8); rect(dark, 34, -58, 98, 3); rect(body, 126, -65, 10, 12); rect(dark, -14, -78, 24, 8);
  c.fillStyle = INK; c.beginPath(); c.moveTo(-98, -24); c.lineTo(104, -24); c.arc(92, -10, 14, -1, 1.6); c.lineTo(-82, 4); c.arc(-86, -10, 14, 1.6, 4.4); c.fill();
  for (let i = 0; i < 7; i++) { disc(STEEL, -78 + i * 27, -9, 10); disc(INK, -78 + i * 27, -9, 4); }
  star(RED, -8, -56, 10);
}
function drone(fill) {
  rect(fill, -13, -5, 26, 10); poly(fill, -44, -11, -40, -15, 44, 11, 40, 15); poly(fill, 44, -11, 40, -15, -44, 11, -40, 15);
  for (const [x, y] of [[-42, -14], [42, -14], [-42, 14], [42, 14]]) { c.fillStyle = fill; c.beginPath(); c.ellipse(x, y, 19, 5, 0, 0, 7); c.fill(); }
  disc(RED, 0, 0, 3.5);
}

// ------------------------------------------------------------------ the pictures
// Portraits are 256 x 384 and wide ones 512 x 256. English meanings are in the comments.
const P = [256, 384], W = [512, 256];
const ART = {
  motherland: { size: P, draw() { // "The Motherland is calling!"
    rect(RED, 0, 0, 256, 384); rays(DEEP, 128, 150, 14);
    for (let i = 0; i < 6; i++) poly(INK, 30 + i * 40, 300, 34 + i * 40, 170 + (i % 2) * 16, 37 + i * 40, 170 + (i % 2) * 16, 42 + i * 40, 300); // bayonets
    poly(CREAM, 60, 306, 84, 200, 104, 168, 152, 168, 176, 206, 200, 306); poly('#b89a6c', 130, 168, 152, 168, 176, 206, 200, 306, 140, 306);
    poly(CREAM, 150, 170, 176, 196, 206, 96, 190, 90); poly(SKIN, 188, 94, 208, 98, 210, 66, 204, 48, 196, 66, 190, 66); // raised arm
    poly(CREAM, 104, 172, 84, 200, 52, 236, 62, 250, 104, 222); poly(SKIN, 40, 240, 58, 230, 66, 248, 46, 260);
    poly(DEEP, 92, 176, 98, 92, 128, 74, 160, 92, 168, 180, 130, 196); // headscarf
    poly(SKIN, 108, 104, 148, 104, 150, 136, 138, 156, 128, 161, 118, 156, 106, 136); poly(SHADE, 130, 104, 148, 104, 150, 136, 138, 156, 128, 161, 130, 146, 136, 134, 130, 130);
    poly(INK, 111, 115, 125, 118, 124, 122, 112, 119); poly(INK, 145, 115, 131, 118, 132, 122, 144, 119); poly(INK, 120, 144, 136, 144, 128, 151);
    rect(INK, 0, 300, 256, 84); words('РОДИНА', 16, 310, 224, 34); words('ЗОВЁТ!', 16, 348, 224, 28, GOLD);
  } },
  you: { size: P, draw() { // "The front needs YOU!"
    rect(CREAM, 0, 0, 256, 384); rays('#d8bf8c', 128, 170, 16); rect(RED, 0, 0, 256, 60); words('ТЫ', 78, 8, 100, 44);
    at(128, 160, 1.12, () => soldier());
    poly(INK, 22, 330, 34, 258, 84, 226, 126, 262, 104, 330); poly(OLIVE, 28, 330, 40, 262, 84, 233, 118, 264, 98, 330); poly('#343a25', 60, 330, 88, 262, 118, 264, 98, 330); // sleeve coming at you
    poly(INK, 78, 226, 104, 206, 160, 208, 182, 232, 180, 272, 158, 294, 104, 292, 84, 268); // a fist, outlined
    poly(SKIN, 83, 228, 106, 211, 158, 213, 177, 234, 175, 270, 156, 289, 107, 287, 88, 266);
    for (let i = 0; i < 3; i++) { poly(SHADE, 100 + i * 4, 262 + i * 9, 168 - i * 6, 262 + i * 9, 166 - i * 6, 270 + i * 9, 104 + i * 4, 270 + i * 9); }
    poly(INK, 92, 212, 112, 200, 126, 226, 116, 244, 104, 240); poly(SKIN, 97, 214, 110, 206, 120, 227, 113, 238, 107, 234); // thumb
    disc(INK, 148, 236, 24); disc(SHADE, 148, 236, 20); disc(SKIN, 145, 233, 16); c.strokeStyle = SHADE; c.lineWidth = 2; c.beginPath(); c.arc(145, 231, 9, 3.4, 6); c.stroke(); // the finger, end on
    rect(RED, 0, 306, 256, 78); words('НУЖЕН', 14, 314, 228, 32); words('ФРОНТУ!', 14, 350, 228, 27, GOLD);
  } },
  contract: { size: P, draw() { // "Contract service. 210,000 roubles a month. Sign today!" The wage the game promised you.
    rect('#1f3f63', 0, 0, 256, 384); rays('#2b5480', 60, 120, 12); rect(CREAM, 0, 0, 256, 6);
    at(84, 128, 1.0, () => profile());
    for (let k = 0; k < 4; k++) for (let i = 0; i < 3 + k * 2; i++) { c.fillStyle = INK; c.beginPath(); c.ellipse(150 + k * 26, 232 - i * 9, 17, 6, 0, 0, 7); c.fill(); c.fillStyle = GOLD; c.beginPath(); c.ellipse(150 + k * 26, 229 - i * 9, 17, 6, 0, 0, 7); c.fill(); }
    rect(CREAM, 0, 236, 256, 148); words('СЛУЖБА', 14, 246, 110, 20, INK); words('ПО КОНТРАКТУ', 132, 246, 110, 20, INK);
    words('210 000 ₽', 14, 274, 228, 50, RED); words('В МЕСЯЦ', 70, 330, 116, 13, INK);
    rect(RED, 14, 350, 228, 24); words('ПОДПИШИ СЕГОДНЯ!', 24, 356, 208, 12);
  } },
  hush: { size: P, draw() { // "Don't talk! The enemy is listening"
    rect(INK, 0, 0, 256, 384); poly(RED, 0, 0, 256, 0, 256, 120, 0, 300);
    at(122, 150, 1.55, () => {
      poly(STEEL, -76, 100, -62, 72, 62, 72, 76, 100); poly('#37413f', 4, 72, 62, 72, 76, 100, 4, 100);
      poly(SKIN, -40, -36, 40, -36, 40, 26, 22, 58, 0, 66, -22, 58, -40, 26); poly(SHADE, 6, -36, 40, -36, 40, 26, 22, 58, 0, 66, 4, 44, 15, 26, 6, 18);
      poly(INK, -48, -20, -42, -58, 0, -72, 42, -58, 48, -20, 38, -30, -38, -30); poly(RED, -44, -34, 44, -34, 44, -27, -44, -27); star(GOLD, 0, -48, 9);
      poly(INK, -34, -16, -8, -9, -9, -3, -33, -9); poly(INK, 34, -16, 8, -9, 9, -3, 33, -9);
      poly('#f1e2c4', -29, -3, -11, -1, -14, 5, -27, 4); poly('#c99a78', 29, -3, 11, -1, 14, 5, 27, 4); disc(INK, -19, 1, 3.4); disc(INK, 19, 1, 3.4);
      poly(INK, -15, 38, 15, 38, 9, 44, -9, 44);
      poly(INK, -10, 20, 1, 12, 12, 20, 13, 71, 38, 73, 42, 104, -22, 104, -24, 76, -11, 70); poly(SKIN, -6, 22, 1, 17, 8, 22, 9, 74, 34, 76, 38, 104, -18, 104, -20, 78, -7, 72); poly(SHADE, 3, 18, 8, 22, 9, 74, 34, 76, 38, 104, 12, 104, 3, 74); // finger to the lips
      for (let i = 0; i < 3; i++) rect(INK, 12, 82 + i * 7, 22, 1.6);
    });
    rect(CREAM, 0, 300, 256, 84); words('НЕ БОЛТАЙ!', 14, 309, 228, 40, RED); words('ВРАГ ПОДСЛУШИВАЕТ', 14, 357, 228, 17, INK);
  } },
  armour: { size: P, draw() { // "Armour is strong. Onward to victory!"
    rect(GOLD, 0, 0, 256, 384); rays('#e8bb5a', 128, 236, 18); disc(RED, 128, 200, 84);
    for (const [x, y, s] of [[58, 150, 0.42], [196, 158, 0.42]]) at(x, y, s, () => tank(DEEP, INK));
    poly(INK, 0, 254, 60, 238, 150, 246, 256, 228, 256, 320, 0, 320);
    at(104, 262, 1.02, () => tank(OLIVE, '#2f3521'), -0.05);
    poly('#7a5a2a', 0, 268, 256, 256, 256, 320, 0, 320); rect(DEEP, 0, 300, 256, 84);
    words('ТАНКИ —', 14, 14, 228, 38, INK); words('ВПЕРЁД,', 14, 309, 228, 32); words('К ПОБЕДЕ!', 14, 348, 228, 27, GOLD);
  } },
  factory: { size: P, draw() { // "Everything for the front! Worker, meet the quota"
    rect('#c9b98e', 0, 0, 256, 384); rays('#d9caa2', 180, 90, 14); disc(RED, 180, 92, 46);
    for (const [x, h] of [[18, 150], [56, 118], [94, 134]]) { poly(INK, x, 270, x + 4, 270 - h, x + 20, 270 - h, x + 24, 270); for (let i = 0; i < 4; i++) disc('#6d665a', x + 14 + i * 15, 262 - h - i * 13, 9 + i * 4); }
    poly(DEEP, 0, 290, 0, 216, 40, 192, 40, 216, 80, 192, 80, 216, 120, 192, 120, 290); for (let i = 0; i < 5; i++) rect(GOLD, 8 + i * 22, 236, 13, 16);
    at(176, 232, 1, () => { // gear with a rifle round standing in it
      for (let i = 0; i < 12; i++) { c.save(); c.rotate((i * Math.PI) / 6); rect(INK, -9, -76, 18, 26); c.restore(); }
      disc(INK, 0, 0, 62); disc('#c9b98e', 0, 0, 42); disc(RED, 0, 0, 36);
      c.fillStyle = GOLD; c.beginPath(); c.moveTo(-14, 44); c.lineTo(-14, -28); c.bezierCurveTo(-13, -66, -4, -84, 0, -92); c.bezierCurveTo(4, -84, 13, -66, 14, -28); c.lineTo(14, 44); c.fill();
      poly('#8a5c18', 3, -88, 13, -56, 14, 44, 3, 44); rect(INK, -14, -26, 28, 4); rect(INK, -17, 40, 34, 7);
    });
    rect(RED, 0, 300, 256, 84); words('ВСЁ ДЛЯ', 14, 309, 228, 30); words('ФРОНТА!', 14, 344, 228, 31, GOLD);
    words('РАБОЧИЙ,', 12, 14, 110, 16, INK); words('ДАЙ ПЛАН!', 12, 36, 110, 16, RED);
  } },
  fist: { size: P, draw() { // "Not one step back!"
    rect(CREAM, 0, 0, 256, 384); poly(RED, 0, 384, 0, 170, 256, 40, 256, 384); poly(INK, 0, 190, 256, 62, 256, 74, 0, 204);
    at(130, 196, 1.12, () => {
      poly(OLIVE, -34, 150, -28, 52, 40, 52, 48, 150); poly('#343a25', 12, 52, 40, 52, 48, 150, 14, 150); rect(GOLD, -32, 58, 74, 9);
      poly(SKIN, -30, 54, -46, 14, -48, -34, -38, -46, 46, -46, 56, -30, 54, 16, 38, 54); poly(SHADE, 16, 54, 30, 22, 28, -46, 46, -46, 56, -30, 54, 16, 38, 54);
      for (let i = 0; i < 4; i++) { const x = -46 + i * 25; poly(i > 2 ? SHADE : SKIN, x, -14, x, -48, x + 5, -56, x + 19, -56, x + 24, -48, x + 24, -14); poly(INK, x + 23, -50, x + 26, -50, x + 26, -10, x + 23, -10); poly(SHADE, x + 2, -14, x + 24, -14, x + 24, -8, x + 2, -8); }
      poly(SKIN, -50, 2, -40, -6, 18, -4, 24, 8, 16, 18, -26, 20, -46, 26); poly(INK, -26, 20, 16, 18, 24, 8, 22, 16, 16, 22, -26, 24); // thumb
    });
    rect(INK, 0, 306, 256, 78); words('НИ ШАГУ', 14, 314, 228, 30); words('НАЗАД!', 14, 349, 228, 28, RED);
    words('ПРИКАЗ', 14, 14, 116, 24, RED); words('ДЛЯ ВСЕХ', 14, 44, 116, 15, INK);
  } },
  sky: { size: P, draw() { // "Watch the sky! Heard a drone? Take cover"
    rect('#7f9695', 0, 0, 256, 384); rays('#93a9a6', 128, 330, 20); poly('#5d7473', 0, 0, 256, 0, 256, 20, 0, 60);
    at(178, 66, 1.15, () => drone(INK), 0.12); at(70, 104, 0.75, () => drone(INK), -0.15); at(206, 134, 0.5, () => drone(INK));
    c.strokeStyle = RED; c.lineWidth = 5; c.beginPath(); c.arc(178, 66, 56, 0, 7); c.stroke(); rect(RED, 175, 2, 5, 20); rect(RED, 175, 112, 5, 20); rect(RED, 112, 63, 20, 5); rect(RED, 224, 63, 20, 5);
    at(96, 236, 1.05, () => profile(), -0.5);
    rect(CREAM, 0, 300, 256, 84); words('СЛЕДИ', 14, 309, 104, 28, INK); words('ЗА НЕБОМ!', 126, 309, 116, 28, RED); words('УСЛЫШАЛ ДРОН — В УКРЫТИЕ', 14, 348, 228, 24, INK);
  } },
  dawn: { size: W, draw() { // "A new dawn, a new victory". The camp is called Rassvet, "dawn".
    rect(RED, 0, 0, 512, 256); rays(GOLD, 256, 190, 26, 700, 0.06); disc(CREAM, 256, 190, 74); star(RED, 256, 164, 40);
    poly(INK, 0, 196, 120, 184, 256, 190, 400, 182, 512, 194, 512, 256, 0, 256);
    for (let i = 0; i < 9; i++) if (i !== 4) at(32 + i * 56, 196, 0.86, () => marcher(i % 2 ? INK : DEEP)); else at(256, 200, 1, () => marcher(INK));
    words('НОВЫЙ РАССВЕТ — НОВАЯ ПОБЕДА', 20, 210, 472, 32); rect(CREAM, 0, 0, 512, 5); rect(CREAM, 0, 251, 512, 5);
  } },
  order: { size: W, draw() { // "Order. Discipline. Victory."
    rect(CREAM, 0, 0, 512, 256); poly(RED, 0, 0, 330, 0, 210, 256, 0, 256); poly(INK, 330, 0, 344, 0, 224, 256, 210, 256);
    at(48, 132, 1.05, () => profile('#c98f66', '#3f4a49')); at(112, 124, 1.1, () => profile('#d19a70', '#4c5857')); at(182, 116, 1.18, () => profile());
    words('ПОРЯДОК', 336, 40, 160, 38, INK); words('ДИСЦИПЛИНА', 312, 94, 184, 38, RED); words('ПОБЕДА!', 288, 150, 208, 60, INK);
    star(GOLD, 484, 22, 13); rect(DEEP, 0, 236, 214, 20); rect(INK, 214, 236, 298, 20);
  } },
};
// Where each one sits on the 1024 x 1024 sheet.
const SHEET = 1024, KEYS = Object.keys(ART), PORTRAITS = KEYS.filter((k) => ART[k].size === P);
PORTRAITS.forEach((k, i) => { ART[k].x = (i % 4) * 256; ART[k].y = Math.floor(i / 4) * 384; });
KEYS.filter((k) => ART[k].size === W).forEach((k, i) => { ART[k].x = i * 512; ART[k].y = 768; });

/** Damp, sun, folds, scuffs and torn edges, so nothing looks freshly printed. */
function age(w, h, r) {
  c.globalCompositeOperation = 'multiply';
  rect('#e2d5ba', 0, 0, w, h);
  for (let i = 0; i < 5; i++) { const x = r() * w, y = r() * h, q = 30 + r() * 80, g = c.createRadialGradient(x, y, q * 0.2, x, y, q); g.addColorStop(0, 'rgba(120,92,50,0.4)'); g.addColorStop(0.85, 'rgba(120,92,50,0.24)'); g.addColorStop(1, 'rgba(120,92,50,0)'); rect(g, 0, 0, w, h); }
  for (const f of [1 / 3, 2 / 3]) { rect('rgba(60,45,30,0.3)', 0, h * f, w, 1.4); rect('rgba(60,45,30,0.3)', w * (w > h ? f : 0.5), 0, 1.4, h); }
  c.globalCompositeOperation = 'source-over';
  for (let i = 0; i < (w * h) / 130; i++) rect(r() < 0.5 ? 'rgba(240,228,200,0.16)' : 'rgba(20,14,10,0.16)', r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  for (let i = 0; i < 16; i++) { const x = r() * w, y = r() * h, l = 6 + r() * 30, a = r() * 3; poly('rgba(232,218,186,0.55)', x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a) * l * 0.6 + 1.5, y + Math.sin(a) * l * 0.6 + 1.5); }
  const edge = (len, put) => { for (let a = 0; a < len;) { const tear = r() < 0.12, l = tear ? 5 + r() * 14 : 14 + r() * 40, d = tear ? 4 + r() * 9 : r() * 1.2; put(a, l, d); a += l; } };
  c.globalCompositeOperation = 'destination-out';
  edge(w, (a, l, d) => { poly('#000', a, -1, a + l, -1, a + l * 0.5, d + 1); }); edge(w, (a, l, d) => { poly('#000', a, h + 1, a + l, h + 1, a + l * 0.5, h - d - 1); });
  edge(h, (a, l, d) => { poly('#000', -1, a, -1, a + l, d + 1, a + l * 0.5); }); edge(h, (a, l, d) => { poly('#000', w + 1, a, w + 1, a + l, w - d - 1, a + l * 0.5); });
  const s = 14 + r() * 22; // one corner gone
  if (r() < 0.5) poly('#000', w, h, w - s * 1.3, h, w - s * 0.6, h - s * 0.5, w, h - s); else poly('#000', 0, 0, s, 0, s * 0.5, s * 0.5, 0, s * 1.4);
  c.globalCompositeOperation = 'source-over';
}

export function paintSheet(scale = 1) {
  const cv = document.createElement('canvas'); cv.width = cv.height = SHEET * scale;
  c = cv.getContext('2d'); c.scale(scale, scale);
  let s = 4711; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (const k of KEYS) {
    const a = ART[k], [w, h] = a.size;
    c.save(); c.translate(a.x, a.y); c.beginPath(); c.rect(0, 0, w, h); c.clip();
    a.draw(); age(w, h, r);
    c.restore();
  }
  c = null;
  return cv;
}

// ------------------------------------------------------------------ on the wall
const mats = {}, geos = {};
function material() {
  const low = settings.lowQuality;
  if (mats[low]) return mats[low];
  const map = new THREE.CanvasTexture(paintSheet(low ? 1 : 2));
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = low ? 2 : 8;
  // A touch of its own light, so the art still reads in a dim room.
  const o = { map, alphaTest: 0.5, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12 };
  const m = mats[low] = low ? new THREE.MeshLambertMaterial(o) : new THREE.MeshStandardMaterial({ ...o, roughness: 0.95 });
  m.userData.near = true; // phones stop drawing it far away (see World.flushBatch)
  return m;
}
function quad(kind) {
  if (geos[kind]) return geos[kind];
  const a = ART[kind], [w, h] = a.size, g = geos[kind] = new THREE.PlaneGeometry(w / h, 1), U = g.attributes.uv, e = 0.5;
  for (let i = 0; i < 4; i++) U.setXY(i, (a.x + e + U.getX(i) * (w - 2 * e)) / SHEET, 1 - (a.y + e + (1 - U.getY(i)) * (h - 2 * e)) / SHEET);
  g.parameters = { shared: true };
  return g;
}
/** Paint the sheet while the player is in the menus, so starting a stage never waits for it. */
export function warmArt(renderer) { renderer.initTexture(material().map); }
export const POSTERS = PORTRAITS;
/** One picture, h metres tall, facing +Z. */
export function artMesh(kind, h) {
  const m = new THREE.Mesh(quad(kind), material());
  m.scale.setScalar(h); m.receiveShadow = true;
  return m;
}
export const artWidth = (kind, h) => (h * ART[kind].size[0]) / ART[kind].size[1];
