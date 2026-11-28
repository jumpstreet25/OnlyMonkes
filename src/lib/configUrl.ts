import { Platform } from "react-native";

/** A config/ file from master, served by onlymonkes.app (scripts/web/site-router.ts /svc/config,
 *  R2 bucket onlymonkes-config). Not GitHub: company filters block raw.githubusercontent.com, and
 *  since 2026-11-28 the GitHub account is hidden from the public (every raw URL 404s). */
export function configFileUrl(file: string): string {
  return Platform.OS === "web"
    ? `/svc/config/${file.replace(/^config\//, "")}`
    : `https://onlymonkes.app/svc/config/${file.replace(/^config\//, "")}`;
}
