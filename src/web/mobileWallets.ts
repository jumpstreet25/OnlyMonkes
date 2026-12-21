// Loaded with ONE dynamic import (walletStandard.ts, Android browsers only). Both packages need
// @solana/kit 8; as two separate lazy chunks Metro moved that shared code (~3 MB of source) into
// __common, which every visitor downloads first. In one chunk it stays out of the first load.
export * as mwa from "@solana-mobile/wallet-standard-mobile";
export { registerSeekerConnect } from "@solana-mobile/seeker-connect-wallet-standard";
