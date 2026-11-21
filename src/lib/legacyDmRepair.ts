/**
 * Repairs old-network DM ids before the history import (2026-11-21, libxmtp#4911).
 *
 * The SDK 8 import rejects the WHOLE archive when one DM's stored `dm_id` isn't canonical
 * (`StoredDmIdMismatch`, libxmtp `parse_canonical_dm_id`): it must be `dm:<a>:<b>` with two
 * different 64-hex inbox ids, lowercase, sorted. Old databases can hold e.g. a DM with
 * yourself — `dm:X:X` (libxmtp's 2024 `add_dm_id` migration built it from your inbox + the
 * peer's) — and the owner's real database failed on one. We fix a COPY of the database:
 * unsorted/uppercase ids are rewritten, anything else (self-DM, malformed) is left out of the
 * import (membership_state 4, which the converter skips), so one bad DM no longer costs a
 * holder all of their history. The original database is never touched.
 */
import * as FileSystem from "expo-file-system/legacy";
import * as SQLite from "expo-sqlite";

export type DmIdVerdict =
  | { kind: "ok" }
  | { kind: "fix"; canonical: string }
  | { kind: "drop"; reason: "self" | "malformed" };

const HEX64 = /^[0-9a-f]{64}$/i;

/** What libxmtp's parse_canonical_dm_id would say about a stored dm_id, and the repair. */
export function judgeDmId(dmId: string | null | undefined): DmIdVerdict {
  if (!dmId) return { kind: "drop", reason: "malformed" };
  const parts = dmId.split(":");
  if (parts.length !== 3 || parts[0] !== "dm" || !HEX64.test(parts[1]) || !HEX64.test(parts[2])) {
    return { kind: "drop", reason: "malformed" };
  }
  const [a, b] = [parts[1].toLowerCase(), parts[2].toLowerCase()].sort();
  if (a === b) return { kind: "drop", reason: "self" };
  const canonical = `dm:${a}:${b}`;
  return canonical === dmId ? { kind: "ok" } : { kind: "fix", canonical };
}

export type DmRepairReport = { dms: number; fixed: number; droppedSelf: number; droppedMalformed: number };

const plain = (uri: string) => uri.replace(/^file:\/\//, "");
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/**
 * Returns the database to convert: the original path when every DM id is fine, otherwise a
 * repaired copy in the cache (caller deletes `cleanupDir` afterwards). Throws only when the
 * copy can't be opened — the caller then converts the original as before.
 */
export async function repairLegacyDmIds(
  databasePath: string,
  databaseKey: Uint8Array,
): Promise<{ path: string; cleanupDir: string | null; report: DmRepairReport }> {
  const dir = plain(`${FileSystem.cacheDirectory}xmtp-legacy-${Date.now()}/`);
  await FileSystem.makeDirectoryAsync(`file://${dir}`, { intermediates: true });
  const copy = `${dir}source.db3`;
  try {
    // Same files the converter takes: the database, its WAL (recent writes) and the SQLCipher salt.
    for (const suffix of ["", "-wal", ".sqlcipher_salt"]) {
      const from = `file://${databasePath}${suffix}`;
      if ((await FileSystem.getInfoAsync(from)).exists) {
        await FileSystem.copyAsync({ from, to: `file://${copy}${suffix}` });
      }
    }
    let salt: string | null = null;
    if ((await FileSystem.getInfoAsync(`file://${copy}.sqlcipher_salt`)).exists) {
      salt = (await FileSystem.readAsStringAsync(`file://${copy}.sqlcipher_salt`)).trim();
      if (!/^[0-9a-f]{32}$/i.test(salt)) throw new Error("unexpected SQLCipher salt");
    }

    const db = await SQLite.openDatabaseAsync("source.db3", { useNewConnection: true }, dir);
    const report: DmRepairReport = { dms: 0, fixed: 0, droppedSelf: 0, droppedMalformed: 0 };
    try {
      // libxmtp's SQLCipher setup (xmtp_legacy_migration open_copy): raw key, 32-byte plain header + salt.
      await db.execAsync(`PRAGMA key = "x'${hex(databaseKey)}'";`);
      if (salt) await db.execAsync(`PRAGMA cipher_plaintext_header_size = 32; PRAGMA cipher_salt = "x'${salt}'";`);
      await db.getFirstAsync("SELECT count(*) FROM sqlite_master");

      // The DMs the converter exports (records.rs ELIGIBLE_GROUPS).
      const rows = await db.getAllAsync<{ id: string; dm_id: string | null }>(
        "SELECT hex(id) AS id, dm_id FROM groups WHERE conversation_type = 2 AND membership_state IN (1, 2, 3, 5)",
      );
      report.dms = rows.length;
      for (const row of rows) {
        const verdict = judgeDmId(row.dm_id);
        if (verdict.kind === "ok") continue;
        if (verdict.kind === "fix") {
          await db.runAsync("UPDATE groups SET dm_id = ? WHERE hex(id) = ?", verdict.canonical, row.id);
          report.fixed++;
        } else {
          await db.runAsync("UPDATE groups SET membership_state = 4, dm_id = NULL WHERE hex(id) = ?", row.id);
          if (verdict.reason === "self") report.droppedSelf++;
          else report.droppedMalformed++;
        }
      }
      if (report.fixed + report.droppedSelf + report.droppedMalformed > 0) {
        await db.execAsync("PRAGMA wal_checkpoint(TRUNCATE);");
      }
    } finally {
      await db.closeAsync();
    }

    if (report.fixed + report.droppedSelf + report.droppedMalformed === 0) {
      await FileSystem.deleteAsync(`file://${dir}`, { idempotent: true }).catch(() => {});
      return { path: databasePath, cleanupDir: null, report };
    }
    return { path: copy, cleanupDir: dir, report };
  } catch (e) {
    await FileSystem.deleteAsync(`file://${dir}`, { idempotent: true }).catch(() => {});
    throw e;
  }
}
