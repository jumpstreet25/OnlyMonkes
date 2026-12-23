import type { WalletAccount } from "@/types";

/** Native: typing an app code is a web-only desktop login. */
export function CodeLoginModal(_props: { visible: boolean; onClose: () => void; onPaired: (account: WalletAccount) => void }) {
  return null;
}
