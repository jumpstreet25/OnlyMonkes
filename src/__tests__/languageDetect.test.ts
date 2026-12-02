jest.mock("@/lib/i18n", () => ({}));
import { suggestLanguage } from "@/lib/languageDetect";

describe("suggestLanguage", () => {
  test("Spanish for Spanish-speaking countries, whatever the phone language", () => {
    expect(suggestLanguage("es_MX")).toBe("es");
    expect(suggestLanguage("en-AR")).toBe("es");
    expect(suggestLanguage("es-ES")).toBe("es");
    expect(suggestLanguage("zh-Hans-CO")).toBe("es");
  });
  test("Spanish when the phone itself is set to Spanish", () => {
    expect(suggestLanguage("es-US")).toBe("es");
    expect(suggestLanguage("es")).toBe("es");
  });
  test("English everywhere else", () => {
    expect(suggestLanguage("en_US")).toBe("en");
    expect(suggestLanguage("pt-BR")).toBe("en");
    expect(suggestLanguage("")).toBe("en");
  });
});
