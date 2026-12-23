// A wallet the browser announces but the list leaves out is reported with a reason, so a "missing Phantom" explains itself.
const registered: any[] = [];
jest.mock("@wallet-standard/app", () => ({ getWallets: () => ({ get: () => registered, on: () => () => {} }) }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn() }));
import { listWallets, skippedWallets } from "../web/walletStandard";

const base = { chains: ["solana:mainnet"], accounts: [] };
const feat = { "standard:connect": {}, "solana:signMessage": {}, "solana:signTransaction": {} };
describe("skippedWallets", () => {
  beforeAll(() => {
    registered.push(
      { ...base, name: "Phantom", features: feat },
      { ...base, name: "NoSign", features: { "standard:connect": {}, "solana:signTransaction": {} } },
      { ...base, name: "NoTx", features: { "standard:connect": {}, "solana:signMessage": {} } },
      { ...base, name: "Eth", chains: ["ethereum:1"], features: feat },
    );
  });
  it("lists the usable wallet and explains each skipped one", () => {
    expect(listWallets().map((w) => w.name)).toEqual(["Phantom"]);
    const s = Object.fromEntries(skippedWallets().map((x) => [x.name, x.reason]));
    expect(s).toEqual({ NoSign: "it can't sign the login message", NoTx: "it can't sign transactions", Eth: "it is not a Solana mainnet wallet" });
  });
});
