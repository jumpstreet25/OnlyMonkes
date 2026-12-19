package com.onlymonkes.app

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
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

        private fun pctText(p: Double): String = String.format(Locale.US, "%s%.1f%%", if (p > 0) "+" else "", p)

        private fun pill(p: Double): Int = when {
            p > 0.05 -> R.drawable.om_bags_pill_up
            p < -0.05 -> R.drawable.om_bags_pill_down
            else -> R.drawable.om_bags_pill_flat
        }

        private fun render(context: Context, manager: AppWidgetManager, ids: IntArray) {
            val snap = readSnapshot(context)
            val bags = snap.optJSONArray("bags")
            val locked = snap.optBoolean("locked", false)
            val views = RemoteViews(context.packageName, R.layout.om_bags_widget)

            ROWS.forEachIndexed { i, (row, sym, pct) ->
                val b = if (!locked) bags?.optJSONObject(i) else null
                if (b == null) {
                    views.setViewVisibility(row, View.GONE)
                } else {
                    val p = b.optDouble("pct", 0.0)
                    views.setViewVisibility(row, View.VISIBLE)
                    views.setTextViewText(sym, "$" + b.optString("sym"))
                    views.setTextViewText(pct, pctText(p))
                    views.setInt(pct, "setBackgroundResource", pill(p))
                }
            }

            val hasBags = !locked && (bags?.length() ?: 0) > 0
            if (hasBags && snap.has("avgPct")) {
                val avg = snap.optDouble("avgPct", 0.0)
                views.setTextViewText(R.id.bags_avg, "avg " + pctText(avg))
                views.setInt(R.id.bags_avg, "setBackgroundResource", pill(avg))
                views.setViewVisibility(R.id.bags_avg, View.VISIBLE)
            } else {
                views.setViewVisibility(R.id.bags_avg, View.GONE)
            }
            views.setViewVisibility(R.id.bags_empty, if (hasBags) View.GONE else View.VISIBLE)
            views.setTextViewText(
                R.id.bags_empty,
                when {
                    locked -> "🔒 Unlock OnlyMonkes to see your bags"
                    snap.has("bags") -> "No open bags"
                    else -> context.getString(R.string.om_bags_empty)
                },
            )
            val at = snap.optLong("updatedAt", 0L)
            views.setTextViewText(
                R.id.bags_updated,
                if (hasBags && at > 0) "% vs avg buy · " + DateFormat.getTimeInstance(DateFormat.SHORT).format(Date(at)) else "",
            )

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
