// Phantom, Backpack, Solflare and any other Wallet Standard wallet show up in the website's wallet list, connect and sign the login message.
const registered: any[] = [];
jest.mock("@wallet-standard/app", () => ({ getWallets: () => ({ get: () => registered, on: () => () => {} }) }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));

import { listWallets, connectWallet, signMessageRaw, selectWallet, getSelectedWallet } from "../web/walletStandard";

const sig = Uint8Array.from({ length: 64 }, (_, i) => i);
const mk = (name: string, extra: Record<string, unknown> = {}) => ({
  name, chains: ["solana:mainnet"], accounts: [],
  features: {
    "standard:connect": { connect: async () => ({ accounts: [{ address: "W" + name }] }) },
    "solana:signMessage": { signMessage: async ({ message }: any) => [{ signedMessage: message, signature: sig }] },
    "solana:signTransaction": {}, ...extra,
  },
});

describe("website wallet list", () => {
  beforeAll(() => { registered.push(mk("Phantom"), mk("Backpack"), mk("Solflare"), mk("Half", { "solana:signMessage": undefined }), { ...mk("Other chain"), chains: ["ethereum:1"] }); });
  it("lists the Solana wallets that can connect and sign, and skips the rest", () => {
    expect(listWallets().map((w) => w.name).sort()).toEqual(["Backpack", "Phantom", "Solflare"]);
  });
  it("connects the chosen wallet and gets a 64-byte signature for the login message", async () => {
    selectWallet("Backpack");
    const w = await getSelectedWallet();
    const [acc] = await connectWallet(w, false);
    expect(acc.address).toBe("WBackpack");
    expect(await signMessageRaw(w, acc, new TextEncoder().encode("login"))).toHaveLength(64);
  });
});
