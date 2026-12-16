// StuntMonke: what Monke says when you crash (2026-12-16, Ashman: "chirpy, smart, cocky and
// hilarious, depending on the way you crashed"). Kid-friendly roasts only.
//
// pickLine(kind, { speed, lost }) → { mood, text }. kind: loop | endo | bail.

const LINES = {
  loop: {
    chirpy: [
      "Wheee— oh. That was the sky. Then the ground. Then the sky again!",
      "You looped out! Your tail touched the road. Try a little less gas, buddy!",
      "So close to the moon! Next time ease off before the needle goes red.",
    ],
    smart: [
      "Past the balance point, gravity stops helping. Tap the brake to bring the front down.",
      "Fun fact: a wheelie is a lever. You pulled it too hard. Science wins again.",
      "The red zone pays the most because it's where you flip. You found out why.",
    ],
    cocky: [
      "I've seen bananas ride better wheelies. And bananas don't have legs.",
      "Was that a backflip? No? Then why are you upside down?",
      "Bold move, flipping the bike with no ramp. Bold and wrong.",
    ],
    hilarious: [
      "Monke went to space. Monke came back. Bike stayed in space.",
      "That wasn't a wheelie, that was a monke launch. NASA is calling.",
      "Your bike just did a backflip without you. It's the better rider now.",
    ],
  },
  endo: {
    chirpy: [
      "Over the bars! Nice flying though — 10 out of 10 for air time!",
      "Whoops! The front brake is strong. Squeeze it, don't stomp it!",
      "You did a superman! Just… without the bike under you.",
    ],
    smart: [
      "Front brake at speed tips you forward. Ease off once the back wheel is up.",
      "Stoppies balance on the front wheel. Lean back to keep the back end down.",
      "Speed + front brake = flying monke. The math checks out.",
    ],
    cocky: [
      "Hands on the brake, face on the street. Classic beginner.",
      "The road called. It wanted a high five. With your face.",
      "Even my grandma can stoppie. She's a banana.",
    ],
    hilarious: [
      "Monke tried to stop. Monke stopped. Monke did not stop. Monke kept going.",
      "You went over the handlebars so fast the bike is still asking where you went.",
      "Breaking news: local monke discovers flying, forgets landing.",
    ],
  },
  bail: {
    chirpy: ["Little tip-over! Hop back on!", "Oopsie! Dust off and go again!", "Slow-mo bail! You're fine!"],
    smart: ["Slow crash, no damage. More speed makes the wheelie steadier.", "Low speed, low risk. Good place to practise."],
    cocky: ["Did you just fall over standing still?", "That was the slowest crash in monke history."],
    hilarious: ["The bike got tired and lay down. Respect.", "Monke took a nap. On the street. Mid-wheelie."],
  },
};

const MOODS = ["chirpy", "smart", "cocky", "hilarious"];
let last = "";

export function pickLine(kind, { speed = 0, lost = 0 } = {}) {
  const set = LINES[kind] || LINES.loop;
  // a big fast crash leans funny/cocky; a slow one leans helpful
  const weights = speed > 9 ? [1, 1, 2, 3] : speed > 5 ? [1, 2, 2, 2] : [2, 3, 1, 1];
  let pick = Math.random() * weights.reduce((a, b) => a + b, 0), mood = MOODS[0];
  for (let i = 0; i < MOODS.length; i++) { pick -= weights[i]; if (pick <= 0) { mood = MOODS[i]; break; } }
  const list = set[mood] || set.chirpy;
  let text = list[Math.floor(Math.random() * list.length)];
  if (text === last && list.length > 1) text = list[(list.indexOf(text) + 1) % list.length];
  last = text;
  if (lost >= 100 && kind !== "bail" && Math.random() < 0.5) text += ` (You dropped ${lost} BananaPoints!)`;
  return { mood, text };
}

export const CRASH_TITLE = { loop: "LOOPED OUT!", endo: "OVER THE BARS!", bail: "BAIL!" };
