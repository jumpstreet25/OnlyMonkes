import { appGroupIds } from "@/lib/appGroups";

test("Main, Trades and Genesis are all app groups; blanks are skipped", () => {
  const ids = appGroupIds({ globalGroupId: "main", botChannels: { trades: "tr" }, genesisGroupId: "gen" }, { globalGroupId: "" }, null);
  expect([...ids].sort()).toEqual(["gen", "main", "tr"]);
});
