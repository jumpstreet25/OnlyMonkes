// Web only: browsers already have TextEncoder/TextDecoder, so global.ts doesn't need the
// 600 KB `text-encoding` polyfill (metro.config.js points that package here on web).
export const TextEncoder = globalThis.TextEncoder;
export const TextDecoder = globalThis.TextDecoder;
