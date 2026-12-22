// Writes the Metaplex metadata JSON for the MonkeCaves finish / tracer items next to their images.
// Usage: node scripts/web/cnft-art/metadata.mjs [outDir]   (then upload <sku>.png + <sku>.json to R2 onlymonkes-media caves/items/)
import fs from "fs";
import path from "path";
const out = path.resolve(process.argv[2] || "cnft-art-out");
const base = "https://media.onlymonkes.app/caves/items";
const ITEMS = {
  finish_chrome: ["MonkeCaves Chrome Finish", "Chrome finish: a mirror-bright coat for your gun in MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "Gun finish", "Chrome"],
  finish_gold: ["MonkeCaves Gold Finish", "Gold finish: a solid-gold coat for your gun in MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "Gun finish", "Gold"],
  finish_holo: ["MonkeCaves Holo Finish", "Holo finish: a rainbow holographic coat for your gun in MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "Gun finish", "Holo"],
  finish_neon: ["MonkeCaves Neon Finish", "Neon finish: a dark gun with glowing neon edges in MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "Gun finish", "Neon"],
  finish_camo: ["MonkeCaves Camo Finish", "Camo finish: a jungle camouflage coat for your gun in MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "Gun finish", "Camo"],
  tracer_pack: ["MonkeCaves Tracer Colours", "Tracer colours: pick the colour of your shots from eight in MonkeCaves. Looks only, same damage. Soulbound to the wallet that bought it.", "Shot colours", "8 colours"],
};
fs.mkdirSync(out, { recursive: true });
for (const [sku, [name, description, type, look]] of Object.entries(ITEMS)) {
  const image = `${base}/${sku}.png`;
  const json = {
    name, symbol: "MCAVE", description, image, external_url: "https://onlymonkes.app/viewer/caves-app/",
    attributes: [{ trait_type: "Game", value: "MonkeCaves" }, { trait_type: "Type", value: type }, { trait_type: "Look", value: look }, { trait_type: "Soulbound", value: "Yes" }],
    properties: { category: "image", files: [{ uri: image, type: "image/png" }] },
  };
  fs.writeFileSync(path.join(out, `${sku}.json`), JSON.stringify(json, null, 1) + "\n");
  console.log("wrote", sku + ".json");
}
