jest.mock("expo-asset", () => ({ Asset: { fromModule: jest.fn() } }));
jest.mock("expo-file-system/legacy", () => ({ readAsStringAsync: jest.fn() }));
import { readFileSync } from "fs";
import { join } from "path";
import { inlineRoomStage, ROOM_MODULES, type RoomModules } from "@/lib/roomStageHtml";

const A = (f: string) => readFileSync(join(__dirname, "../../assets/viewer", f), "utf8");

describe("inlineRoomStage (bundled 3D stage)", () => {
  const room = A("room.html");
  const mods = Object.fromEntries(ROOM_MODULES.map((n) => [n, A(`${n}.js.txt`)])) as RoomModules;
  const html = inlineRoomStage(room, A("three.module.min.js.txt"), A("three.core.min.js.txt"), mods);

  it("bundles every /viewer module the stage imports (no import left for the network)", () => {
    const srcs = [room, ...Object.values(mods)];
    const wanted = new Set(srcs.flatMap((t) => [...t.matchAll(/(?:from|import)\s*["'](\/viewer\/[^"']+)["']/g)].map((m) => m[1])));
    const have = new Set(ROOM_MODULES.map((n) => `/viewer/${n}.js`));
    expect([...wanted].filter((w) => !have.has(w))).toEqual([]);
  });
  it("bundled modules import each other by full URL (a blob: module can't resolve \"/viewer/x.js\")", () => {
    const boot = html.slice(0, html.indexOf('<script type="module">'));
    expect(boot).not.toMatch(/(from|import)\s*\\?["']\/viewer\//);
    expect(boot).toContain("https://onlymonkes.app/viewer/blockShape.js");
  });

  it("drops the CDN import map and nothing else loads from jsDelivr", () => {
    expect(room).toContain("cdn.jsdelivr.net");
    expect(html).not.toContain("cdn.jsdelivr.net/npm/three");
    expect(html).toContain("document.write('<script type=\"importmap\">'");
  });
  it("renames three.module's relative core import to the import-map entry", () => {
    expect(html).not.toContain('from"./three.core.min.js"');
    expect(html).toContain('from\\"three-core\\"');
  });
  it("keeps the page's own module script after the boot script, and no source can close the inline script", () => {
    const boot = html.indexOf("URL.createObjectURL");
    expect(boot).toBeGreaterThan(0);
    expect(html.indexOf('<script type="module">')).toBeGreaterThan(boot);
    const bootScript = html.slice(html.lastIndexOf("<script>", boot), html.indexOf("</script>", boot));
    expect(bootScript).not.toMatch(/<\/script/i);
  });
});
