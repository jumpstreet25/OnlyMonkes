import { isEnterToSend } from "@/lib/enterToSend";

describe("isEnterToSend", () => {
  it("sends on a plain Enter", () => {
    expect(isEnterToSend({ key: "Enter" })).toBe(true);
  });
  it("Shift+Enter is a new line, and so is any modifier combo", () => {
    expect(isEnterToSend({ key: "Enter", shiftKey: true })).toBe(false);
    expect(isEnterToSend({ key: "Enter", ctrlKey: true })).toBe(false);
    expect(isEnterToSend({ key: "Enter", metaKey: true })).toBe(false);
    expect(isEnterToSend({ key: "Enter", altKey: true })).toBe(false);
  });
  it("leaves IME composition alone (Enter confirms the candidate)", () => {
    expect(isEnterToSend({ key: "Enter", isComposing: true })).toBe(false);
    expect(isEnterToSend({ key: "Enter", keyCode: 229 })).toBe(false);
  });
  it("ignores every other key", () => {
    expect(isEnterToSend({ key: "a" })).toBe(false);
    expect(isEnterToSend({})).toBe(false);
  });
});
