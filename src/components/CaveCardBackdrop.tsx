/** Card background for the last cave beaten (see lib/caveWorlds.ts). Fills its parent; parent clips. */
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { caveWorldFor } from "@/lib/caveWorlds";

const SPOTS = [{ top: 6, right: 14, size: 54, o: 0.18 }, { top: 70, right: 70, size: 34, o: 0.12 }, { bottom: 54, left: 10, size: 44, o: 0.12 }, { bottom: 10, right: 30, size: 62, o: 0.16 }];

export function CaveCardBackdrop({ max }: { max: number }) {
  const w = caveWorldFor(max);
  if (!w) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]} pointerEvents="none">
      <LinearGradient colors={w.world.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { opacity: 0.85 }]} />
      {SPOTS.map((s, i) => (
        <Text key={i} style={{ position: "absolute", fontSize: s.size, opacity: s.o, top: (s as any).top, bottom: (s as any).bottom, left: (s as any).left, right: (s as any).right }}>{w.world.motif}</Text>
      ))}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(6,6,14,0.28)" }]} />
    </View>
  );
}

const styles = StyleSheet.create({ clip: { borderRadius: 20, overflow: "hidden" } });
