import { runInNewContext } from "vm";
import { isBuildChunk, isBuildFolderAsset, STALE_CHUNK_JS } from "../../scripts/web/site-router";
import { isStaleBuildError } from "../lib/staleBuild";

describe("immutable build folder", () => {
  it("covers only the per-deploy folder", () => {
    expect(isBuildFolderAsset("/_expo/static/js/e955011-1797890418/entry-e6b59de1ce90f88ba1e97e135402a4f3.js")).toBe(true);
    expect(isBuildFolderAsset("/_expo/static/js/web/entry-abc.js")).toBe(false);
    expect(isBuildFolderAsset("/_expo/static/js/e955011-1797890418/../web/x.js")).toBe(false);
    expect(isBuildFolderAsset("/_expo/static/css/web-1.css")).toBe(false);
  });
});

describe("stale build chunks", () => {
  it("matches only JS in a build folder", () => {
    expect(isBuildChunk("/_expo/static/js/470ee97-1796492158/dms-0ba07dd111ee78ef8fef34a2f0d131c2.js")).toBe(true);
    expect(isBuildChunk("/_expo/static/js/470ee97-1796492158/trading-ffac60dae5bc2450d55166350e996f42.js")).toBe(true);
    expect(isBuildChunk("/_expo/static/css/web-1.css")).toBe(false);
    expect(isBuildChunk("/dms")).toBe(false);
    expect(isBuildChunk("/_expo/static/js/a/../b.js")).toBe(false);
  });
  it("reloads at most once a minute", () => {
    const store: Record<string, string> = {};
    let reloads = 0;
    const run = (now: number) => runInNewContext(STALE_CHUNK_JS, {
      sessionStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } },
      location: { reload: () => { reloads++; } },
      Date: { now: () => now },
      String,
    });
    run(1_000_000); run(1_030_000); run(1_070_000);
    expect(reloads).toBe(2);
  });
});

describe("a build that shows its own notice", () => {
  it("is told, not reloaded", () => {
    let reloads = 0;
    const events: string[] = [];
    const window: any = { __omStaleAware: 1, dispatchEvent: (e: { type: string }) => events.push(e.type) };
    runInNewContext(STALE_CHUNK_JS, { window, Event: class { constructor(public type: string) {} }, location: { reload: () => { reloads++; } } });
    expect([window.__omStale, events, reloads]).toEqual([1, ["om-stale-build"], 0]);
  });
  it("recognises the errors a missing file causes", () => {
    expect(isStaleBuildError("Loading module https://onlymonkes.app/_expo/static/js/x/dms-1.js failed.")).toBe(true);
    expect(isStaleBuildError('Requiring unknown module "1234".')).toBe(true);
    expect(isStaleBuildError("Cannot read properties of undefined")).toBe(false);
  });
});
