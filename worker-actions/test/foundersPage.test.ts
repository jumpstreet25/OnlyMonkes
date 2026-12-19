/** @jest-environment node */
import { FOUNDERS_TOTAL, foundersLine, foundersStatusFrom, renderFounders } from "../src/site";

describe("/founders page", () => {
  test("status falls back to the pre-launch state", () => {
    expect(foundersStatusFrom(null)).toEqual({ total: 50, claimed: 0, open: false });
    expect(foundersStatusFrom("not json")).toEqual({ total: 50, claimed: 0, open: false });
    expect(foundersStatusFrom('{"claimed":"x","open":"yes"}')).toEqual({ total: 50, claimed: 0, open: false });
  });

  test("claimed is clamped to 0..50 and open must be true", () => {
    expect(foundersStatusFrom('{"claimed":12,"open":true}')).toEqual({ total: 50, claimed: 12, open: true });
    expect(foundersStatusFrom('{"claimed":999}').claimed).toBe(FOUNDERS_TOTAL);
    expect(foundersStatusFrom('{"claimed":-4}').claimed).toBe(0);
    expect(foundersStatusFrom('{"claimed":7.9}').claimed).toBe(7);
  });

  test("counter line for each phase", () => {
    expect(foundersLine({ total: 50, claimed: 0, open: false })).toBe("50 of 50 left · claims open when MonkeCaves launches on the dApp Store");
    expect(foundersLine({ total: 50, claimed: 10, open: true })).toBe("40 of 50 left · claim now in the MonkeCaves dApp");
    expect(foundersLine({ total: 50, claimed: 50, open: true })).toBe("All 50 claimed");
  });

  test("page shows the pack, the rules and the Tensor link", async () => {
    const res = renderFounders({ total: 50, claimed: 0, open: false });
    expect(res.headers.get("Content-Type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("Only <span>50</span> will ever exist");
    for (const s of ["Founders Monkegun", "Founders Gold, Chrome Peel and Jungle Camo", "3 tracers", "The biggest Banana Clip", "Golden Monkegun badge", "Founding Team", "One per wallet, one per monke"])
      expect(html).toContain(s);
    expect(html).toContain("6 more copies, marked <b>Founding Team</b>");
    expect(html).toContain("https://www.tensor.trade/trade/sagamonkes");
    expect(html).toContain('<link rel="canonical" href="https://onlymonkes.app/founders">');
    expect(html).not.toMatch(/investment opportunit|guaranteed/i);
  });
});
