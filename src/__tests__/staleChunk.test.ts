import { runInNewContext } from "vm";
import { isBuildChunk, STALE_CHUNK_JS } from "../../scripts/web/site-router";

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
