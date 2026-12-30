let mockScan: () => Promise<any>;
let mockAuthority = "";
jest.mock("@solana/web3.js", () => ({
  PublicKey: function (this: any, k: string) { this.k = k; },
  Connection: function (this: any) {
    this.getParsedTokenAccountsByOwner = () => mockScan();
    this.getMultipleParsedAccounts = async (k: unknown[]) => ({ value: k.map(() => ({ data: { parsed: { info: { mintAuthority: mockAuthority } } } })) });
  },
}));
jest.mock("@solana/spl-token", () => ({ TOKEN_2022_PROGRAM_ID: "t22" }));
jest.mock("@/lib/constants", () => ({ HELIUS_RPC_URL: "https://rpc.test" }));

import { hasSeekerGenesisToken } from "@/lib/seekerGenesisToken";

const AUTH = "GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4";
const reply = (body: unknown) => { global.fetch = jest.fn(async () => ({ json: async () => body })) as any; };
beforeEach(() => { mockAuthority = AUTH; reply({}); });

it("uses the token accounts while the call exists", async () => {
  mockScan = async () => ({ value: [{ account: { data: { parsed: { info: { mint: "M" } } } } }] });
  expect(await hasSeekerGenesisToken("a")).toBe(true);
  expect(global.fetch).not.toHaveBeenCalled();
});
it("falls back to the indexer, still checking the mint on chain", async () => {
  mockScan = async () => { throw new Error("Method not found"); };
  reply({ result: { items: [{ id: "M", mint_extensions: { token_group_member: {} } }, { id: "plain" }] } });
  expect(await hasSeekerGenesisToken("b")).toBe(true);
  mockAuthority = "someone else";
  expect(await hasSeekerGenesisToken("c")).toBe(false);
});
it("an outage is not remembered as 'no token'", async () => {
  mockScan = async () => { throw new Error("down"); };
  expect(await hasSeekerGenesisToken("d")).toBe(false);
  mockScan = async () => ({ value: [{ account: { data: { parsed: { info: { mint: "M" } } } } }] });
  expect(await hasSeekerGenesisToken("d")).toBe(true);
});
