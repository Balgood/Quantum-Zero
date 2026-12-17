package com.clankwidget.app

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class TokenSnapshot(
    val name: String,
    val symbol: String,
    val price: String,
    val change: String,
    val volume: String
)

object ClankData {
    private const val PREFS = "clankwidget"
    private const val API = "https://www.clanker.world/api/tokens/trending?chainId=8453&limit=10"

    fun saveConfig(context: Context, json: JSONObject) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.edit()
            .putString("platform", json.optString("platform", "android"))
            .putString("layout", json.optString("layout", "compact"))
            .putString("accent", json.optString("accent", "lime"))
            .putBoolean("showChange", json.optBoolean("showChange", true))
            .putBoolean("showVolume", json.optBoolean("showVolume", true))
            .putString("chainId", "8453")
            .apply()
    }

    fun config(context: Context): JSONObject {
        val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return JSONObject().apply {
            put("layout", p.getString("layout", "compact"))
            put("accent", p.getString("accent", "lime"))
            put("showChange", p.getBoolean("showChange", true))
            put("showVolume", p.getBoolean("showVolume", true))
        }
    }

    fun cached(context: Context): TokenSnapshot? {
        val p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val symbol = p.getString("symbol", null) ?: return null
        return TokenSnapshot(
            p.getString("name", symbol) ?: symbol,
            symbol,
            p.getString("price", "—") ?: "—",
            p.getString("change", "—") ?: "—",
            p.getString("volume", "—") ?: "—"
        )
    }

    suspend fun refresh(context: Context): Result<TokenSnapshot> = withContext(Dispatchers.IO) {
        try {
            val connection = (URL(API).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 12000
                readTimeout = 12000
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "ClankWidget-Android/1.0")
            }
            val body = try {
                if (connection.responseCode !in 200..299) error("Clanker API HTTP ${connection.responseCode}")
                connection.inputStream.bufferedReader().use { it.readText() }
            } finally {
                connection.disconnect()
            }
            val root = JSONObject(body)
            val rows = findArray(root) ?: error("No token list in Clanker response")
            if (rows.length() == 0) error("No trending tokens returned")
            val token = rows.optJSONObject(0) ?: error("Invalid token data")
            val nested = token.optJSONObject("token")
                ?: token.optJSONObject("tokenData")
                ?: token.optJSONObject("baseToken")
                ?: token
            val market = token.optJSONObject("market")
                ?: token.optJSONObject("marketData")
                ?: nested.optJSONObject("market")
                ?: JSONObject()
            val attributes = token.optJSONObject("attributes")
                ?: token.optJSONObject("pool")?.optJSONObject("attributes")
                ?: JSONObject()
            val priceChanges = attributes.optJSONObject("price_change_percentage")
                ?: attributes.optJSONObject("priceChangePercentage")
                ?: JSONObject()
            val volumeUsd = attributes.optJSONObject("volume_usd")
                ?: attributes.optJSONObject("volumeUsd")
                ?: JSONObject()
            val name = first(nested, "name", "tokenName", "token_name")
                .ifBlank { first(token, "name", "tokenName", "token_name", "symbol") }
                .ifBlank { "Clanker token" }
            val symbol = first(nested, "symbol", "ticker", "tokenSymbol")
                .ifBlank { first(token, "symbol", "ticker") }
                .ifBlank { "TOKEN" }
            val price = money(first(market, "priceUsd", "priceUSD", "price")
                .ifBlank { first(token, "priceUsd", "priceUSD", "price") }
                .ifBlank { first(attributes, "base_token_price_usd", "token_price_usd") })
            val changeRaw = first(market, "priceChange24h", "priceChange24hPercent", "change24h")
                .ifBlank { first(token, "priceChange24h", "priceChange24hPercent", "change24h") }
                .ifBlank { first(priceChanges, "h24", "24h") }
            val volume = money(first(market, "volume24h", "volume24hUsd", "volumeUSD24h", "volume")
                .ifBlank { first(token, "volume24h", "volume24hUsd", "volumeUSD24h") }
                .ifBlank { first(volumeUsd, "h24", "24h") })
            val snapshot = TokenSnapshot(name, symbol, price, percent(changeRaw), volume)
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("name", snapshot.name)
                .putString("symbol", snapshot.symbol)
                .putString("price", snapshot.price)
                .putString("change", snapshot.change)
                .putString("volume", snapshot.volume)
                .putLong("updatedAt", System.currentTimeMillis())
                .apply()
            Result.success(snapshot)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    private fun findArray(root: JSONObject): JSONArray? {
        for (key in listOf("tokens", "results", "items", "trending", "data")) {
            val value = root.opt(key)
            if (value is JSONArray) return value
            if (value is JSONObject) findArray(value)?.let { return it }
        }
        return null
    }

    private fun first(obj: JSONObject, vararg keys: String): String {
        for (key in keys) {
            val value = obj.opt(key)
            if (value != null && value != JSONObject.NULL && value.toString().isNotBlank()) return value.toString()
        }
        return ""
    }

    private fun money(raw: String): String {
        val value = raw.toDoubleOrNull() ?: return "—"
        return when {
            kotlin.math.abs(value) >= 1_000_000_000 -> "$" + "%.2fB".format(value / 1_000_000_000)
            kotlin.math.abs(value) >= 1_000_000 -> "$" + "%.2fM".format(value / 1_000_000)
            kotlin.math.abs(value) >= 1_000 -> "$" + "%.1fK".format(value / 1_000)
            value < 1 -> "$" + "%.5g".format(value)
            else -> "$" + "%.2f".format(value)
        }
    }

    private fun percent(raw: String): String {
        val value = raw.toDoubleOrNull() ?: return "—"
        return (if (value > 0) "+" else "") + "%.2f%%".format(value)
    }
}
