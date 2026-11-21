import { createSign, createVerify, generateKeyPairSync } from "crypto";
import { manifestResponseParts, parseManifestRequest } from "../src/manifest";

const h = (o: Record<string, string>) => new Headers(o);

describe("update server manifest", () => {
  test("reads platform, runtime and channel; rejects junk", () => {
    expect(parseManifestRequest(h({ "expo-platform": "android", "expo-runtime-version": "3.5", "expo-channel-name": "production" })))
      .toEqual({ runtime: "3.5", channel: "production" });
    expect(parseManifestRequest(h({ "expo-platform": "android", "expo-runtime-version": "3.5" }))).toEqual({ runtime: "3.5", channel: "production" });
    expect(parseManifestRequest(h({ "expo-platform": "ios", "expo-runtime-version": "3.5" }))).toHaveProperty("error");
    expect(parseManifestRequest(h({ "expo-platform": "android", "expo-runtime-version": "../x" }))).toHaveProperty("error");
    expect(parseManifestRequest(h({ "expo-platform": "android", "expo-runtime-version": "3.5", "expo-channel-name": "a/b" }))).toHaveProperty("error");
  });

  test("serves the stored manifest byte for byte, so the phone's signature check passes", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const manifest = JSON.stringify({ id: "0b6c8d0e-1111-4222-8333-944455556666", runtimeVersion: "3.5", launchAsset: { hash: "x" } });
    const signature = createSign("RSA-SHA256").update(manifest).sign(privateKey, "base64");
    const { body, contentType } = manifestResponseParts({ body: manifest, signature }, "B");
    expect(contentType).toBe("multipart/mixed; boundary=B");
    const [head, rest] = body.split("\r\n\r\n");
    const part = rest.slice(0, rest.lastIndexOf("\r\n--B--"));
    expect(part).toBe(manifest);
    const sig = /expo-signature: sig="([^"]+)", keyid="main"/.exec(head)?.[1] ?? "";
    expect(createVerify("RSA-SHA256").update(part).verify(publicKey, sig, "base64")).toBe(true);
  });

  test("refuses a stored signature that isn't base64 (no header injection)", () => {
    expect(() => manifestResponseParts({ body: "{}", signature: 'x"\r\nevil: 1' })).toThrow();
  });
});
