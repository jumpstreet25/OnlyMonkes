/**
 * QR code drawn with plain Views (no SVG, see CLAUDE.md UI rules). Each row merges runs of dark
 * modules into one View, so a ~33×33 code is a few hundred Views. Data from `qrcode` (pure JS).
 */
import React, { useMemo } from "react";
import { View } from "react-native";
import QRCode from "qrcode";

export function QrCodeView({ value, size = 220 }: { value: string; size?: number }) {
  const rows = useMemo(() => {
    const q = QRCode.create(value, { errorCorrectionLevel: "M" });
    const n = q.modules.size;
    const out: { y: number; runs: [number, number][] }[] = [];
    for (let y = 0; y < n; y++) {
      const runs: [number, number][] = [];
      let start = -1;
      for (let x = 0; x <= n; x++) {
        const dark = x < n && q.modules.get(x, y);
        if (dark && start < 0) start = x;
        if (!dark && start >= 0) { runs.push([start, x - start]); start = -1; }
      }
      out.push({ y, runs });
    }
    return { n, out };
  }, [value]);
  const quiet = 2;
  const cell = size / (rows.n + quiet * 2);
  return (
    <View style={{ width: size, height: size, backgroundColor: "#fff", borderRadius: 8 }} accessibilityLabel="QR code">
      {rows.out.map(({ y, runs }) =>
        runs.map(([x, w]) => (
          <View
            key={`${y}-${x}`}
            style={{ position: "absolute", left: (x + quiet) * cell, top: (y + quiet) * cell, width: w * cell + 0.5, height: cell + 0.5, backgroundColor: "#000" }}
          />
        )),
      )}
    </View>
  );
}
