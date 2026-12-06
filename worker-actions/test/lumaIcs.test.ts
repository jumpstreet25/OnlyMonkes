import { parseLumaIcs } from "../src/lumaEvents";

jest.mock("../src/index", () => ({}));

const ev = (o: Record<string, string>) =>
  ["BEGIN:VEVENT", ...Object.entries(o).map(([k, v]) => `${k}:${v}`), "END:VEVENT"].join("\r\n");
const cal = (...evs: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...evs, "END:VCALENDAR"].join("\r\n");
const NOW = Date.parse("2026-12-06T18:00:00Z");

describe("Lu.ma calendar feed (2026-12-06)", () => {
  it("keeps upcoming events with their map position, host and page", () => {
    const got = parseLumaIcs(cal(
      ev({
        DTSTART: "20261207T053000Z", DTEND: "20261207T083000Z",
        'ORGANIZER;CN="Superteam Middle East"': "MAILTO:calendar-invite@lu.ma",
        UID: "evt-w3iE1ZeeFBWQUCH@events.lu.ma", SUMMARY: "Solana Padel Match",
        DESCRIPTION: "Get up-to-date information at: https://luma.com/SolanaPadelMatchSuperweek\\n\\nAddress:\\nCheck event page for more details.\\n\\nHosted by Superteam Middle East",
        LOCATION: "https://luma.com/event/evt-w3iE1ZeeFBWQUCH", GEO: "25.11822238915138;55.20844709404355",
      }),
      ev({ DTSTART: "20230203T150000Z", DTEND: "20230203T160000Z", SUMMARY: "Old call", UID: "evt-old@events.lu.ma" }),
      ev({ DTSTART: "20261211T090000Z", DTEND: "20261211T170000Z", SUMMARY: "Coworking Fridays Belgrade", UID: "evt-b@events.lu.ma",
        LOCATION: "AI Hub Belgrade by Startit\\, Savska 5\\, Belgrade", GEO: "44.80;20.46" }),
    ), "superteam", NOW);
    expect(got.map((e) => e.name)).toEqual(["Solana Padel Match", "Coworking Fridays Belgrade"]);
    expect(got[0]).toMatchObject({ id: "evt-w3iE1ZeeFBWQUCH", startAt: "2026-12-07T05:30:00Z", location: "Superteam Middle East", url: "https://luma.com/SolanaPadelMatchSuperweek", lat: 25.11822238915138, lng: 55.20844709404355 });
    expect(got[1].location).toBe("AI Hub Belgrade by Startit, Savska 5, Belgrade");
  });

  it("keeps an event that is on now, drops far-future and cancelled ones, folds long lines", () => {
    const got = parseLumaIcs(cal(
      ev({ DTSTART: "20261206T120000Z", DTEND: "20261206T200000Z", SUMMARY: "On now", UID: "evt-now@x" }),
      ev({ DTSTART: "20271201T120000Z", DTEND: "20271201T200000Z", SUMMARY: "Next year", UID: "evt-far@x" }),
      ev({ DTSTART: "20261208T120000Z", DTEND: "20261208T200000Z", SUMMARY: "Off", STATUS: "CANCELLED", UID: "evt-c@x" }),
      "BEGIN:VEVENT\r\nDTSTART:20261209T120000Z\r\nSUMMARY:Solana Afternoon\r\n  Soirée\r\nUID:evt-f@x\r\nEND:VEVENT",
    ), "solana", NOW);
    expect(got.map((e) => e.name)).toEqual(["On now", "Solana Afternoon Soirée"]);
    expect(got[1].lat).toBeUndefined();
  });
});
