import React, { Suspense, useEffect } from "react";
import { View, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { useAppStore } from "../src/store/appStore";
import { THEME } from "../src/lib/constants";
import { ErrorBoundary } from "../src/components/ErrorBoundary";

const TradingScreen = React.lazy(() => import("../src/screens/TradingScreen"));

const Loading = () => (
  <View style={{ flex: 1, backgroundColor: THEME.bg, alignItems: "center", justifyContent: "center" }}>
    <ActivityIndicator size="large" color={THEME.accent} />
  </View>
);

export default function TradingRoute() {
  const router = useRouter();
  const { verified, wallet } = useAppStore();

  // Nothing renders until a verified holder is signed in; the feed itself also refuses non-holders.
  useEffect(() => {
    if (!wallet) router.replace("/");
    else if (!verified) router.replace("/verify");
  }, [verified, wallet]);

  if (!wallet || !verified) return null;
  return (
    <ErrorBoundary fallbackMessage="MonkeTrades hit an error. Go back and try again.">
      <Suspense fallback={<Loading />}>
        <TradingScreen />
      </Suspense>
    </ErrorBoundary>
  );
}
