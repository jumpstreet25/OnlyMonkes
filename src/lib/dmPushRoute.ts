/**
 * Where a tapped DM push opens. The bot sends the sender's inbox id as `from` through Expo, and as
 * `senderInbox` when it goes straight through Google (FCM refuses a data key called `from`).
 * Without a valid id: the Messages list.
 */
export function dmPushRoute(data: Record<string, unknown>): string {
  for (const v of [data.from, data.senderInbox]) {
    if (typeof v === "string" && /^[0-9a-f]{64}$/i.test(v)) return `/dm/${v.toLowerCase()}`;
  }
  return "/dms";
}
