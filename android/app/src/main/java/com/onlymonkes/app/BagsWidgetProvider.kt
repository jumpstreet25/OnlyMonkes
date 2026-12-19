package com.onlymonkes.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import org.json.JSONArray
import android.net.Uri
import android.view.View
import android.widget.RemoteViews
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import org.json.JSONObject
import java.text.DateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * My Bags home-screen widget (3.1): every open bag's % from its average buy price, cartoon blue.
 * JS writes a snapshot through OmWidget.updateBags (the bot's /portfolio, already in the app);
 * while a widget is placed, BagsPriceWorker re-prices it from DexScreener every ~15 min (the
 * Android minimum), so it stays a glance, not a ticker. Percentages only — no amounts — and
 * nothing is shown while the app lock is on.
 */
class BagsWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        render(context, manager, ids)
    }

    override fun onReceive(context: Context, intent: Intent) {
        val step = when (intent.action) { ACTION_NEXT -> 1; ACTION_PREV -> -1; else -> 0 }
        if (step != 0) {
            val prefs = context.getSharedPreferences(ChatWidgetProvider.PREFS, Context.MODE_PRIVATE)
            val page = ((prefs.getInt(PAGE_KEY, 0) + step) % PAGES + PAGES) % PAGES
            prefs.edit().putInt(PAGE_KEY, page).apply()
            refreshAll(context)
            return
        }
        super.onReceive(context, intent)
    }

    override fun onEnabled(context: Context) {
        val request = PeriodicWorkRequestBuilder<BagsPriceWorker>(15, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .build()
        WorkManager.getInstance(context)
            .enqueueUniquePeriodicWork(BagsPriceWorker.WORK, ExistingPeriodicWorkPolicy.KEEP, request)
    }

    override fun onDisabled(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(BagsPriceWorker.WORK)
    }

    companion object {
        const val KEY = "bags"
        private const val PAGE_KEY = "bags_page"
        private const val PAGES = 3
        private const val ACTION_NEXT = "com.onlymonkes.app.BAGS_PAGE_NEXT"
        private const val ACTION_PREV = "com.onlymonkes.app.BAGS_PAGE_PREV"
        private val TITLES = listOf("My Bags", "Signals", "Paper")
        private val EMPTY = listOf("No open bags", "No signals yet", "No paper trades yet")
        private val ROWS = listOf(
            Triple(R.id.bag0_row, R.id.bag0_sym, R.id.bag0_pct),
            Triple(R.id.bag1_row, R.id.bag1_sym, R.id.bag1_pct),
            Triple(R.id.bag2_row, R.id.bag2_sym, R.id.bag2_pct),
            Triple(R.id.bag3_row, R.id.bag3_sym, R.id.bag3_pct),
            Triple(R.id.bag4_row, R.id.bag4_sym, R.id.bag4_pct),
        )

        fun refreshAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, BagsWidgetProvider::class.java))
            if (ids.isNotEmpty()) render(context, manager, ids)
        }

        fun readSnapshot(context: Context): JSONObject = try {
            JSONObject(context.getSharedPreferences(ChatWidgetProvider.PREFS, Context.MODE_PRIVATE).getString(KEY, "{}") ?: "{}")
        } catch (_: Throwable) { JSONObject() }

        private fun pager(context: Context, action: String, code: Int): PendingIntent =
            PendingIntent.getBroadcast(
                context, code,
                Intent(context, BagsWidgetProvider::class.java).setAction(action),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )

        private fun pctText(p: Double): String = String.format(Locale.US, "%s%.1f%%", if (p > 0) "+" else "", p)

        private fun pill(p: Double): Int = when {
            p > 0.05 -> R.drawable.om_bags_pill_up
            p < -0.05 -> R.drawable.om_bags_pill_down
            else -> R.drawable.om_bags_pill_flat
        }

        private fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
            val snap = readSnapshot(context)
            val prefs = context.getSharedPreferences(ChatWidgetProvider.PREFS, Context.MODE_PRIVATE)
            val page = prefs.getInt(PAGE_KEY, 0).coerceIn(0, PAGES - 1)
            val locked = snap.optBoolean("locked", false)
            val views = RemoteViews(context.packageName, R.layout.om_bags_widget)

            // Rows for this page: (left text, pill text, pill drawable).
            val rows = ArrayList<Triple<String, String, Int>>()
            var head = ""
            var head2 = 0
            var at = 0L
            var known = false
            if (!locked) {
                if (page == 0) {
                    val bags = snap.optJSONArray("bags")
                    known = snap.has("bags")
                    at = snap.optLong("updatedAt", 0L)
                    for (i in 0 until minOf(ROWS.size, bags?.length() ?: 0)) {
                        val b = bags!!.getJSONObject(i)
                        val p = b.optDouble("pct", 0.0)
                        rows.add(Triple("$" + b.optString("sym"), pctText(p), pill(p)))
                    }
                    if (rows.isNotEmpty() && snap.has("avgPct")) {
                        val avg = snap.optDouble("avgPct", 0.0)
                        head = "avg " + pctText(avg); head2 = pill(avg)
                    }
                } else {
                    val pg = snap.optJSONObject(if (page == 1) "signals" else "paper")
                    known = pg != null
                    at = pg?.optLong("updatedAt", 0L) ?: 0L
                    val arr: JSONArray? = pg?.optJSONArray("rows")
                    for (i in 0 until minOf(ROWS.size, arr?.length() ?: 0)) {
                        val r = arr!!.getJSONObject(i)
                        val d = when (r.optString("tone")) { "up" -> R.drawable.om_bags_pill_up; "down" -> R.drawable.om_bags_pill_down; else -> R.drawable.om_bags_pill_flat }
                        rows.add(Triple(r.optString("sym"), r.optString("label"), d))
                    }
                    val h = pg?.optString("head").orEmpty()
                    if (h.isNotEmpty() && rows.isNotEmpty()) { head = h; head2 = R.drawable.om_bags_pill_flat }
                }
            }

            ROWS.forEachIndexed { i, (row, sym, pct) ->
                val r = rows.getOrNull(i)
                if (r == null) {
                    views.setViewVisibility(row, View.GONE)
                } else {
                    views.setViewVisibility(row, View.VISIBLE)
                    views.setTextViewText(sym, r.first)
                    views.setTextViewText(pct, r.second)
                    views.setInt(pct, "setBackgroundResource", r.third)
                }
            }

            views.setTextViewText(R.id.bags_title, TITLES[page])
            if (head.isNotEmpty()) {
                views.setTextViewText(R.id.bags_avg, head)
                views.setInt(R.id.bags_avg, "setBackgroundResource", head2)
                views.setViewVisibility(R.id.bags_avg, View.VISIBLE)
            } else {
                views.setViewVisibility(R.id.bags_avg, View.GONE)
            }
            val has = rows.isNotEmpty()
            views.setViewVisibility(R.id.bags_empty, if (has) View.GONE else View.VISIBLE)
            views.setTextViewText(
                R.id.bags_empty,
                when {
                    locked -> "🔒 Unlock OnlyMonkes to see this"
                    known -> EMPTY[page]
                    page == 0 -> context.getString(R.string.om_bags_empty)
                    else -> "Open MonkeTrades in the app to load this"
                },
            )
            val dots = (0 until PAGES).joinToString(" ") { if (it == page) "●" else "○" }
            views.setTextViewText(
                R.id.bags_updated,
                dots + if (has && at > 0) "   " + (if (page == 0) "% vs avg buy · " else "") + DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(at)) else "",
            )

            views.setOnClickPendingIntent(R.id.bags_prev, pager(context, ACTION_PREV, 9_205))
            views.setOnClickPendingIntent(R.id.bags_next, pager(context, ACTION_NEXT, 9_206))

            val intent = Intent(Intent.ACTION_VIEW, Uri.parse("onlymonkes://trading"))
                .setPackage(context.packageName)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            views.setOnClickPendingIntent(
                R.id.bags_root,
                PendingIntent.getActivity(context, 9_204, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE),
            )
            for (id in ids) manager.updateAppWidget(id, views)
        }
    }
}
