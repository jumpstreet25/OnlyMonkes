jest.mock("expo-file-system/legacy", () => ({}));
jest.mock("expo-sqlite", () => ({}));

import { judgeDmId } from "../lib/legacyDmRepair";

const A = "0a".repeat(32);
const B = "fb".repeat(32);

describe("judgeDmId (libxmtp parse_canonical_dm_id rules, libxmtp#4911)", () => {
  test("a canonical id is left alone", () => {
    expect(judgeDmId(`dm:${A}:${B}`)).toEqual({ kind: "ok" });
  });
  test("an unsorted pair is rewritten sorted", () => {
    expect(judgeDmId(`dm:${B}:${A}`)).toEqual({ kind: "fix", canonical: `dm:${A}:${B}` });
  });
  test("uppercase hex is rewritten lowercase", () => {
    expect(judgeDmId(`dm:${A.toUpperCase()}:${B}`)).toEqual({ kind: "fix", canonical: `dm:${A}:${B}` });
  });
  test("a DM with yourself can't be repaired and is left out", () => {
    expect(judgeDmId(`dm:${A}:${A}`)).toEqual({ kind: "drop", reason: "self" });
    expect(judgeDmId(`dm:${A}:${A.toUpperCase()}`)).toEqual({ kind: "drop", reason: "self" });
  });
  test("missing or malformed ids are left out", () => {
    for (const bad of [null, "", `dm:${A}`, `dm:${A}:${B}:${A}`, `xx:${A}:${B}`, `dm:${A}:abc`, `dm:${A.slice(2)}:${B}`]) {
      expect(judgeDmId(bad)).toEqual({ kind: "drop", reason: "malformed" });
    }
  });
});
