/**
 * The Avatar Room 3D stage, bundled (3.1). The phone used to load https://onlymonkes.app/viewer/room
 * plus three.js from jsDelivr — dead on networks that block the young domain and offline. Now
 * room.html, the viewer modules it imports (ROOM_MODULES: the cartoon monke since 2026-12-17)
 * and three.js 0.185.1 (module + core) ship as assets (assets/viewer/, copied from web-app
 * public/viewer by scripts/viewer/sync-room-stage.sh — run it after a viewer change, then OTA).
 *
 * The page's import map pointed at the CDN; here it's rewritten to blob: URLs built from the
 * bundled sources before the page's module script runs. three.module imports
 * "./three.core.min.js" relatively, which can't resolve from a blob, so that one specifier is
 * renamed to an import-map entry. Monke art still loads from Arweave (a room is online anyway).
 */
import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";

let _html: Promise<string> | null = null;

async function readAsset(mod: number): Promise<string> {
  const a = Asset.fromModule(mod);
  await a.downloadAsync();
  return FileSystem.readAsStringAsync(a.localUri ?? a.uri);
}

/** A JS string literal that's safe inside an inline <script>. */
const lit = (s: string) => JSON.stringify(s).replace(/<\//g, "<\\/");

/** The stage's own modules, by the specifier the pages import them with ("/viewer/<name>.js"). */
export const ROOM_MODULES = [
  "monkeModel", "monkeImage", "blockShape", "toonFor", "monkeToon", "monkeToonTraits", "monkeToonWave2",
  "monke-traits", "box-looks", "box-outfits",
] as const;
export type RoomModules = Record<(typeof ROOM_MODULES)[number], string>;

/** The page's own origin (MonkeRoomStage BUNDLED_BASE): its import-map keys resolve against it. */
const ORIGIN = "https://onlymonkes.app";

/** Inside a blob: module "/viewer/x.js" can't resolve (no hierarchical base), so module sources
 *  name each other by full URL; the import map ("/viewer/x.js" → that same URL) maps both. */
const absImports = (src: string) => src.replace(/((?:from|import)\s*["'])\/viewer\//g, `$1${ORIGIN}/viewer/`);

/** Pure: room.html with its CDN import map replaced by bundled blob modules. */
export function inlineRoomStage(room: string, threeModule: string, threeCore: string, modules: RoomModules): string {
  const mod = threeModule.replace(/from\s*"\.\/three\.core\.min\.js"/g, 'from"three-core"');
  if (mod === threeModule) throw new Error("three.module no longer imports ./three.core.min.js — re-check the bundle");
  const boot =
    "<script>(function(){" +
    "function u(s){return URL.createObjectURL(new Blob([s],{type:'text/javascript'}))}" +
    `var core=u(${lit(threeCore)});var three=u(${lit(mod)});var m={};` +
    ROOM_MODULES.map((n) => `m[${lit(`/viewer/${n}.js`)}]=u(${lit(absImports(modules[n]))});`).join("") +
    "m['three-core']=core;m['three']=three;" +
    "document.write('<script type=\"importmap\">'+JSON.stringify({imports:m})+'<\\/script>');" +
    "})();</script>";
  const out = room.replace(/<script type="importmap">[\s\S]*?<\/script>/, () => boot);
  if (out === room) throw new Error("room.html has no import map to replace");
  return out;
}

/** The self-contained stage page (built once per app run). */
export function bundledRoomStageHtml(): Promise<string> {
  if (!_html) {
    // Metro needs each require() spelled out.
    const files: Record<(typeof ROOM_MODULES)[number], number> = {
      monkeModel: require("../../assets/viewer/monkeModel.js.txt"),
      monkeImage: require("../../assets/viewer/monkeImage.js.txt"),
      blockShape: require("../../assets/viewer/blockShape.js.txt"),
      toonFor: require("../../assets/viewer/toonFor.js.txt"),
      monkeToon: require("../../assets/viewer/monkeToon.js.txt"),
      monkeToonTraits: require("../../assets/viewer/monkeToonTraits.js.txt"),
      monkeToonWave2: require("../../assets/viewer/monkeToonWave2.js.txt"),
      "monke-traits": require("../../assets/viewer/monke-traits.js.txt"),
      "box-looks": require("../../assets/viewer/box-looks.js.txt"),
      "box-outfits": require("../../assets/viewer/box-outfits.js.txt"),
    };
    _html = Promise.all([
      readAsset(require("../../assets/viewer/room.html")),
      readAsset(require("../../assets/viewer/three.module.min.js.txt")),
      readAsset(require("../../assets/viewer/three.core.min.js.txt")),
      Promise.all(ROOM_MODULES.map((n) => readAsset(files[n]))),
    ]).then(([room, three, core, srcs]) =>
      inlineRoomStage(room, three, core, Object.fromEntries(ROOM_MODULES.map((n, i) => [n, srcs[i]])) as RoomModules));
    _html.catch(() => { _html = null; });
  }
  return _html;
}
