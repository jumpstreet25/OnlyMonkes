/**
 * One-time import of the old network's chat history into the SDK 8 database (3.1 cutover).
 *
 * 3.0 kept a v5 database in <files>/xmtp_db/ (RN SDK 5 default: xmtp-<env host>-<inboxId>.db3)
 * encrypted with the key in SecureStore `xmtp_v5_enc_key_<wallet[0..16]>` (legacy
 * `xmtp_v5_enc_key`). 3.1 uses the xmtp_v8_ names, so an in-place update from the store keeps
 * both. SDK 8 can't open that file; `prepareMigrationArchive` converts a copy of it offline
 * into an encrypted archive and `client.archives.importFromFile` loads it. Imported
 * conversations are read-only ("inactive") — `Conversations.listDms/listGroups` hide them and
 * `listImported()` returns them for the "before the move" history views.
 *
 * Runs once per wallet in the background after the client opens; never blocks chat. The old
 * database is left in place (a later release can delete it). Nothing is sent anywhere — the
 * archive key is random, lives only in memory, and the archive file is deleted afterwards.
 */
import * as SecureStore from "expo-secure-store";
import * as FileSystem from "expo-file-system/legacy";
import * as Sentry from "@sentry/react-native";
import { AppState } from "react-native";
import { prepareOldHistoryArchive, type OmClient } from "@/lib/xmtpSdk";
import { repairLegacyDmIds, type DmRepairReport } from "@/lib/legacyDmRepair";
import { XMTP_ON_STAGING } from "@/lib/xmtpBackend";

const V5_KEY_PREFIX = "xmtp_v5_enc_key_";
const V5_KEY_LEGACY = "xmtp_v5_enc_key";
// Per backend (2026-11-28): the import goes into that backend's database, so a phone that imported
// on staging (Saga test build, Nov 21) must import again on production — it used to skip ("done").
const BACKEND_TAG = XMTP_ON_STAGING ? "stg_" : "prod_";
// v2 (2026-11-28): every old database that opens with the key is imported, not only the first.
// The Saga took its August db (a diag test had touched its file date) and skipped Nov 14.
// v3 (2026-11-28): every candidate is tried (was the newest 3 — the Saga's Nov 14 db likely ranked 4th).
// v4 (2026-11-28): each database is tried with BOTH old keys. The Saga's third database failed
// "invalid legacy source, key" — 3.0 used the shared key on early installs and the per-wallet key
// later, and only one was tried, so November never arrived (Before the move ended Aug 27).
const DONE_PREFIX = `xmtp_v8_history_import4_${BACKEND_TAG}`;
const DONE_PREFIX_V3 = `xmtp_v8_history_import3_${BACKEND_TAG}`;
const OLD_INBOX_PREFIX = `xmtp_v8_history_inbox3_${BACKEND_TAG}`;
const MAX_CANDIDATES = 8;
const MAX_ATTEMPTS = 3;

export type HistoryImportResult =
  | { status: "imported"; groups: number; messages: number; repaired?: DmRepairReport }
  | { status: "skipped"; reason: "done" | "no-old-key" | "no-old-database" | "gave-up" }
  | { status: "failed"; error: string };

let _running: Promise<HistoryImportResult> | null = null;

const plain = (uri: string) => uri.replace(/^file:\/\//, "");

/**
 * Old-network databases to try, best first. The file is normally named after the inbox, but a
 * holder whose 3.0 inbox predates the wallet-bound identity (a random inbox the wallet key was
 * later added to) has a different inbox ID on the new backend — then every old production
 * database is a candidate, most recently written first (the -wal counts: recent writes sit there).
 */
async function oldDatabasesFor(inboxId: string): Promise<string[]> {
  const dir = `${FileSystem.documentDirectory}xmtp_db/`;
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) return [];
  const names = await FileSystem.readDirectoryAsync(dir);
  const mtime = async (name: string) => {
    const f = await FileSystem.getInfoAsync(dir + name);
    return f.exists ? f.modificationTime ?? 0 : 0;
  };
  const rows: { name: string; named: boolean; at: number }[] = [];
  for (const name of names) {
    if (!/^xmtp-production-.+\.db3$/i.test(name)) continue;
    const at = Math.max(await mtime(name), names.includes(`${name}-wal`) ? await mtime(`${name}-wal`) : 0);
    rows.push({ name, named: name.includes(inboxId), at });
  }
  rows.sort((a, b) => Number(b.named) - Number(a.named) || b.at - a.at);
  return rows.map((r) => plain(dir + r.name));
}

/** Every old database key on this phone: the per-wallet one and the shared one from early 3.0 builds. */
async function oldKeys(wallet: string): Promise<Uint8Array[]> {
  const out: string[] = [];
  for (const k of [V5_KEY_PREFIX + wallet.slice(0, 16), V5_KEY_LEGACY]) {
    const b64 = await SecureStore.getItemAsync(k).catch(() => null);
    if (b64 && !out.includes(b64)) out.push(b64);
  }
  return out.map((b64) => Uint8Array.from(Buffer.from(b64, "base64")));
}

/** Newest imported message, for the report (shows whether the recent database arrived). */
async function newestImported(client: OmClient): Promise<string> {
  try {
    const list: any[] = await (client as any).conversations.listImported();
    let newest = 0;
    for (const c of list) newest = Math.max(newest, Number((await c.lastMessage().catch(() => undefined))?.sentNs ?? 0) / 1e6);
    return newest ? new Date(newest).toISOString().slice(0, 10) : "-";
  } catch { return "?"; }
}

async function run(client: OmClient, wallet: string): Promise<HistoryImportResult> {
  const doneKey = DONE_PREFIX + wallet.slice(0, 16);
  const state = await SecureStore.getItemAsync(doneKey);
  // Only a finished import is final: "none" was written by builds that missed legacy-inbox
  // databases, so those phones look again.
  if (state === "done") return { status: "skipped", reason: "done" };
  const attempts = state?.startsWith("failed:") ? Number(state.slice(7)) || 0 : 0;
  if (attempts >= MAX_ATTEMPTS) return { status: "skipped", reason: "gave-up" };

  const keys = await oldKeys(wallet);
  if (!keys.length) { await SecureStore.setItemAsync(doneKey, "none"); return { status: "skipped", reason: "no-old-key" }; }
  const candidates = (await oldDatabasesFor(client.inboxId)).slice(0, MAX_CANDIDATES);
  if (!candidates.length) { await SecureStore.setItemAsync(doneKey, "none"); return { status: "skipped", reason: "no-old-database" }; }

  const outputPath = plain(`${FileSystem.cacheDirectory}xmtp-history-${Date.now()}.archive`);
  const archiveKey = crypto.getRandomValues(new Uint8Array(32));
  let lastError = "";
  let groups = 0, messages = 0, imported = 0;
  let repairedAll: DmRepairReport | undefined;
  const oldInboxes: string[] = [];
  const outcomes: string[] = []; // per candidate, newest first: "ok:<groups>/<messages>" or "x:<short error>" — no IDs
  try {
    for (const databasePath of candidates) {
      let done = false;
      for (let k = 0; k < keys.length && !done; k++) {
        const key = keys[k];
        const tag = keys.length > 1 ? `k${k + 1}` : "";
        // One non-canonical DM id fails the whole import (libxmtp#4911): convert a repaired copy.
        // If the copy can't be opened (wrong key = another wallet's database), the original is
        // converted as before and fails the same way.
        let source = databasePath;
        let cleanupDir: string | null = null;
        let repaired: DmRepairReport | undefined;
        try {
          ({ path: source, cleanupDir, report: repaired } = await repairLegacyDmIds(databasePath, key));
        } catch (e) {
          Sentry.addBreadcrumb({ category: "xmtp", message: "history dm repair skipped", data: { error: String((e as Error)?.message ?? e).slice(0, 120) } });
        }
        try {
          const report = await prepareOldHistoryArchive(client, { databasePath: source, databaseKey: key, archiveKey, outputPath });
          imported++;
          groups += Number(report.groupCount);
          messages += Number(report.messageCount);
          if (repaired) repairedAll = repaired;
          // A legacy inbox's messages carry that old inbox ID as sender — keep it so the history
          // view still shows them as the user's own.
          const oldInbox = databasePath.match(/xmtp-production-([0-9a-f]{64})\.db3$/i)?.[1]?.toLowerCase();
          if (oldInbox && !oldInboxes.includes(oldInbox)) oldInboxes.push(oldInbox);
          done = true;
          outcomes.push(`${tag}ok:${Number(report.groupCount)}/${Number(report.messageCount)}${repaired ? `+r${repaired.fixed}` : ""}`);
        } catch (e) {
          lastError = String((e as Error)?.message ?? e).slice(0, 200); // wrong key = another wallet's database: try the next
          if (repaired) lastError = `${lastError} [dms ${repaired.dms} fixed ${repaired.fixed} self ${repaired.droppedSelf} bad ${repaired.droppedMalformed}]`.slice(0, 260);
          if (k === keys.length - 1) outcomes.push(`${tag}x:${lastError.replace(/[0-9a-f]{16,}/gi, "…").slice(0, 60)}`);
        } finally {
          await FileSystem.deleteAsync(`file://${outputPath}`, { idempotent: true }).catch(() => {});
          if (cleanupDir) await FileSystem.deleteAsync(`file://${cleanupDir}`, { idempotent: true }).catch(() => {});
        }
      }
    }
    if (imported > 0) {
      await SecureStore.setItemAsync(doneKey, "done");
      const prev = (await SecureStore.getItemAsync(OLD_INBOX_PREFIX + wallet.slice(0, 16)).catch(() => null))?.split(",").filter(Boolean) ?? [];
      const merged = [...new Set([...prev, ...oldInboxes])];
      if (merged.length) await SecureStore.setItemAsync(OLD_INBOX_PREFIX + wallet.slice(0, 16), merged.join(",")).catch(() => {});
      // One info event per phone (the import runs once), so a partial import is visible: the store
      // build logs nothing else and isn't debuggable.
      Sentry.captureMessage(`XMTP history import: ${imported}/${candidates.length} dbs, ${groups} groups, ${messages} messages, newest ${await newestImported(client)} [${outcomes.join(" | ")}]`.slice(0, 500), "info");
      return { status: "imported", groups, messages, repaired: repairedAll };
    }
    await SecureStore.setItemAsync(doneKey, `failed:${attempts + 1}`);
    Sentry.captureMessage(`XMTP history import failed (attempt ${attempts + 1}, ${candidates.length} dbs): ${lastError} [${outcomes.join(" | ")}]`.slice(0, 500), "warning");
    return { status: "failed", error: lastError };
  } finally {
    archiveKey.fill(0);
    await FileSystem.deleteAsync(`file://${outputPath}`, { idempotent: true }).catch(() => {});
  }
}

/** Starts (or joins) the one-time import for this wallet. Safe to call on every client open. */
export function importOldHistoryOnce(client: OmClient, wallet: string | null | undefined): Promise<HistoryImportResult> {
  if (!wallet) return Promise.resolve({ status: "skipped", reason: "no-old-key" });
  // Not from push / background-task runtimes (short-lived, and the app may own the database);
  // the next foreground open does it.
  if (AppState.currentState !== "active") return Promise.resolve({ status: "skipped", reason: "done" });
  _running ??= run(client, wallet).finally(() => { _running = null; });
  return _running;
}

/** True once this wallet's old history was imported — the menu shows "Before the move" only then. */
export async function hasImportedHistory(wallet: string | null | undefined): Promise<boolean> {
  if (!wallet) return false;
  const w = wallet.slice(0, 16);
  return (await SecureStore.getItemAsync(DONE_PREFIX + w).catch(() => null)) === "done"
    || (await SecureStore.getItemAsync(DONE_PREFIX_V3 + w).catch(() => null)) === "done";
}

/** The old network's inbox ID whose database was imported (differs from today's for legacy inboxes). */
export async function importedOldInboxId(wallet: string | null | undefined): Promise<string | null> {
  if (!wallet) return null;
  return SecureStore.getItemAsync(OLD_INBOX_PREFIX + wallet.slice(0, 16)).catch(() => null);
}
