/**
 * The unsigned MonkeCaves payment transaction (kept apart from cavesShop.ts so the shop logic loads
 * without @solana/web3.js). Buyer pays the treasury, the quote's nonce rides along as a memo.
 */
import { PublicKey, SystemProgram, Transaction, TransactionInstruction } from "@solana/web3.js";
import { createTransferCheckedInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { CURRENCIES, TREASURY, type Currency } from "./cavesShop";

const MEMO_PROGRAM = new PublicKey("Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo");

/** Base64, ready for the wallet to sign and send. */
export function buildPaymentTx(p: { wallet: string; currency: Currency; amount: number; memo: string; blockhash: string }): string {
  const buyer = new PublicKey(p.wallet), treasury = new PublicKey(TREASURY);
  const tx = new Transaction({ feePayer: buyer, recentBlockhash: p.blockhash });
  if (p.currency === "sol") tx.add(SystemProgram.transfer({ fromPubkey: buyer, toPubkey: treasury, lamports: p.amount }));
  else {
    const mint = new PublicKey(CURRENCIES[p.currency].mint!);
    tx.add(createTransferCheckedInstruction(getAssociatedTokenAddressSync(mint, buyer), mint, getAssociatedTokenAddressSync(mint, treasury), buyer, p.amount, CURRENCIES[p.currency].decimals));
  }
  tx.add(new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from(p.memo, "utf8") }));
  return Buffer.from(tx.serialize({ requireAllSignatures: false, verifySignatures: false })).toString("base64");
}
