jest.mock("sonner-native", () => ({ toast: Object.assign(jest.fn(), { loading: jest.fn(() => 1), success: jest.fn(), error: jest.fn() }) }));
jest.mock("@/lib/i18n", () => ({ __esModule: true, default: { t: (k: string) => k } }));
jest.mock("@/lib/trading/botActions", () => ({ sendBotCommand: jest.fn(async () => {}) }));

import { quickTradeText, parseQuickResult, quickTrade, handleQuickTradeResult } from "@/lib/trading/quickTrade";
import { sendBotCommand } from "@/lib/trading/botActions";
import { toast } from "sonner-native";

const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

describe("quickTrade", () => {
  it("builds the hidden order the bot parses", () => {
    expect(quickTradeText({ side: "buy", mint: MINT, sol: 0.1, symbol: "BONK" }, "qabc123", 0.25))
      .toBe(`QUICK_TRADE:{"id":"qabc123","side":"buy","mint":"${MINT}","sol":0.1,"cap":0.25}`);
    expect(quickTradeText({ side: "sell", mint: MINT, pct: 50, symbol: "BONK" }, "qabc123", 0.25))
      .toBe(`QUICK_TRADE:{"id":"qabc123","side":"sell","mint":"${MINT}","pct":50,"cap":0.25}`);
  });

  it("parses results and refuses junk", () => {
    expect(parseQuickResult(`QUICK_TRADE_RESULT:{"id":"q1","ok":true,"side":"buy","mint":"${MINT}","symbol":"BONK","sol":0.1}`))
      .toMatchObject({ id: "q1", ok: true, side: "buy", symbol: "BONK", sol: 0.1 });
    expect(parseQuickResult(`QUICK_TRADE_RESULT:{"id":"q1","ok":"yes","side":"buy","mint":"x"}`)).toBeNull();
    expect(parseQuickResult("QUICK_TRADE_RESULT:{bad")).toBeNull();
    expect(parseQuickResult("PORTFOLIO_RESPONSE:{}")).toBeNull();
  });

  it("sends an order, then a matching result settles its toast", async () => {
    const done = jest.fn();
    await quickTrade({ side: "buy", mint: MINT, sol: 0.1, symbol: "BONK" }, 0.25, done);
    const sent = (sendBotCommand as jest.Mock).mock.calls[0][0] as string;
    const id = JSON.parse(sent.slice("QUICK_TRADE:".length)).id;
    expect(handleQuickTradeResult(`QUICK_TRADE_RESULT:{"id":"other","ok":true,"side":"buy","mint":"${MINT}"}`)).toBe(true);
    expect(done).not.toHaveBeenCalled();
    expect(handleQuickTradeResult(`QUICK_TRADE_RESULT:{"id":"${id}","ok":true,"side":"buy","mint":"${MINT}","symbol":"BONK","sol":0.1,"tokens":1234}`)).toBe(true);
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
    expect(toast.success).toHaveBeenCalled();
  });

  it("never sends a buy over 5 SOL", async () => {
    (sendBotCommand as jest.Mock).mockClear();
    await quickTrade({ side: "buy", mint: MINT, sol: 6, symbol: "X" }, 5);
    expect(sendBotCommand).not.toHaveBeenCalled();
  });
});

it("ignores a second tap while the first is still waiting", async () => {
  (sendBotCommand as jest.Mock).mockClear();
  const mint = "So11111111111111111111111111111111111111112";
  await quickTrade({ side: "buy", mint, sol: 0.1, symbol: "A" }, 0.25);
  await quickTrade({ side: "buy", mint, sol: 0.1, symbol: "A" }, 0.25);
  expect(sendBotCommand).toHaveBeenCalledTimes(1);
  handleQuickTradeResult(`QUICK_TRADE_RESULT:${JSON.stringify({ id: JSON.parse((sendBotCommand as jest.Mock).mock.calls[0][0].slice(12)).id, ok: true, side: "buy", mint })}`);
});
