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
  whip: {
    chirpy: ["The bike was still spinning when you landed! Start the tailwhip earlier!", "Ooh, so close! Finish the whip before the ground shows up!"],
    smart: ["A tailwhip takes half a second. Press T right after takeoff so it's done before you land.", "Big ramps give more air time — that's where whips and flips fit."],
    cocky: ["You whipped the bike, the bike whipped you back.", "Tailwhip? More like tail-WHOOPS."],
    hilarious: ["The bike went round and round, and so did you. Mostly into the road.", "Monke landed. Bike was facing the wrong way. Bike is now a pretzel."],
  },
  bar: {
    chirpy: ["The bars were still spinning when you landed! Spin them right after takeoff!", "So close! Catch the bars before the ground shows up!"],
    smart: ["A barspin takes about a third of a second. Press B early so your hands are back on before you land.", "Barspins fit on small jumps too, but only if you start them right away."],
    cocky: ["You spun the bars. The bars spun you.", "Barspin? More like bar-SPLAT."],
    hilarious: ["Monke reached for the handlebars. The handlebars were busy.", "Landed with no hands and a spinning steering wheel. Bold strategy."],
  },
  kickflip: {
    chirpy: ["The board was still flipping when you landed! Press T right after takeoff!", "So close! Let the board finish flipping before your feet come down!"],
    smart: ["A kickflip takes half a second. Pop it early so the board is grip-side up when you land.", "Bigger air means more time for the board to spin all the way round."],
    cocky: ["You flipped the board, the board flipped you.", "Kickflip? More like kick-FLOP."],
    hilarious: ["The board landed upside down. So did the monke.", "Monke stuck the landing — on the wheels' side. Of the board. Upside down."],
  },
  loopland: {
    chirpy: ["Too much flip! Let go of ↑ a little sooner!", "You almost went round twice! Ease off the spin!"],
    smart: ["Let go of the lean before the bike comes all the way round — it keeps spinning on its own.", "Over-rotated. Release ↑ when the wheels point at the ground."],
    cocky: ["One and a half flips. Nobody asked for the half.", "You flipped so hard you forgot to stop."],
    hilarious: ["Monke invented the 540 backflip. Monke did not invent landing it.", "The bike landed on its back wheel. Then its seat. Then its pride."],
  },
  noseland: {
    chirpy: ["Nose first! Lean back a little before you land!", "Front wheel dove in! Keep the bike flat in the air."],
    smart: ["Land with the wheels matching the slope. Hold ↑ a bit if the nose drops.", "Under-rotated. Hold the flip a little longer."],
    cocky: ["Front flip? No. Face flip.", "You stuck the landing. With your face."],
    hilarious: ["The bike tried to dig for treasure. Found the street.", "Monke landed like a lawn dart. A banana lawn dart."],
  },
  smash: {
    chirpy: ["That was a BIG drop! Land on a slope, not flat ground!", "Ouch, flat landing! Aim for the landing ramp!"],
    smart: ["Too much speed straight down. Ramps going down soften the landing.", "Your suspension called. It quit."],
    cocky: ["You hit the ground like it owed you bananas.", "Flat landings are for pancakes."],
    hilarious: ["The street has a monke-shaped dent now.", "Monke went splat. Like a dropped banana. A loud one."],
  },
  handsoff: {
    chirpy: ["Hands back on the bars before you land, silly!", "Let go of the trick key before touchdown!"],
    smart: ["No-hands, Superman and Tail Grab need your hands back on the bars to land.", "Release the trick before the wheels touch."],
    cocky: ["Landing with no hands. Bold. Wrong, but bold.", "Who needs handlebars? You, apparently."],
    hilarious: ["Monke was still waving at the crowd when the ground arrived.", "Hands up! Like you're on a roller coaster! That crashed!"],
  },
  busted: {
    chirpy: ["The police caught up! Keep the gas on and don't brake!", "Busted! Next time take the little ramps flat out."],
    smart: ["The patrol car closes whenever you lose speed. Gas down, no braking, no wobbling.", "They drive 80% of your top speed. Any slowdown and the gap is gone."],
    cocky: ["You can't outrun the law with the brakes on.", "Pulled over. License and banana, please."],
    hilarious: ["Officer Gorilla would like a word about the wheelie.", "Busted! The siren was very loud. You heard it. You just didn't listen."],
  },
  toxic: {
    chirpy: ["You came up short! Keep the gas on all the way to the ramp!", "Splash! Hold full speed through the boost strip and don't let off."],
    smart: ["That pit needs more speed at the lip. Hit the boost strip flat out and keep the gas down.", "You were still on the gas? Wide pits need every mph. Don't brake before the ramp."],
    cocky: ["The toxic waste says thanks for dropping by.", "You jumped into the glowing green stuff. On purpose, I hope."],
    hilarious: ["Monke is now slightly radioactive. Mostly smells like bananas.", "Glowing green is not a good paint job for a monke."],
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

export const CRASH_TITLE = { loop: "LOOPED OUT!", endo: "OVER THE BARS!", whip: "TAILWHIP FAIL!", kickflip: "KICKFLIP FAIL!", bar: "BARSPIN FAIL!", loopland: "OVER-ROTATED!", noseland: "NOSE DIVE!", smash: "SPLAT!", handsoff: "NO HANDS, NO LANDING!", bail: "BAIL!", toxic: "TOXIC SPLASH!", busted: "BUSTED!" };
