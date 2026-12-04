import React, { Suspense, useEffect } from "react";
import { View, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { useAppStore } from "../src/store/appStore";
import { THEME } from "../src/lib/constants";
import { ErrorBoundary } from "../src/components/ErrorBoundary";

const AdminVideoScreen = React.lazy(() => import("../src/screens/AdminVideoScreen"));

/** Owner only: the worker also refuses every wallet but ADMIN_WALLET_PUBKEY. */
export default function AdminVideoRoute() {
  const router = useRouter();
  const { verified, wallet, isGroupAdmin } = useAppStore();
  const ok = !!wallet && verified && isGroupAdmin;
  useEffect(() => { if (!ok) router.replace("/"); }, [ok]);
  if (!ok) return null;
  return (
    <ErrorBoundary fallbackMessage="Video Studio hit an error. Go back and try again.">
      <Suspense fallback={<View style={{ flex: 1, backgroundColor: THEME.bg, alignItems: "center", justifyContent: "center" }}><ActivityIndicator size="large" color={THEME.accent} /></View>}>
        <AdminVideoScreen />
      </Suspense>
    </ErrorBoundary>
  );
}
