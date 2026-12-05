// ─── Wallet ───────────────────────────────────────────────────────────────────

export interface WalletAccount {
  address: string;
  label?: string;
  chains?: string[];
  features?: string[];
}

// ─── NFT ──────────────────────────────────────────────────────────────────────

export interface NftTrait {
  trait_type: string;
  value: string;
}

export interface OwnedNFT {
  mint: string;
  name: string;
  symbol: string;
  image: string | null;
  collectionMint: string;
  traits?: NftTrait[];
}

export interface NFTVerificationResult {
  verified: boolean;
  nft: OwnedNFT | null;
  allNfts?: OwnedNFT[];   // all collection NFTs found in wallet
  error?: string;
  /**
   * True when `verified: false` is because every provider errored/timed out
   * (Helius + Shyft both down/rate-limited), NOT because the wallet was
   * confirmed to hold zero collection NFTs. Callers that would otherwise
   * force-logout or reject on `!verified` MUST check this first — treating
   * an outage as "confirmed not a holder" mass-logs-out legitimate users
   * the moment both providers hiccup at once.
   */
  providerError?: boolean;
}

// ─── Messaging ────────────────────────────────────────────────────────────────

export type ReactionEmoji = '👍' | '❤️' | '😂' | '🔥' | '🍌' | '🐒' | '💎' | '🚀';

export interface MessageReaction {
  emoji: ReactionEmoji;
  count: number;
  reactedByMe: boolean;
  reactors: string[];
}

export interface StickerReaction {
  url: string;
  count: number;
  reactedByMe: boolean;
  reactors: string[];
}

export interface ChatMessage {
  id: string;
  senderAddress: string;      // XMTP inboxId
  senderUsername?: string;    // display name, embedded in message
  senderNft?: { mint: string; name: string; image: string | null };
  content: string;
  sentAt: Date;
  reactions: Partial<Record<ReactionEmoji, MessageReaction>>;
  stickerReactions?: StickerReaction[];
  replyTo?: { id: string; content: string; senderAddress: string; senderUsername?: string };
  status?: 'sending' | 'sent' | 'failed' | 'pending' | 'read';
  editedContent?: string;   // if edited, the updated text (original stays in content)
  editedAt?: Date;          // timestamp of edit
  // Main Chat auto-translate (bot-broadcast TRANSLATION: message) — see
  // applyTranslation in xmtp.ts. translatedContent is the "other" supported
  // language's version; detectedLang is the ORIGINAL message's language.
  // MessageBubble shows translatedContent instead of content only when
  // detectedLang differs from the viewer's own appStore.language.
  translatedContent?: string;
  detectedLang?: 'en' | 'es';
  // A member's message copied from the other chat network by the bot ("🔁 name: text", bridge mirror
  // while 3.1 is in review). The sender is still the bot; this is only the name it carried.
  bridgedFrom?: string;
  /** Sender's bridge tag on a copied line; equal to this device's tag = my own message (bridgeTag.ts). */
  bridgedTag?: string;
}
