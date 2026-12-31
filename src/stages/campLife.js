// The camp before the breakout: who is held here, what they are living through, and the errands
// that walk you around it. All characters and lines are fictional.
import { box, hull, mat } from '../core/models.js';
import { M, crate, pointLight } from './common.js';
import { settings } from '../core/input.js';
import { Talk } from '../game/talk.js';

const SKIN = { a: 0x4a2f20, b: 0x5d3c28, c: 0x3a251a, d: 0x7a5236, e: 0x9a6b46 };
const coat = (skin, top, extra = {}) => ({ skin, top, pants: 0x3c4236, face: 'stern', ...extra });

/** Errands, in the order they are suggested. Each is done once everyone in `who` has been heard. */
export const TASKS = [
  { id: 'food', title: 'Find out when the men last ate', who: ['samuel', 'bikram'] },
  { id: 'wounded', title: 'Visit the wounded in the brick shed', who: ['ibrahim', 'joseph'] },
  { id: 'list', title: 'Read the list by the flagpole', who: ['list', 'daniel'] },
  { id: 'mechanic', title: 'Ask the mechanic in the motor pool for a way out', who: ['yusuf'] },
];

export function populate(g) {
  const w = g.world, S = g.scene;
  const talk = new Talk(g);

  // ---------- Fire by the west wall: hunger ----------
  crate(w, -29.6, -7.4, 0.5); // a seat
  const pot = box(0.5, 0.32, 0.5, mat(0x2c2f31, { metal: 0.6, edge: 0.6 }), -25.6, 0.16, -7.4);
  S.add(pot);
  if (!settings.lowQuality) pointLight(S, -26.6, 1.7, -8.9, 0xff9a4a, 1.6, 9);
  talk.add({
    id: 'samuel', name: 'Samuel', x: -25.9, z: -10, yaw: 1.2, look: coat(SKIN.b, 0x5a6048, { faceShape: 'long', hat: 'beanie', hatColor: 0x7a3328 }),
    lines: [
      'Come close to the fire, brother. It is the only thing they give us for free.',
      'You want to know about food? Two days ago. One pot of buckwheat for the nineteen men in my hut. I counted my spoons. I had four.',
      'I drove a taxi in Yaoundé. I used to complain when my wife cooked the same soup twice in one week.',
      'The guards eat meat in the hut by the gate. We smell it every night at six.',
    ],
    again: 'If you find bread, do not shout. Nineteen men will hear you.',
  });
  talk.add({
    id: 'bikram', name: 'Bikram', x: -29.6, z: -7.4, yaw: -1.9, pose: 'sit', look: coat(SKIN.e, 0x4d5544, { faceShape: 'round', hat: 'ushanka' }),
    lines: [
      'I melt snow in my helmet and drink it. It tastes of paint, but it fills the stomach for an hour.',
      'They told me I would guard a warehouse. After two weeks of training they gave me a shovel and sent me to dig trenches at the front.',
      'My daughter turned two on Sunday. They took my phone when I arrived, so I could not call. Her mother does not know if I am alive.',
    ],
    again: 'Sit if you want. Sitting costs nothing.',
  });

  // ---------- Brick shed: the wounded ----------
  w.addBox(15.7, 0, -2, 0.95, 0.4, 2.2, M.mattress(), { material: 'wood' });
  S.add(box(0.95, 0.06, 1.3, mat(0x6d2f2a, { rough: 1 }), 15.7, 0.62, -1.4));
  const lantern = box(0.18, 0.26, 0.18, mat(0xffe6b0, { emissive: 0xffc070, ei: 2 }), 16.4, 1.9, -0.6);
  S.add(lantern);
  g.lights.add({ x: 16.4, y: 1.9, z: -0.6, r: 3, size: 0.4, bulb: lantern, point: [pointLight(S, 15.6, 1.9, -1.2, 0xffc080, 0.8, 7)], indoor: true });
  talk.add({
    id: 'ibrahim', name: 'Ibrahim', x: 15.7, z: -2.9, y: 0.4, pose: 'lie', radius: 2.7, look: coat(SKIN.c, 0x6a6e5c, { faceShape: 'slim', hat: 'short' }),
    lines: [
      'Do not look at the leg. Look at my face. Good.',
      'We were four carrying water to the trench. I heard a buzzing and thought it was a motorbike on the road. It was a drone.',
      'Kwame pushed me into the ditch. When I crawled out I could not find Kwame. I found his boot.',
      'They told him one year and he could go home. He scratched the days on the wall by his bunk. He got to thirty-one.',
    ],
    again: 'If you get home, tell people his name. Kwame Asante.',
  });
  talk.add({
    id: 'joseph', name: 'Joseph', x: 11.7, z: -3.4, yaw: 1.57, look: coat(SKIN.a, 0x55604a, { faceShape: 'square', hat: 'cap', hatColor: 0x3a4233 }),
    lines: [
      'I was a nurse in Kampala. Here I have one bandage. I wash it and use it again.',
      'They say the truck to the hospital comes tomorrow. They have said tomorrow for six days.',
      'He asks me if the leg will be fine. I say yes. God forgive me.',
    ],
    again: 'Let him sleep now, if he can.',
  });

  // ---------- Flagpole: tomorrow's list ----------
  w.addBox(2.6, 0, -30.6, 0.12, 1.1, 0.12, M.woodDark(), { material: 'wood' });
  w.addBox(4.2, 0, -30.6, 0.12, 1.1, 0.12, M.woodDark(), { material: 'wood' });
  w.addBox(3.4, 1.0, -30.6, 1.9, 1.1, 0.1, M.plank(), { material: 'wood' });
  for (const y of [1.02, 2.08]) w.addBox(3.4, y, -30.6, 2.0, 0.08, 0.16, M.woodDark(), { collide: false });
  w.addStatic(hull(2.3, 0.2, 0.6, { f: 0.24, b: 0.24, s: 0.04 }, M.roof(), 3.4, 2.27, -30.6)); // little roof
  for (const [x, y, r] of [[2.95, 1.6, 0.04], [3.5, 1.52, -0.05], [3.95, 1.62, 0.03]]) {
    const sheet = box(0.4, 0.55, 0.02, mat(0xe8e2d0, { rough: 1, edge: 0.4 }), x, y, -30.53);
    sheet.rotation.z = r;
    S.add(sheet);
  }
  talk.add({
    id: 'list', name: 'Notice board', x: 3.4, z: -30.1, pose: null, verb: 'Read the list', radius: 2,
    lines: [
      'The heading is in Russian, but you can read the time: 05:00. Under it, forty typed names. Eleven have a line ruled through them.',
      'At the bottom, four more names in fresh pen. You learned what yours looks like in Russian letters the day you signed. It is there, with your three brothers.',
    ],
    again: '05:00. Four new names at the bottom, and one of them is yours.',
  });
  talk.add({
    id: 'daniel', name: 'Daniel', x: 6.6, z: -30.4, yaw: 2.8, look: coat(SKIN.d, 0x4a5340, { faceShape: 'soft', hat: 'beanie', hatColor: 0x2f4a5a }),
    lines: [
      'That is the assault group. It goes out every morning at five. A line means he went and did not come back. They do not print a new page. They write new names at the bottom.',
      'Otieno slept in the bunk above me. He sang in the dark, badly. On Tuesday a drone chased him down the road. He ran. It was faster.',
      'We walk in front so the Ukrainian guns shoot at us. Then the Russians behind can see where the guns are. That is the whole job.',
      'So I am not sleeping tonight. Are you?',
    ],
    again: 'When you move, I will keep my head down and pray for your legs.',
  });

  // ---------- Motor pool: the way out ----------
  talk.add({
    id: 'yusuf', name: 'Yusuf', x: 22.6, z: -49.6, yaw: 0.6, look: coat(SKIN.b, 0x3f4a55, { faceShape: 'angular', hat: 'cap', hatColor: 0x2a3138 }),
    lines: [
      'Keep looking at the truck while I talk. I fix engines, so they forget that I have ears.',
      'The red drums are petrol. One bullet and everything beside them goes up. Do not stand near. Let them stand near.',
      'And the lamps. Shoot them out. In the dark a guard has to come much closer before he sees you.',
      'When it starts they will come in waves, from the sheds and from the road. Do not stop in the open. The switch for the gate is in the concrete hut beside it, on the right as you face the gate.',
    ],
    again: 'Red drums. Lamps. Then the hut to the right of the gate.',
  });

  // ---------- Not on any errand ----------
  talk.add({
    id: 'pascal', name: 'Pascal', x: 21, z: -30.6, yaw: 1.4, look: coat(SKIN.a, 0x5c5a48, { faceShape: 'angular', hat: 'fade', beard: 'stubble' }),
    lines: [
      'I am nineteen. On the form I wrote twenty-two because the agent said the factory takes nobody under twenty-one. There was no factory.',
      'My friend stepped out at night to smoke. That is all he did. Some drones have cameras that see heat, and a man is warm. The dark does not hide you from those.',
      'When you hear one, get under a roof. I should not be standing out here either, but my hands are frozen and the fire is here.',
    ],
    again: 'Listen. Is that one? No. Only the wind.',
  });
  return talk;
}
