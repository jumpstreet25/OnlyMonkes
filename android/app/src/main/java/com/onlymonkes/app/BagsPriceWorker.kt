package com.onlymonkes.app

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Re-prices the My Bags widget from DexScreener (free, no key, one call for up to 30 coins).
 * The snapshot's `px` is the bot's price for the coin (SOL per token) and `pct` the % from the
 * average buy price at that moment. DexScreener's `priceNative` on a SOL pair is the same unit,
 * so the new % is (1 + pct) * now / px - 1, and `px` moves to now. A 50x move either way is a
 * unit flip (or a bag in another base), not a price, and leaves that bag as it was.
 */
class BagsPriceWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    override fun doWork(): Result {
        val ctx = applicationContext
        val snap = BagsWidgetProvider.readSnapshot(ctx)
        val bags = snap.optJSONArray("bags") ?: return Result.success()
        if (snap.optBoolean("locked", false) || bags.length() == 0) return Result.success()

        val mints = ArrayList<String>()
        for (i in 0 until bags.length()) {
            val b = bags.getJSONObject(i)
            val m = b.optString("mint")
            if (b.optBoolean("live", false) && MINT.matches(m)) mints.add(m)
        }
        if (mints.isEmpty()) return Result.success()

        val prices = HashMap<String, Double>()
        try {
            for (chunk in mints.chunked(30)) {
                val conn = URL(DEX + chunk.joinToString(",")).openConnection() as HttpURLConnection
                conn.connectTimeout = 10_000
                conn.readTimeout = 10_000
                try {
                    if (conn.responseCode != 200) return Result.retry()
                    val pairs = JSONArray(conn.inputStream.bufferedReader().use { it.readText() })
                    val liq = HashMap<String, Double>()
                    for (i in 0 until pairs.length()) {
                        val p = pairs.optJSONObject(i) ?: continue
                        val mint = p.optJSONObject("baseToken")?.optString("address") ?: continue
                        if (p.optJSONObject("quoteToken")?.optString("address") != SOL) continue
                        val native = p.optString("priceNative").toDoubleOrNull() ?: continue
                        if (native <= 0) continue
                        val l = p.optJSONObject("liquidity")?.optDouble("usd", 0.0) ?: 0.0
                        if (l >= (liq[mint] ?: -1.0)) { liq[mint] = l; prices[mint] = native }
                    }
                } finally { conn.disconnect() }
            }
        } catch (_: Throwable) {
            return Result.retry()
        }
        if (prices.isEmpty()) return Result.success()

        var wSum = 0.0
        var wPct = 0.0
        for (i in 0 until bags.length()) {
            val b = bags.getJSONObject(i)
            val px = b.optDouble("px", 0.0)
            val now = prices[b.optString("mint")]
            if (now != null && px > 0) {
                val r = now / px
                if (r < 50 && r > 1.0 / 50) {
                    b.put("pct", (1 + b.optDouble("pct", 0.0) / 100) * r * 100 - 100)
                    b.put("px", now)
                }
            }
            val w = b.optDouble("w", 0.0)
            if (w > 0) { wSum += w; wPct += w * b.optDouble("pct", 0.0) }
        }
        if (wSum > 0) snap.put("avgPct", wPct / wSum)
        snap.put("updatedAt", System.currentTimeMillis())
        ctx.getSharedPreferences(ChatWidgetProvider.PREFS, Context.MODE_PRIVATE).edit()
            .putString(BagsWidgetProvider.KEY, snap.toString()).apply()
        BagsWidgetProvider.refreshAll(ctx)
        return Result.success()
    }

    companion object {
        const val WORK = "onlymonkes_bags_widget_prices"
        private const val DEX = "https://api.dexscreener.com/tokens/v1/solana/"
        private const val SOL = "So11111111111111111111111111111111111111112"
        private val MINT = Regex("^[1-9A-HJ-NP-Za-km-z]{32,44}$")
    }
}
