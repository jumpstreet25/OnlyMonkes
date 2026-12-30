/**
 * MonkeCaves legal pages for the Solana dApp Store listing (2026-12-22): Terms + EULA, Privacy Policy, Refunds.
 * Public HTTPS pages (the portal checks every link): /monkecaves/terms, /monkecaves/privacy, /monkecaves/refunds.
 * Pure: returns { title, body } and the caller wraps it in the site's legal shell. What the pages say about stored
 * data must match what the worker really keeps (cavesState.ts, cavesShop.ts, cavesLedger.ts, caves.ts).
 */

export const CAVES_LEGAL_UPDATED = "December 22, 2026";
export type CavesLegalPage = "terms" | "privacy" | "refunds";
export const cavesLegalPage = (path: string): CavesLegalPage | null => {
  const m = /^\/monkecaves\/(terms|privacy|refunds)\/?$/.exec(path);
  return m ? (m[1] as CavesLegalPage) : null;
};

const nav = `<p><a href="/monkecaves/terms">Terms &amp; EULA</a> &middot; <a href="/monkecaves/privacy">Privacy Policy</a> &middot; <a href="/monkecaves/refunds">Refunds</a></p>`;

function terms(contact: string) {
  return `
    <h1>MonkeCaves — Terms of Use &amp; End User License Agreement</h1>
    <p class="updated">Last updated: ${CAVES_LEGAL_UPDATED}</p>
    ${nav}
    <p>These terms apply to MonkeCaves, the first-person shooter game published by OnlyMonkes ("we", "us"), including the Android app from the Solana dApp Store and the same game on onlymonkes.app ("the Game"). By installing or playing the Game you agree to them. If you do not agree, do not use the Game. See also our <a href="/monkecaves/privacy">Privacy Policy</a> and <a href="/monkecaves/refunds">Refund Policy</a>.</p>

    <h2>1. License</h2>
    <p>We grant you a personal, non-exclusive, non-transferable, revocable license to install and play the Game on devices you own or control, for your own non-commercial entertainment. You may not copy, modify, reverse-engineer, resell or build tools that play for you (bots, autopilots, scripts) or that submit times or replays to the leaderboards. The Game, its code, art, sounds and levels belong to us or our licensors.</p>

    <h2>2. Eligibility</h2>
    <p>You must be at least 18 years old (the Solana dApp Store's own age requirement) and able to form a binding contract. The Game is not directed to children and we do not knowingly collect data from anyone under 13.</p>

    <h2>3. Your wallet and sign-in</h2>
    <p>You sign in with a Solana wallet using Sign In With Solana. Signing in proves you control the wallet; it costs nothing and moves no funds. We never see or store your private keys or seed phrase. Keeping your wallet safe is your responsibility. Saga Monke holders get the full game and Jungle Royale at no charge while they hold a Saga Monke; we re-check this when you sign in.</p>

    <h2>4. What is free, and what you can buy</h2>
    <p>Caves 1 to 5 are free for everyone. Players who do not hold a Saga Monke can buy, with SOL, USDC or SKR from their own wallet: the full game (caves 6 to 10 and everything after), Jungle Royale, Banana Clips (more ammunition capacity, same damage), and cosmetic looks (gun finishes, tracer colours, gun shapes, muzzle flash colours, impact sparks, kill sounds, crosshair styles, HUD frames, and sets of these). Prices are shown in the in-app shop before you approve anything, and you approve each payment in your own wallet.</p>
    <ul>
      <li><strong>Cosmetics never change gameplay.</strong> Every weapon has the same damage, fire rate and shot. We never sell power-ups.</li>
      <li><strong>Bananas</strong> are an in-game score currency. They have no cash value, cannot be sold, withdrawn or transferred, and are not a token. OnlyMonkes has no token of its own and does not promise one, or any airdrop or future reward based on bananas.</li>
      <li>Purchased items may be issued to your wallet as a soulbound (non-transferable) compressed NFT as a receipt. That NFT is a collectible record of your purchase. It has no financial value, gives no right to profits, rewards or yield, and is not an investment. You are not buying a token, a security or any promise of future value.</li>
      <li>Payments go straight from your wallet to our treasury wallet on the Solana network. Blockchain transactions are irreversible. See our <a href="/monkecaves/refunds">Refund Policy</a>. You are responsible for any taxes that apply to your purchases.</li>
      <li>Free tests: from time to time we may give players free access to everything in the game for a limited period (for example 15 days from your first sign-in). Test access ends on its end date and does not turn into ownership.</li>
    </ul>

    <h2>5. Leaderboards and fair play</h2>
    <p>Leaderboards show a Saga Monke number ("Monke #n") or a generated player id. You cannot type a public name. Times and replays are checked by our server; we may remove entries, reset boards or block wallets that cheat or abuse the service. We do not allow content that is unlawful, hateful or infringing, and the Game has no player-to-player chat or free-text posting.</p>

    <h2>6. Availability and changes</h2>
    <p>The Game is provided as it is. We may change, pause or end any part of it, including levels, boards, prices and the shop, and we will try to keep purchased items usable. Because the Game relies on the Solana network, third-party wallets and our servers, it may be unavailable at times.</p>

    <h2>7. Disclaimers and liability</h2>
    <p>TO THE MAXIMUM EXTENT PERMITTED BY LAW THE GAME IS PROVIDED "AS IS" WITHOUT WARRANTIES OF ANY KIND, AND WE ARE NOT LIABLE FOR INDIRECT, INCIDENTAL OR CONSEQUENTIAL DAMAGES, LOSS OF DATA, OR LOSS OF CRYPTO ASSETS ARISING FROM YOUR USE OF THE GAME. Our total liability for any claim is limited to the amount you paid us in the 12 months before the claim. Nothing here limits rights you have under law that cannot be waived.</p>
    <p>Digital assets carry risk: wallets can be lost or compromised, and transactions cannot be undone. Nothing in the Game is financial advice, and the Game does not promote or offer any token.</p>

    <h2>8. The Solana dApp Store</h2>
    <p>If you got the Game from the Solana dApp Store, Solana Mobile is not responsible for the Game, its support, or any claim about it; those are ours. Solana Mobile's own terms govern your use of the store.</p>

    <h2>9. Ending</h2>
    <p>You can stop playing and delete the app at any time (see the Privacy Policy for how to delete your data). We may suspend or end your access if you break these terms. Sections that by their nature should survive (ownership, disclaimers, liability) do.</p>

    <h2>10. Changes and contact</h2>
    <p>We may update these terms; the date above shows the latest version, and continued use means you accept it. Questions, refund requests and data requests: <a href="mailto:${contact}">${contact}</a>.</p>`;
}

function privacy(contact: string) {
  return `
    <h1>MonkeCaves — Privacy Policy</h1>
    <p class="updated">Last updated: ${CAVES_LEGAL_UPDATED}</p>
    ${nav}
    <p>This policy explains what MonkeCaves ("the Game", published by OnlyMonkes) collects and why. In short: we do not ask for your name, email or phone number, we never see your wallet keys, and we keep a wallet only as a one-way hash.</p>

    <h2>What we collect and keep</h2>
    <ul>
      <li><strong>Your wallet address</strong>, to sign you in and to check whether you hold a Saga Monke. Wallet addresses are public on the Solana blockchain. We store your wallet only as a one-way hash (SHA-256) in our records; the address itself is kept only while a purchase's receipt NFT waits to be issued to you, and on the blockchain itself.</li>
      <li><strong>Game progress:</strong> the furthest cave you reached, the caves you beat on Hard, bananas earned, daily streak, which daily and weekly challenges you finished.</li>
      <li><strong>Leaderboard data:</strong> your best times and the replay of the run, shown with your Saga Monke number or a generated player id (never a typed name).</li>
      <li><strong>Purchases:</strong> which items you own, the payment's transaction signature, currency and amount, and whether the receipt NFT was issued. Payments are also public on the blockchain.</li>
      <li><strong>Test access:</strong> a hash of the wallet that took a seat in a limited free test, and when it started.</li>
      <li><strong>Technical data:</strong> your connection's IP address is seen by our network provider and used briefly to limit abuse; we do not keep it in your player record.</li>
      <li><strong>On your device:</strong> a sign-in token (valid 7 days), your settings (controls, looks you equipped) and best-time cache, in the app's own storage. Deleting the app removes them.</li>
    </ul>

    <h2>What we do not collect</h2>
    <p>Private keys, seed phrases, passwords, contacts, location, microphone or camera recordings, advertising ids, or payment card data. The Game shows no ads and has no analytics or tracking SDKs.</p>

    <h2>How we use it</h2>
    <p>To run the Game: sign you in, restore your progress, rank leaderboards, check and deliver purchases, issue receipt NFTs, prevent cheating and abuse, and keep the service working. We do not sell your data and do not use it for advertising.</p>

    <h2>Who else sees it</h2>
    <ul>
      <li><strong>Your wallet app</strong> handles signing; we get only the signature and your public address.</li>
      <li><strong>Cloudflare</strong> hosts the Game and our servers (requests, storage, databases).</li>
      <li><strong>Solana RPC and NFT-index providers</strong> receive your public wallet address when we check what you hold or confirm a payment, and when a receipt NFT is issued.</li>
      <li><strong>Solana Mobile</strong> operates the dApp Store and has its own privacy policy for the store.</li>
      <li>The blockchain is public: payments and receipt NFTs are visible to anyone and cannot be erased.</li>
    </ul>

    <h2>Keeping it</h2>
    <p>Progress, boards and purchase records are kept while the Game runs so that your items and times stay available. Sign-in and rate-limit markers are kept for minutes to days.</p>

    <h2>Your choices and deleting your data</h2>
    <p>You can stop at any time and delete the app. To delete your data, sign in to the game, tap <strong>Delete my data</strong> on the home page and confirm. That removes your progress, streaks, bananas, leaderboard entries and replays straight away. Your purchase records stay by default so your paid items keep working; tick the box in the same screen to delete them too, which ends access to what you bought. If you cannot sign in, email <a href="mailto:${contact}">${contact}</a> with your wallet address (or Saga Monke number); we will reply with a short message for you to sign with that wallet, which proves it is yours, and delete within 30 days. We may keep something the law requires (for example a payment record for tax or fraud prevention). Anything already written to the blockchain (payments, receipt NFTs) is outside our control and cannot be deleted.</p>

    <h2>Children</h2>
    <p>The Game is for adults (18+, per the dApp Store). We do not knowingly collect data from children under 13; if you think we have, contact us and we will delete it.</p>

    <h2>Security</h2>
    <p>Connections use HTTPS, sign-in tokens expire, wallets are stored as hashes, and payments are checked on chain. No system is perfectly secure, so keep your own wallet safe.</p>

    <h2>Changes and contact</h2>
    <p>If we change this policy we change the date above. Contact: <a href="mailto:${contact}">${contact}</a>.</p>`;
}

function refunds(contact: string) {
  return `
    <h1>MonkeCaves — Refund Policy</h1>
    <p class="updated">Last updated: ${CAVES_LEGAL_UPDATED}</p>
    ${nav}
    <p>MonkeCaves is free to download and caves 1 to 5 are free to play. Anything you buy is a digital item delivered as soon as your payment is confirmed on the Solana network. Payments go from your wallet to our treasury wallet and cannot be reversed by the network, so refunds are handled by us and sent back to your wallet.</p>

    <h2>When we refund</h2>
    <ul>
      <li><strong>You paid and did not get the item.</strong> Delivery is retried automatically; if the item is still missing after 24 hours, we deliver it or refund you in full.</li>
      <li><strong>Duplicate or wrong payment</strong> (for example two payments for the same item).</li>
      <li><strong>An item that does not work as described</strong> and that we cannot fix.</li>
      <li><strong>Unauthorized purchase</strong> made from your wallet without you, reported within 14 days (we will ask you to prove you control the wallet).</li>
      <li>Any refund the law requires in your country.</li>
    </ul>

    <h2>When we do not</h2>
    <p>Because items are delivered immediately and can be used at once, we do not refund a purchase you made on purpose and received, just because you changed your mind or no longer play. Cosmetic items are optional and never change gameplay. Free test access has no price and nothing to refund. Bananas have no cash value and are never refunded.</p>

    <h2>How to ask</h2>
    <p>Email <a href="mailto:${contact}">${contact}</a> within 30 days of the purchase with your wallet address, the item and the transaction signature. We answer within 5 business days. Approved refunds are sent in the same currency (SOL, USDC or SKR) and the same amount that you paid to the wallet you paid from. We cover the network fee, so you get back the full amount. The refunded item is removed from your account, and a receipt NFT, if one was issued, stays in your wallet as a record only.</p>

    <h2>Store purchases</h2>
    <p>Downloading MonkeCaves from the Solana dApp Store is free. Solana Mobile does not process in-game payments; those are between you and us, under these rules and the <a href="/monkecaves/terms">Terms</a>.</p>`;
}

export function cavesLegalContent(page: CavesLegalPage, contact: string): { title: string; body: string } {
  if (page === "terms") return { title: "MonkeCaves Terms & EULA", body: terms(contact) };
  if (page === "privacy") return { title: "MonkeCaves Privacy Policy", body: privacy(contact) };
  return { title: "MonkeCaves Refund Policy", body: refunds(contact) };
}
