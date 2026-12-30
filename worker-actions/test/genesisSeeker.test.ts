let mockScan: () => Promise<any>;
let mockAuthority = "";
let mockOwner = "";
jest.mock("@solana/web3.js", () => ({
  PublicKey: function (this: any, k: string) { this.k = k; },
  Connection: function (this: any) {
    this.getParsedTokenAccountsByOwner = () => mockScan();
    this.getMultipleParsedAccounts = async (k: unknown[]) => ({ value: k.map(() => ({ owner: { equals: (o: string) => o === mockOwner }, data: { parsed: { info: { mintAuthority: mockAuthority } } } })) });
  },
}));
jest.mock("@solana/spl-token", () => ({ TOKEN_2022_PROGRAM_ID: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" }));
const mockDas = jest.fn();
jest.mock("../src/index", () => ({ rpcUrl: () => "https://rpc.test", verifyRpcUrl: () => "https://das.test", fetchWithTimeout: (...a: unknown[]) => mockDas(...a) }));

import { hasSeekerGenesisToken, groupMemberMints } from "../src/genesisVerify";
import { methodGone } from "../src/webRpc";

const W = "BzyaYyd7ew7SRqC1P9Q6z61ebfYmdXRFU6UfKjHzcQ2o";
const T22 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const AUTH = "GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4";
const env = {} as any;
const items = (list: unknown[]) => ({ ok: true, status: 200, json: async () => ({ result: { items: list } }) });
const sgt = { id: W, mint_extensions: { token_group_member: {} } };

beforeEach(() => { mockDas.mockReset(); mockAuthority = AUTH; mockOwner = T22; });

it("uses the token accounts while the call exists", async () => {
  mockScan = async () => ({ value: [{ account: { data: { parsed: { info: { mint: W } } } } }] });
  expect(await hasSeekerGenesisToken(W, env)).toBe(true);
  expect(mockDas).not.toHaveBeenCalled();
});

describe("once getTokenAccountsByOwner is gone", () => {
  beforeEach(() => { mockScan = async () => { throw new Error("Method not found"); }; });
  it("finds the token through the indexer", async () => {
    mockDas.mockResolvedValue(items([sgt]));
    expect(await hasSeekerGenesisToken(W, env)).toBe(true);
  });
  it("moves to the public RPC when the first indexer is down", async () => {
    mockDas.mockRejectedValueOnce(new Error("down")).mockResolvedValue(items([sgt]));
    expect(await hasSeekerGenesisToken(W, env)).toBe(true);
    expect(mockDas).toHaveBeenCalledTimes(2);
  });
  it("refuses look-alikes, empty wallets and total outages", async () => {
    mockDas.mockResolvedValue(items([sgt]));
    mockAuthority = W;
    expect(await hasSeekerGenesisToken(W, env)).toBe(false);
    mockAuthority = AUTH; mockOwner = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
    expect(await hasSeekerGenesisToken(W, env)).toBe(false);
    mockDas.mockResolvedValue(items([]));
    expect(await hasSeekerGenesisToken(W, env)).toBe(false);
    mockDas.mockRejectedValue(new Error("down"));
    expect(await hasSeekerGenesisToken(W, env)).toBe(false);
  });
});

it("groupMemberMints ignores plain and burnt NFTs", () => {
  expect(groupMemberMints([sgt, { id: "a" }, { ...sgt, burnt: true }, null])).toEqual([W]);
});

it("methodGone only matches a missing method", () => {
  expect(methodGone('{"jsonrpc":"2.0","error":{"code":-32601,"message":"Method not found"},"id":1}')).toBe(true);
  expect(methodGone('{"jsonrpc":"2.0","error":{"code":-32602,"message":"bad"},"id":1}')).toBe(false);
  expect(methodGone('{"jsonrpc":"2.0","result":{"value":[]},"id":1}')).toBe(false);
});
