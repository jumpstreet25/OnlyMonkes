// Writes the Metaplex metadata JSON for the MonkeCaves finish / tracer items next to their images.
// Usage: node scripts/web/cnft-art/metadata.mjs [outDir]   (then upload <sku>.png + <sku>.json to R2 onlymonkes-media caves/items/)
import fs from "fs";
import path from "path";
const out = path.resolve(process.argv[2] || "cnft-art-out");
const base = "https://media.onlymonkes.app/caves/items";
const ITEMS = {
  finish_chrome: ["MonkeCaves Chrome Finish", "Chrome finish: a mirror-bright coat for your gun in MonkeCaves, firing chrome shots. Looks only, same damage. Soulbound to the wallet that bought it.", "Gun finish", "Chrome"],
  finish_gold: ["MonkeCaves Gold Finish", "Gold finish: a solid-gold coat for your gun in MonkeCaves, firing golden shots. Looks only, same damage. Soulbound to the wallet that bought it.", "Gun finish", "Gold"],
  finish_holo: ["MonkeCaves Holo Finish", "Holo finish: a rainbow holographic coat for your gun in MonkeCaves, firing rainbow halo rings. Looks only, same damage. Soulbound to the wallet that bought it.", "Gun finish", "Holo"],
  finish_neon: ["MonkeCaves Neon Finish", "Neon finish: a dark gun with glowing neon edges in MonkeCaves, firing neon bolts. Looks only, same damage. Soulbound to the wallet that bought it.", "Gun finish", "Neon"],
  finish_camo: ["MonkeCaves Camo Finish", "Camo finish: a jungle camouflage coat for your gun in MonkeCaves, firing camo-coloured shots. Looks only, same damage. Soulbound to the wallet that bought it.", "Gun finish", "Camo"],
  tracer_pack: ["MonkeCaves Tracer Colours", "Tracer colours: pick the colour of your shots from eight (red, orange, yellow, green, cyan, blue, purple, pink) in MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "Shot colours", "8 colours"],
  gun_pistol: ["MonkeCaves Pistol Look", "Pistol look: wear the monke-banana pistol in MonkeCaves, whichever monke you are. Your monke's shots and the guns' damage stay the same. Looks only. Soulbound to the wallet that bought it.", "Gun look", "Pistol"],
  gun_rifle: ["MonkeCaves Rifle Look", "Rifle look: wear the banana-mag rifle in MonkeCaves, whichever monke you are. Your monke's shots and the guns' damage stay the same. Looks only. Soulbound to the wallet that bought it.", "Gun look", "Rifle"],
  gun_cannon: ["MonkeCaves Cannon Look", "Cannon look: wear the coconut cannon in MonkeCaves, whichever monke you are. Your monke's shots and the guns' damage stay the same. Looks only. Soulbound to the wallet that bought it.", "Gun look", "Cannon"],
  gun_staff: ["MonkeCaves Staff Look", "Staff look: wear a crowned staff with a glowing orb in MonkeCaves, whichever monke you are. Your monke's shots and the guns' damage stay the same. Looks only. Soulbound to the wallet that bought it.", "Gun look", "Staff"],
  gun_tube: ["MonkeCaves Tube Look", "Tube look: wear a shoulder launcher with a rocket nose in MonkeCaves, whichever monke you are. Your monke's shots and the guns' damage stay the same. Looks only. Soulbound to the wallet that bought it.", "Gun look", "Tube"],
  gun_blade: ["MonkeCaves Blade Look", "Blade look: wear a curved banana sabre in MonkeCaves, whichever monke you are. Your monke's shots and the guns' damage stay the same. Looks only. Soulbound to the wallet that bought it.", "Gun look", "Blade"],
  flash_pack: ["MonkeCaves Muzzle Flash Colours", "Muzzle flash colours: pick the colour of the flash at your gun from eight in MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "Muzzle flash", "8 colours"],
  spark_pack: ["MonkeCaves Impact Sparks", "Impact sparks: pick the colour of the sparks your shots throw off walls and foes in MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "Impact sparks", "6 colours"],
  kill_pack: ["MonkeCaves Kill Sounds", "Kill sounds: four sounds (coin, boing, chime, zap) for taking a foe down in MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "Kill sounds", "4 sounds"],
  cross_pack: ["MonkeCaves Crosshair Styles", "Crosshair styles: four crosshairs (dot, ring, diamond, chevron) for MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "Crosshair", "4 styles"],
  hud_pack: ["MonkeCaves HUD Frames", "HUD frames: four frames (jungle, gold, neon, chrome) for the bottom bar in MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "HUD frame", "4 frames"],
  bundle_jungle: ["MonkeCaves Jungle Set", "Jungle set: the camo gun finish, the tracer colours and the muzzle flash colours in MonkeCaves, together for less. Looks only, same damage. Soulbound to the wallet that bought it.", "Set", "Jungle"],
  bundle_neon: ["MonkeCaves Neon Set", "Neon set: the neon gun finish, impact sparks, crosshair styles and HUD frames in MonkeCaves, together for less. Looks only, same damage. Soulbound to the wallet that bought it.", "Set", "Neon"],
};
fs.mkdirSync(out, { recursive: true });
for (const [sku, [name, description, type, look]] of Object.entries(ITEMS)) {
  const pack = sku === "tracer_pack";
  const image = `${base}/${sku}.${pack ? "jpg" : "png"}`;
  // The pack is one image (a 3x3 sheet: eight colours around the fan) and also lists each colour's own square JPEG.
  const files = pack ? [{ uri: image, type: "image/jpeg" }, ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ uri: `${base}/tracer_${i}.jpg`, type: "image/jpeg" }))] : [{ uri: image, type: "image/png" }];
  const json = {
    name, symbol: "MCAVE", description, image, external_url: "https://onlymonkes.app/viewer/caves-app/",
    attributes: [{ trait_type: "Game", value: "MonkeCaves" }, { trait_type: "Type", value: type }, { trait_type: "Look", value: look }, { trait_type: "Soulbound", value: "Yes" }],
    properties: { category: "image", files },
  };
  fs.writeFileSync(path.join(out, `${sku}.json`), JSON.stringify(json, null, 1) + "\n");
  console.log("wrote", sku + ".json");
}
