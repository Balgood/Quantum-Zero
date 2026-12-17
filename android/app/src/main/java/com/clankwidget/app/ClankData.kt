package com.clankwidget.app

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.net.HttpURLConnection
import java.net.URL
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.util.Locale

data class TokenSnapshot(
    val name: String,
    val symbol: String,
    val price: String,
    val change: String,
    val volume: String
)

object ClankData {
    private const val PREFS = "clankwidget"
    private const val API = "https://www.clanker.world/api/tokens/trending"

    fun saveConfig(context: Context, json: JSONObject) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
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
        val symbol = p.getString("symbol", null)?.takeIf { it.isNotBlank() } ?: return null
        val name = p.getString("name", null)?.takeIf { it.isNotBlank() } ?: return null
        return TokenSnapshot(
            name, symbol,
            p.getString("price", "—") ?: "—",
            p.getString("change", "—") ?: "—",
            p.getString("volume", "—") ?: "—"
        )
    }

    suspend fun refresh(context: Context): Result<TokenSnapshot> = withContext(Dispatchers.IO) {
        try {
            val connection = (URL(API).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 15000
                readTimeout = 15000
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "ClankWidget-Android/1.1")
            }
            val body = try {
                val code = connection.responseCode
                if (code !in 200..299) error("Clanker API HTTP $code")
                connection.inputStream.bufferedReader().use { it.readText() }
            } finally {
                connection.disconnect()
            }

            val parsed = JSONTokener(body).nextValue()
            val candidates = findTokenObjects(parsed)
            val token = candidates.firstOrNull { hasIdentity(it) }
                ?: error("Clanker returned data, but no token name/symbol was found. Check API response.")
            val nested = token.optJSONObject("token")
                ?: token.optJSONObject("tokenData")
                ?: token.optJSONObject("baseToken")
                ?: token.optJSONObject("tokenInfo")
                ?: token
            val market = token.optJSONObject("market")
                ?: token.optJSONObject("marketData")
                ?: nested.optJSONObject("market")
                ?: token.optJSONObject("pool")
                ?: JSONObject()

            val name = pick(nested, "name", "tokenName", "token_name", "nameWithSymbol")
                .ifBlank { pick(token, "name", "tokenName", "token_name") }
            val symbol = pick(nested, "symbol", "ticker", "tokenSymbol", "token_symbol")
                .ifBlank { pick(token, "symbol", "ticker", "tokenSymbol") }
            if (name.isBlank() || symbol.isBlank()) error("Token metadata is incomplete; refusing to display placeholder data.")

            val priceRaw = pick(market, "priceUsd", "priceUSD", "price_usd", "usdPrice", "price")
                .ifBlank { pick(token, "priceUsd", "priceUSD", "price_usd", "usdPrice") }
            val changeRaw = pick(market, "priceChange24h", "priceChange24hPercent", "change24h", "price_change_24h")
                .ifBlank { pick(token, "priceChange24h", "priceChange24hPercent", "change24h", "price_change_24h") }
            val volumeRaw = pick(market, "volume24h", "volume24hUsd", "volumeUSD24h", "volume_24h_usd", "volume")
                .ifBlank { pick(token, "volume24h", "volume24hUsd", "volumeUSD24h", "volume_24h_usd") }

            val snapshot = TokenSnapshot(
                name = name,
                symbol = symbol,
                price = formatPrice(priceRaw),
                change = formatPercent(changeRaw),
                volume = formatMoney(volumeRaw)
            )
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

    private fun findTokenObjects(value: Any?, depth: Int = 0): List<JSONObject> {
        if (depth > 7) return emptyList()
        return when (value) {
            is JSONArray -> (0 until value.length()).flatMap { findTokenObjects(value.opt(it), depth + 1) }
            is JSONObject -> {
                val own = listOf(value)
                val nested = value.keys().asSequence()
                    .mapNotNull { key -> value.opt(key) }
                    .filter { it is JSONObject || it is JSONArray }
                    .flatMap { findTokenObjects(it, depth + 1).asSequence() }
                    .toList()
                own + nested
            }
            else -> emptyList()
        }
    }

    private fun hasIdentity(obj: JSONObject): Boolean {
        val token = obj.optJSONObject("token") ?: obj.optJSONObject("tokenData") ?: obj
        val name = pick(token, "name", "tokenName", "token_name")
            .ifBlank { pick(obj, "name", "tokenName", "token_name") }
        val symbol = pick(token, "symbol", "ticker", "tokenSymbol")
            .ifBlank { pick(obj, "symbol", "ticker", "tokenSymbol") }
        return name.isNotBlank() && symbol.isNotBlank()
    }

    private fun pick(obj: JSONObject, vararg keys: String): String {
        for (key in keys) {
            val value = obj.opt(key) ?: continue
            if (value == JSONObject.NULL) continue
            if (value is JSONObject) {
                val nested = pick(value, "usd", "value", "h24", "24h")
                if (nested.isNotBlank()) return nested
            } else if (value !is JSONArray && value.toString().isNotBlank()) {
                return value.toString()
            }
        }
        return ""
    }

    private fun number(raw: String): Double? =
        raw.replace(",", "").replace("$", "").replace("%", "").trim().toDoubleOrNull()

    private fun formatPrice(raw: String): String {
        val value = number(raw) ?: return "—"
        if (!value.isFinite() || value < 0) return "—"
        return "$" + DecimalFormat("0.################", DecimalFormatSymbols(Locale.US)).format(value)
    }

    private fun formatMoney(raw: String): String {
        val value = number(raw) ?: return "—"
        if (!value.isFinite() || value < 0) return "—"
        val pattern = when {
            value >= 1_000_000_000 -> "0.00B"
            value >= 1_000_000 -> "0.00M"
            value >= 1_000 -> "0.0K"
            else -> "0.00"
        }
        val divisor = when {
            value >= 1_000_000_000 -> 1_000_000_000.0
            value >= 1_000_000 -> 1_000_000.0
            value >= 1_000 -> 1_000.0
            else -> 1.0
        }
        return "$" + DecimalFormat(pattern, DecimalFormatSymbols(Locale.US)).format(value / divisor)
    }

    private fun formatPercent(raw: String): String {
        val value = number(raw) ?: return "—"
        if (!value.isFinite()) return "—"
        return (if (value > 0) "+" else "") +
            DecimalFormat("0.00", DecimalFormatSymbols(Locale.US)).format(value) + "%"
    }
}
