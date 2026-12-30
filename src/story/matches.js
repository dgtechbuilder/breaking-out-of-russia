// The women on the Sweetline dating app. Five profiles, five names and jobs, one rough
// personality: sweet, fast, "falling for you" within a week, with an agency that can arrange
// everything. Every conversation has the same beats and ends with the same one-way ticket.
// To add someone: add an entry to MATCHES. dating.js does the rest.

// ------------------------------------------------------------------ portraits (inline SVG)
// Hair is drawn in two layers: `back` behind the shoulders and face, `front` over the forehead.
const HAIR = {
  long: {
    back: '<path d="M22 100c0-26 8-64 28-64s28 38 28 64z"/>',
    front: '<path d="M31 47c-3-21 7-31 19-31s22 10 19 31c-2-12-8-17-17-20-8 4-18 8-21 20z"/>',
  },
  bun: {
    back: '<circle cx="50" cy="13" r="10"/><path d="M31 48c-3-22 6-33 19-33s22 11 19 33z"/>',
    front: '<path d="M32 43c-1-17 7-26 18-26s19 9 18 26c-3-9-9-14-18-14s-15 5-18 14z"/>',
  },
  wavy: {
    back: '<path d="M26 84c-9-5-5-13-4-19-5-7 1-13 3-19 0-19 11-31 25-31s25 12 25 31c2 6 8 12 3 19 1 6 5 14-4 19-7 4-13-2-13-9H39c0 7-6 13-13 9z"/>',
    front: '<path d="M30 48c-3-21 8-32 21-32s21 11 19 31c-3-9-9-14-14-19-5 8-19 9-26 20z"/>',
  },
  bob: {
    back: '<path d="M27 64c-3-31 5-49 23-49s26 18 23 49c-7 4-13 3-15-1H42c-2 4-8 5-15 1z"/>',
    front: '<path d="M32 42c0-17 7-26 18-26s18 9 18 26c-5-3-11-4-18-4s-13 1-18 4z"/>',
  },
  braid: {
    back: '<path d="M31 50c-4-23 6-34 19-34s23 11 19 34z"/>',
    front: '<path d="M31 47c-2-20 7-31 19-31s21 11 19 31c-2-9-7-15-12-19-8 4-22 6-26 19z"/><path d="M66 46c8 6 9 14 6 20 4 6 3 13-1 18 1 5-2 10-6 12-4-4-5-9-2-13-4-6-3-12 1-17-3-7-2-14 2-20z"/>',
  },
};

/** Portrait of one match, used on her card, in the chat header and beside her messages. */
export function matchAvatar(m) {
  const l = m.look, h = HAIR[l.hair], bg = `dtBg-${m.id}`;
  const eye = (x) => `<ellipse cx="${x}" cy="45" rx="2.9" ry="2.1" fill="#fbf8f4"/><circle cx="${x}" cy="45" r="1.9" fill="${l.eyes}"/><circle cx="${x}" cy="45" r=".9" fill="#15100d"/><path d="M${x - 3.6} 44.4q3.6-3.4 7.2 0" stroke="#3a2a1e" stroke-width="1.2" fill="none" stroke-linecap="round"/><path d="M${x - 3.8} 39.6q3.8-2 7.4 0" stroke="${l.brow}" stroke-width="1.3" fill="none" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="${bg}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${l.bg[0]}"/><stop offset="1" stop-color="${l.bg[1]}"/></linearGradient></defs>
  <rect width="100" height="100" fill="url(#${bg})"/>
  <g fill="${l.hairColor}">${h.back}</g>
  <path d="M16 100c2-18 16-26 34-26s32 8 34 26z" fill="${l.top}"/>
  <path d="M44 58h12v14q-6 7-12 0z" fill="${l.neck}"/>
  <path d="M33 42c0-13 7-20 17-20s17 7 17 20c0 12-8 22-17 22s-17-10-17-22z" fill="${l.skin}"/>
  ${eye(42.5)}${eye(57.5)}
  <path d="M50 46.5q1.8 4-.8 4.8" stroke="${l.neck}" stroke-width="1.4" fill="none" stroke-linecap="round"/>
  <path d="M44.5 56q5.5 4.4 11 0-5.5-1.5-11 0z" fill="${l.lips}"/>
  <g fill="${l.hairColor}">${h.front}</g></svg>`;
}

// ------------------------------------------------------------------ the conversations
// script: one entry per step. her: her messages; you: the player's replies, each followed by her
// answer(s). Every option moves the story on. {name}, {country}, {city} are filled in.
// In the last step only the first reply (the yes) gets past her; anything else loops back to it.
const BABUSHKA = 'Time is nothing when hearts know. My babushka married my grandfather after one month!';

export const MATCHES = [
  {
    id: 'anastasia', name: 'Anastasia', age: 24, city: 'Moscow', at: [55.76, 37.62],
    bio: "Nurse. Kind heart. Looking for a serious man to start a family 🌷 I don't care about distance, only about soul.",
    look: { hair: 'long', hairColor: '#e6c26c', brow: '#a98545', eyes: '#5a86a8', skin: '#f6d8c2', neck: '#e2b89d', lips: '#c4506a', top: '#f4f1ec', bg: ['#ffb0c4', '#ff6f91'] },
    script: [
      { her: ['Привет {name}! 😊', 'Sorry, my English is not perfect.', 'I saw your photo and I could not stop smiling.'], you: [
        ['Hi Anastasia! Your smile is beautiful too.', 'You make me blush ☺️ Tell me about {country}? I have never been.'],
        ['Is this real? 😅', 'Very real! I am real girl, not robot 😂 Tell me about {country}?'],
      ] },
      { her: [], you: [
        ['The food, the music, the people. You would love it.', 'I want to taste everything with you one day 🥰'],
        ['Honestly, it is hard here right now. Not much work.', 'My poor sweetheart. You work so hard. You deserve a better life ❤️'],
      ] },
      { her: ['Every night I look at your photo before I sleep.', 'Can I tell you something crazy?', 'I think I am falling for you.'], you: [
        ['I feel it too.', 'I knew it! My heart knew it ❤️❤️'],
        ['We have only been talking for a week...', BABUSHKA],
      ] },
      { her: ['Come to Moscow. Meet me. Meet my family. 💍', 'I want to be your wife, {name}.'], you: [
        ["I can't afford a ticket.", "Don't worry about money, my love."],
        ["I don't have a visa.", "Don't worry about visa, my love."],
      ] },
      { her: ['My cousin works with an agency. They arrange everything: ticket, visa, even a good job so we can build our home together.', '[ticket]', 'Just say yes. I will wait at arrivals with flowers 🌷'], you: [
        ["Yes. I'm coming. ❤️"],
        ['Let me think about it...', "You don't love me? 💔", 'The agency says the ticket expires tonight.'],
      ] },
    ],
    after: ['Yesss!!! 😭❤️ I am the happiest girl in Russia', 'See you in Moscow, my husband 💍'],
  },
  {
    id: 'daria', name: 'Daria', age: 26, city: 'Saint Petersburg', at: [59.94, 30.31],
    bio: 'Piano teacher. White nights, black tea, old films 🎹 I am tired of boys. I am waiting for one real man.',
    look: { hair: 'bun', hairColor: '#4a2f22', brow: '#3c271c', eyes: '#6b7f4e', skin: '#f2d0b8', neck: '#dcae92', lips: '#a8434f', top: '#2f3e63', bg: ['#c9d6f5', '#7d92d6'] },
    script: [
      { her: ['Hello {name} 🎹', 'I never write first. Never!', 'But you have kind eyes, and I had to.'], you: [
        ['Then I am a lucky man, Daria.', 'No, I am the lucky one ☺️ What does {country} sound like? I hear a place by its music.'],
        ['You say that to everyone?', 'Only to you! My students laugh at me, I smile at my phone all lesson 😂 What does {country} sound like?'],
      ] },
      { her: [], you: [
        ['Loud! Drums, traffic, everybody singing.', 'I will learn to play it for you. For our wedding, maybe? 🙈 I am joking. A little.'],
        ['Quiet lately. The jobs dried up.', 'Oh my dear. Such a good man should not worry like this ❤️'],
      ] },
      { her: ['I wrote a small melody today.', 'It has your name.', '{name}, I think I love you. Is it terrible?'], you: [
        ['Not terrible. I love you too.', 'I am crying on the piano ❤️❤️'],
        ['It has only been a week...', 'Chopin needed one evening. A week is very long!'],
      ] },
      { her: ['Come to Russia. We will marry in spring, when the ice leaves the river 💍', 'My mother already asks what you like to eat.'], you: [
        ["I can't pay for a flight like that.", 'Money is not for you to worry, my dear.'],
        ['Getting a visa takes months.', 'Visa is not for you to worry, my dear.'],
      ] },
      { her: ['My uncle knows an agency in Moscow. Ticket, visa, a good job for you. They do it all.', '[ticket]', 'I will take the night train and wait for you at arrivals with flowers 💐'], you: [
        ['Yes. Play that melody when I land. ❤️'],
        ['I need a few days to decide.', 'So my song was for nothing? 💔', 'My uncle says they give the seat away tonight.'],
      ] },
    ],
    after: ['YES! 😭❤️ I told all my students!', 'See you at arrivals, my husband 💍'],
  },
  {
    id: 'alina', name: 'Alina', age: 25, city: 'Kazan', at: [55.80, 49.11],
    bio: 'I bake honey cake for my whole street 🍯 Big family, big heart. Looking for a husband, not for games.',
    look: { hair: 'wavy', hairColor: '#1f1714', brow: '#1f1714', eyes: '#4a2f1c', skin: '#e8bf9f', neck: '#cf9f7d', lips: '#b5433f', top: '#e9a83a', bg: ['#ffe2ae', '#f2a65a'] },
    script: [
      { her: ['Salam {name}! 🍯', 'I made honey cake and there is nobody to share it.', 'Then I saw you. It is a sign, no?'], you: [
        ['Save me a slice, Alina!', 'I save you the whole cake ☺️ What do people cook in {country}? Teach me!'],
        ['A sign that you bake too much? 😄', 'Haha! You are funny! My mother will adore you 😂 What do people cook in {country}?'],
      ] },
      { her: [], you: [
        ['Rice, stew, and too much pepper. You would cry.', 'I will cry and ask for more 🥰 I will cook it for our children.'],
        ['These days? Whatever we can afford.', 'That breaks my heart. A man like you should have a full table ❤️'],
      ] },
      { her: ['Today I set two plates by mistake.', 'One for me and one for you.', 'I think my heart already decided, {name}.'], you: [
        ['Mine decided too.', 'I am dancing in the kitchen!! ❤️❤️'],
        ['Slow down, we met last week!', 'In my family we do not slow down. My sister was engaged in nine days!'],
      ] },
      { her: ['Come to us. My brothers will build us a house 💍', 'My father already says "our {name}".'], you: [
        ['A flight costs more than I make in a year.', 'Do not think about money, my sweet.'],
        ['They will never give me a visa.', 'Do not think about visa, my sweet.'],
      ] },
      { her: ['My brother has a friend at an agency. They send the ticket, the visa, and they have work for you, good work.', '[ticket]', 'You land in Moscow. I will be at arrivals with flowers and a cake 🌼'], you: [
        ["Yes. I'm on my way. ❤️"],
        ['I should talk to my family first.', 'I thought I was your family now? 💔', 'The agency says tonight is the last night.'],
      ] },
    ],
    after: ['He said yes!!! 😭❤️ The whole street is shouting!', 'Come hungry, my husband 💍'],
  },
  {
    id: 'yulia', name: 'Yulia', age: 28, city: 'Sochi', at: [43.60, 39.73],
    bio: 'Hotel receptionist by the Black Sea 🌊 I say welcome to strangers all day. I want to say it to you.',
    look: { hair: 'bob', hairColor: '#8f3f22', brow: '#7a3820', eyes: '#3f7f86', skin: '#f3cdb2', neck: '#dba988', lips: '#cf4a4a', top: '#1f8f8a', bg: ['#b8ecec', '#5bb8c9'] },
    script: [
      { her: ['Good evening {name} 🌊', 'I am on night shift and the hotel is empty.', 'Your photo is better company than all my guests.'], you: [
        ['Then I will keep you company all night.', 'Careful, I will get used to it ☺️ Is there a sea in {country}? Tell me everything.'],
        ['Do you flirt with every guest?', 'Guests get a key. You get my heart 😂 Now tell me about {country}!'],
      ] },
      { her: [], you: [
        ['Sun all year, and people who never let you eat alone.', 'Then I bring the sea and you bring the sun 🥰 We will never eat alone again.'],
        ["It's beautiful, but there's no work for me.", 'You should not have to fight so hard for so little ❤️'],
      ] },
      { her: ['A couple married on our beach today.', 'I closed my eyes and it was us.', 'I am in love with you, {name}. There. I said it.'], you: [
        ['I saw it too. You and me.', 'I am shaking!! ❤️❤️'],
        ['You have never even heard my voice.', 'I hear it when I read your messages. That is enough for me.'],
      ] },
      { her: ['Come to me. We will have that same beach 💍', 'I asked my manager. He gives us the terrace for free!'], you: [
        ["I don't have money for a ticket.", 'Leave the money to me, darling.'],
        ['What about a visa?', 'Leave the visa to me, darling.'],
      ] },
      { her: ['An agency books for our hotel. They bring foreign workers: ticket, visa, contract, all legal.', '[ticket]', 'I fly up to Moscow to meet you. Look for me at arrivals, I will have flowers 🌺'], you: [
        ['Yes. Keep the terrace free. ❤️'],
        ['Something feels too easy.', 'You think I am lying to you? 💔', 'I begged them for this seat. They cancel it at midnight.'],
      ] },
    ],
    after: ['Yes yes yes!!! 😭❤️ I am crying at the front desk!', 'Welcome home, my husband 💍'],
  },
  {
    id: 'polina', name: 'Polina', age: 27, city: 'Novosibirsk', at: [55.03, 82.92],
    bio: 'Vet. Two cats, one old dog, no husband 🐾 Siberia is cold. I am not. Serious men only, please.',
    look: { hair: 'braid', hairColor: '#b98a55', brow: '#8a6238', eyes: '#7a8b98', skin: '#f5d3c0', neck: '#dfb09a', lips: '#bd5563', top: '#7a4a86', bg: ['#e3d3f2', '#a98bd0'] },
    script: [
      { her: ['Hi hi {name}! 🐾', 'My cat walked on the phone and liked your profile.', 'She has very good taste.'], you: [
        ['Tell your cat I said thank you 😄', 'She says you must come and say it yourself ☺️ What animals live in {country}? Lions in the street?'],
        ['So the cat likes me, not you?', 'We both do! But I like you more 😂 Is {country} very warm? I am jealous!'],
      ] },
      { her: [], you: [
        ['No lions in the street! But the sunsets, you should see them.', 'Here is minus thirty. I would follow you to any sunset 🥰'],
        ["It's warm, but life is getting expensive.", 'You carry too much alone. Let somebody take care of you ❤️'],
      ] },
      { her: ['The dog sleeps by the door now. He waits for somebody.', 'I told him: his name is {name}.', 'I love you. The cats know. Now you know.'], you: [
        ['I love you too. And the cats.', 'I am telling them right now!! ❤️❤️'],
        ['Polina, we have known each other one week.', 'Animals know in one minute. People only pretend they need longer!'],
      ] },
      { her: ['Come and marry me. I have a warm house and a place for your boots 💍', 'I already bought you a winter coat. Size big!'], you: [
        ["I could never afford to get there.", 'Do not worry for money, my heart.'],
        ["I don't have any papers for Russia.", 'Do not worry for papers, my heart.'],
      ] },
      { her: ['My friend from university works for an agency. She does ticket, visa, and a job for you. She is a good person.', '[ticket]', 'I meet you in Moscow. I will stand at arrivals with your coat and flowers 🌸'], you: [
        ["Yes. I'm coming home to you. ❤️"],
        ['Can I have some time?', 'The dog is still at the door, {name} 💔', 'My friend can hold the ticket only until tonight.'],
      ] },
    ],
    after: ['YES!!! 😭❤️ The dog is barking, he knows!', 'Dress warm, my husband 💍'],
  },
];

export const matchOf = (id) => MATCHES.find((m) => m.id === id) || MATCHES[0];

// Where the player's cities are, for the "km away" line on each card.
const CITY_AT = { ng: [6.52, 3.38], gh: [5.6, -0.19], ke: [-1.29, 36.82], zw: [-17.83, 31.05], sn: [14.72, -17.47], cm: [4.05, 9.77], ug: [0.35, 32.58] };

/** Distance from the player's home city to hers, in whole km. */
export function kmAway(homeId, m) {
  const r = Math.PI / 180, [la1, lo1] = CITY_AT[homeId] || CITY_AT.ng, [la2, lo2] = m.at;
  const a = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(a)));
}
