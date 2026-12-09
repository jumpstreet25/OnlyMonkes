/** Full-width camera that reports the first QR it reads (expo-camera, already in the app binary). */
import React, { useEffect, useRef } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { THEME, FONTS } from "@/lib/constants";

export function QrScanner({ onScan, height = 260 }: { onScan: (text: string) => void; height?: number }) {
  const [perm, requestPerm] = useCameraPermissions();
  const done = useRef(false);
  useEffect(() => {
    if (perm && !perm.granted && perm.canAskAgain) void requestPerm();
  }, [perm?.granted]);
  if (!perm?.granted) {
    return (
      <View style={[styles.box, { height }]}>
        <Text style={styles.text}>Camera access is needed to scan the code.</Text>
        <Pressable onPress={() => void requestPerm()} style={styles.btn}><Text style={styles.btnText}>Allow camera</Text></Pressable>
      </View>
    );
  }
  return (
    <View style={[styles.box, { height }]}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={({ data }) => {
          if (done.current || !data) return;
          done.current = true;
          onScan(data);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: "stretch", borderRadius: 14, overflow: "hidden", backgroundColor: "#000", alignItems: "center", justifyContent: "center", gap: 12 },
  text: { fontFamily: FONTS.body, fontSize: 13, color: THEME.textMuted, textAlign: "center", paddingHorizontal: 16 },
  btn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 10, backgroundColor: THEME.accent },
  btnText: { fontFamily: FONTS.bodySemi, fontSize: 14, color: "#fff" },
});
