import React, { useState } from 'react';
import { Image, type ImageStyle, type StyleProp } from 'react-native';
import { monkeNumberFromImage } from '@/lib/monkeMeme/monkeNumbers';

// Monke 3D busts (2026-12-21): a head-and-shoulders render of each monke's cartoon, hosted next to the
// site's media. Share cards and boards show it; the chats keep the NFT picture. Bump the version here
// and in public/viewer/monkeImage.js together if the library is re-rendered.
const BUST_VERSION = 'v1';

export function bustUrlFor(nftImage: string | null | undefined): string | null {
  const n = monkeNumberFromImage(nftImage);
  return n ? `https://media.onlymonkes.app/monke3d/bust/${BUST_VERSION}/${n}.png` : null;
}

/** The monke's 3D bust; falls back to the NFT art when there's no bust (burned, not modelled yet, offline). */
export function Monke3dPortrait({ nftImage, style }: { nftImage: string | null | undefined; style?: StyleProp<ImageStyle> }) {
  const bust = bustUrlFor(nftImage);
  const [failed, setFailed] = useState(false);
  const uri = bust && !failed ? bust : nftImage;
  if (!uri) return null;
  return <Image source={{ uri }} style={style} onError={bust && !failed ? () => setFailed(true) : undefined} />;
}
