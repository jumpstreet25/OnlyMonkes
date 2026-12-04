/**
 * Landscape for the game pages (MonkeCaves, MonkeKart), 2026-12-03. The app is locked to portrait
 * and the 3.4 / 3.1 binaries have no orientation module, but react-native-webview with
 * allowsFullscreenVideo sets the activity to SCREEN_ORIENTATION_UNSPECIFIED while a page is
 * fullscreen and puts portrait back when it leaves. The page's ↻ button goes fullscreen
 * (public/viewer/landscape.js on web-app); window.__OM_FULLSCREEN tells it this app can.
 * The page reports { event: "fullscreen", on }; while it is on, Back leaves fullscreen
 * instead of leaving the game.
 */
import { useCallback, useEffect, useRef, type RefObject } from "react";
import { BackHandler } from "react-native";
import type { WebView } from "react-native-webview";

export const GAME_PAGE_JS = "window.__ONLYMONKES_APP=1;window.__OM_FULLSCREEN=1;true;";

export function useGameFullscreen(web: RefObject<WebView<{}> | null>) {
  const on = useRef(false);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!on.current) return false;
      on.current = false;
      web.current?.injectJavaScript("if(document.fullscreenElement)document.exitFullscreen();true;");
      return true;
    });
    // Leaving the screen some other way (a notification tap) destroys the WebView, which ends
    // its fullscreen view and puts portrait back.
    return () => sub.remove();
  }, [web]);
  /** True when the message was the page's fullscreen report (nothing else to do with it). */
  return useCallback((d: { event?: unknown; on?: unknown } | null | undefined) => {
    if (d?.event !== "fullscreen") return false;
    on.current = d.on === true;
    return true;
  }, []);
}
