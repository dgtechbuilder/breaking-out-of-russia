// Story for the playable flashbacks shown after each cleared stage (the places you walk
// through are in scenes.js). They tell, in order, how Emeka was recruited, trapped and sent toward the front. Every scene offers choices; each choice has
// its own outcome (and some change the money Emeka owes), but every path ends in the same
// place. That is the point: the scheme is built so there is no right answer.
//
import { loadProfile } from './profile.js';

// Text can be a string or a function of the remembered story flags (f), so earlier choices
// echo through later flashbacks.

const JOBS = {
  cook: { label: 'hotel cook in Dubai', short: 'cook' },
  driver: { label: 'delivery driver in Poland', short: 'driver' },
  helper: { label: 'factory helper in Kazakhstan', short: 'factory helper' },
  guard: { label: 'warehouse security guard', short: 'security guard' },
};
const job = (f) => JOBS[f.job] || JOBS.helper;

export const PROMISED = 1800; // dollars a month, the number on the agent's card

export const FLASHBACKS = {
  // ---------------------------------------------------------------- after Stage 1
  camp: {
    chapter: 'Flashback',
    place: 'Lagos, Nigeria · eight months earlier',
    title: 'The Offer',
    scenes: [
      {
        text: [
          'Mama\'s prescription costs more every month. Ada\'s school fees are due in three weeks. The okada brings in six thousand naira on a good day, and most days are not good.',
          'Your cousin forwarded a number last night. "Jobs abroad. Visa FREE. Flight FREE. Serious people only."',
        ],
        prompt: 'How do you find the money?',
        choices: [
          { label: 'Ride double shifts on the okada', result: ['Two weeks of sixteen-hour days in traffic. Your back gives out before the money adds up. The fees are still due, and the number is still in your phone.'] },
          { label: 'Borrow from Uncle Chidi', debt: 100, result: ['Uncle Chidi lends you enough for the clinic, and a lecture to go with it. "Call that number," he says at the door. "My friend\'s son went abroad. He sends dollars now."'] },
          { label: 'Call the number', result: ['A warm voice, a brother\'s voice. "You called at the right time. We have only a few places left this month. Come to the office tomorrow."'] },
        ],
      },
      {
        text: [
          'The agent calls himself Mr. Tunde. His office is above a phone shop in Ikeja: one desk, one fan, and a wall of photos of smiling men in front of airports.',
          'He slides a laminated card across the desk. Helper. Cook. Driver. Security. Every salary on it is more than you make in a year.',
        ],
        prompt: 'Which job do you ask for?',
        choices: [
          { label: 'Hotel cook, Dubai · $1,400 a month', set: { job: 'cook' }, result: ['"Dubai is full until next year," he says, without checking anything. "But Kazakhstan, same work, better money. Big factory, they need a kitchen too. $1,800 a month, dormitory included."'] },
          { label: 'Delivery driver, Poland · $1,600 a month', set: { job: 'driver' }, result: ['"Poland takes eight months and they reject our people," he says, tapping the card. "Kazakhstan takes two weeks. You can drive for them too. $1,800."'] },
          { label: 'Factory helper, Kazakhstan · $1,800 a month', set: { job: 'helper' }, result: ['"Smart man," he says. "Easy work, warm dormitory, three meals. My best clients go there. Some of them are supervisors already."'] },
          { label: 'Security guard · $2,000 a month', set: { job: 'guard' }, result: ['"Security is for men with experience," he says. "Start at the factory in Kazakhstan. In six months they promote you, and then you are guarding the place."'] },
        ],
      },
      {
        text: [
          '"The visa is free. The flight is free," Mr. Tunde says. "There is only the processing fee. Twelve hundred dollars. You make it back in your first month."',
        ],
        prompt: 'How do you pay the fee?',
        choices: [
          { label: 'Sell the okada', set: { soldBike: true }, result: ['A man from the next street pays you cash for it. It was your only income. Now there is nothing to go back to if this goes wrong.'] },
          { label: 'Take a loan against Mama\'s land', debt: 1200, set: { land: true }, result: ['The lender keeps the land papers as security. Twenty percent a month. You tell yourself it is only for a few weeks.'] },
          { label: 'Ask to pay from your first salary', debt: 1200, result: ['"No problem at all." He smiles and turns a page toward you. "We deduct it from your first salary. Sign here." It is the first thing you sign without reading closely.'] },
        ],
      },
      {
        text: (f) => [
          'Two weeks later he hands you an envelope: your passport with a visa stamp in letters you cannot read, and an e-ticket. Lagos, Istanbul, Moscow.',
          `"Moscow? But the job is for a ${job(f).short}, in Kaz—" "Connection," he says. "Everybody goes through Moscow. Cheapest route. My man meets you at the airport and puts you on the next flight."`,
        ],
        prompt: 'What do you do?',
        choices: [
          { label: 'Ask to see the contract', result: ['He shows you one page in English with a company logo. It looks real. Later you will notice it had no address, no phone number and no signature but his.'] },
          { label: 'Search the company online', result: ['Nothing comes up. "They are new," he says. "Foreign investors. Don\'t spoil this chance for yourself, my brother."'] },
          { label: 'Thank him and go home to pack', result: ['He shakes your hand with both of his. "You will build your mother a house."'] },
        ],
      },
    ],
    close: (f) => [
      'At the airport Mama prayed over you and Ada filmed it on her phone. You promised to send the first dollars before Christmas.',
      f.soldBike ? 'There was no okada to come back to. There was only forward.' : f.land ? 'The land papers were in a stranger\'s drawer. There was only forward.' : 'You already owed them your first month. There was only forward.',
    ],
    trap: 'Mr. Tunde\'s number stopped working the day you landed.',
  },

  // ---------------------------------------------------------------- after Stage 2
  convoy: {
    chapter: 'Flashback',
    place: 'Sheremetyevo Airport, Moscow · seven months earlier',
    title: 'The Arrival',
    scenes: [
      {
        text: [
          'Minus nine outside. A man is holding a card with your name on it, spelled wrong. He does not say hello.',
          '"Passport. For registration."',
        ],
        prompt: 'What do you do?',
        choices: [
          { label: 'Hand it over', result: ['He slips it inside his jacket without opening it. "You get it back at the factory." You never see it again.'] },
          { label: 'Politely refuse', result: ['He shrugs. "Then stay here. No registration in seven days, police deport you. After prison." Two policemen are watching from the café. You hand it over.'] },
          { label: 'Ask to keep a photocopy', result: ['He laughs and takes the passport and the photocopy. "You don\'t need paper. We take care of everything."'] },
        ],
      },
      {
        text: (f) => [
          'There is no connecting flight. The van takes you to a building at the edge of the city: one room, twelve men, from Nepal, India, Sri Lanka, Kenya and Cameroon. Nobody here has seen a factory.',
          `On the third day a man in a fleece explains. The job as a ${job(f).short} is cancelled. "Problem with the company." But there is other work. Kitchens, construction, digging. Behind the lines, for the army. "$2,500 a month. Better than before."`,
        ],
        prompt: 'What do you do?',
        choices: [
          { label: (f) => (f.path === 'dating' ? 'Call Anastasia' : 'Call Mr. Tunde'), result: ['"The number you have dialled is not available." You try every morning for a week. The Nepali boy on the next mattress tries his agent too. Same answer, different language.'] },
          { label: 'Call home for help', set: { calledHome: true }, result: ['Your phone has no signal here. The man in the fleece lends you his and stands next to you the whole call. You hear yourself tell Mama the flight was fine.'] },
          { label: 'Say you want to go home', debt: 4000, result: ['"Of course," he says. "You owe us the flight, the room, the registration, the food. Four thousand dollars. Pay, and go."'] },
        ],
      },
      {
        text: [
          'A government office with a portrait on the wall. Forty pages of Russian. A woman taps the line at the bottom of each page and waits.',
        ],
        prompt: 'What do you do?',
        choices: [
          { label: 'Sign it', result: ['Your signature looks the same in any alphabet. That is the only thing on the page you understand.'] },
          { label: 'Ask for a translation', result: ['A man from your room reads it for you. "It says cook. Six months. Big salary." Weeks later, a Nepali brother who reads a little Russian tells you what it really said: one year, Ministry of Defence, assault unit.'] },
          { label: 'Refuse to sign', result: ['Nobody shouts. They drive you to a police station and leave you in a cell for six hours. "No documents. Illegal migrant. Two years prison." You sign the next morning.'] },
        ],
      },
    ],
    close: [
      'They gave you a bank card. "Your salary goes here." Then they took the card back, for safekeeping.',
    ],
    trap: 'You signed your name under words you could not read.',
  },

  // ---------------------------------------------------------------- after Stage 3 (finale)
  border: {
    chapter: 'Flashback',
    place: 'Training ground, then occupied Ukraine · three weeks before the breakout',
    title: 'The Front',
    scenes: [
      {
        text: [
          'Fourteen days of training. A rifle older than your father, rust inside the barrel. The instructor speaks only Russian, and most lessons are his boot pushing you into the mud.',
        ],
        prompt: 'What do you do?',
        choices: [
          { label: (f) => `Remind them you signed up as a ${job(f).short}`, result: ['The officer reads your file and laughs, and the room laughs with him. He does not translate the joke.'] },
          { label: 'Pretend to be sick', result: ['The medic gives you two pills and sends you back out. Men who stay sick spend the night in the pit, a hole in the frozen ground. You stop being sick.'] },
          { label: 'Learn everything you can', result: ['You learn to strip the rifle with frozen fingers. You learn the Russian word for "drone" before the word for "bread".'] },
        ],
      },
      {
        text: (f) => [
          'On the last night they let you call home. Three minutes, on speaker, with a sergeant listening.',
          f.calledHome ? 'Mama asks why you sounded strange last time. The clinic is asking for money. Ada asks when the dollars are coming.' : 'It is the first time you have heard Mama\'s voice since the airport. The clinic is asking for money. Ada asks when the dollars are coming.',
        ],
        prompt: 'What do you tell them?',
        choices: [
          { label: 'Tell them the truth', result: ['You get as far as "Mama, it is not a factory—" before the sergeant ends the call. The next morning your name moves to the top of the list.'] },
          { label: 'Say it is going well', result: ['"Next month, Mama. The work is good." She believes you. That is the worst part.'] },
          { label: 'Tell Ada to warn everyone', set: { warned: true }, result: ['"Tell everybody: do not call that number." The sergeant takes the phone. Ada will post a warning that night. Somewhere in Lagos a boy reads it and deletes the number.'] },
        ],
      },
      {
        text: [
          'They truck you west into occupied Ukraine, to a camp of shipping containers in the snow. Every week fewer men come back from the front. When a drone finds you, there is often nothing left to send home. Families get a paper that says "missing".',
          'In the next container: Kofi from Ghana, Tendai from Zimbabwe, Moussa from Senegal. Same story, different agents. You ship out at dawn.',
        ],
        prompt: 'What do you do?',
        choices: [
          { label: 'Follow orders and hope', result: ['You lie awake and picture the paper arriving at Mama\'s door. Missing. She would wait by the window for the rest of her life. Before morning, Kofi is shaking your shoulder.'] },
          { label: 'Try to run alone', result: ['You get as far as the wire. Dogs, a searchlight, a man from Cameroon who tried last week and was never seen again. You creep back. Alone is how they want you.'] },
          { label: 'Plan with the others', result: ['Four men, four accents, one map drawn on the back of a cigarette box. The armory door does not lock properly. The guards drink on Fridays.'] },
        ],
      },
    ],
    close: (f) => [
      'Every choice they gave you led to that camp. The last one was yours.',
      'You went abroad to send money home. You are bringing yourself home instead. It is enough.',
      f.warned ? 'And because Ada posted that warning, one more boy stayed home.' : null,
    ].filter(Boolean),
    trap: null,
    note: 'This story is fiction. The scheme is not: men from India, Nepal, Sri Lanka, Bangladesh, Kenya, Nigeria, Cameroon and many other countries have been recruited with fake job offers, had their passports taken, signed contracts they could not read and been sent to the front. If a job abroad promises a free visa, a free flight and a big salary, and the route goes through Moscow, check it with your own government before you go.',
  },
};

// ------------------------------------------------------------------ remembered choices
const KEY = 'bfr_story';
export function loadFlags() {
  const { path } = loadProfile(); // which opening the player chose: the job agent or the dating app
  try { return { ...JSON.parse(localStorage.getItem(KEY) || '{}'), path }; } catch { return { path }; }
}
export function saveFlags(f) {
  try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* storage unavailable */ }
}

/** Story text can be a string/array or a function of the remembered flags. */
export const val = (x, f) => (typeof x === 'function' ? x(f) : x);
export const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
