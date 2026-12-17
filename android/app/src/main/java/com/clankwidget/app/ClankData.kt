package com.clankwidget.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.DecimalFormat
import java.text.DecimalFormatSymbols
import java.math.BigDecimal
import java.math.MathContext
import java.util.Locale

data class TokenSnapshot(
    val name: String,
    val symbol: String,
    val address: String,
    val imageUrl: String,
    val price: String,
    val change1h: String,
    val change4h: String,
    val change12h: String,
    val change24h: String,
    val volume: String,
    val liquidity: String,
    val marketCap: String
)

object ClankData {
    private const val PREFS = "clankwidget"
    // Use the same dashboard endpoint as the website. This keeps ranking, metadata,
    // image URLs and market fields in sync with the Trending table in ClankWidget.
    private const val DASHBOARD = "https://quantum-zero.pages.dev/api/dashboard?chainId=8453"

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

    fun cached(context: Context): List<TokenSnapshot> {
        val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("trending", null)
            ?: return emptyList()
        return try {
            val array = JSONArray(raw)
            (0 until array.length()).mapNotNull { index ->
                val item = array.optJSONObject(index) ?: return@mapNotNull null
                TokenSnapshot(
                    name = item.optString("name"),
                    symbol = item.optString("symbol"),
                    address = item.optString("address"),
                    imageUrl = item.optString("imageUrl"),
                    price = item.optString("price", "—"),
                    change1h = item.optString("change1h", "—"),
                    change4h = item.optString("change4h", "—"),
                    change12h = item.optString("change12h", "—"),
                    change24h = item.optString("change24h", "—"),
                    volume = item.optString("volume", "—"),
                    liquidity = item.optString("liquidity", "—"),
                    marketCap = item.optString("marketCap", "—")
                )
            }
        } catch (_: Exception) { emptyList() }
    }

    fun cachedLogo(context: Context, token: TokenSnapshot): Bitmap? {
        val key = token.address.lowercase(Locale.US).ifBlank { return null }
        val file = java.io.File(context.filesDir, "logo_$key.png")
        return if (file.exists()) BitmapFactory.decodeFile(file.absolutePath) else null
    }

    suspend fun refresh(context: Context): Result<List<TokenSnapshot>> = withContext(Dispatchers.IO) {
        try {
            val connection = (URL(DASHBOARD).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 15000
                readTimeout = 20000
                setRequestProperty("Accept", "application/json")
                setRequestProperty("User-Agent", "ClankWidget-Android/2.0")
            }
            val body = try {
                val code = connection.responseCode
                if (code !in 200..299) {
                    val detail = connection.errorStream?.bufferedReader()?.use { it.readText() }?.take(180).orEmpty()
                    error("ClankWidget website API HTTP $code ${detail}")
                }
                connection.inputStream.bufferedReader().use { it.readText() }
            } finally { connection.disconnect() }

            val payload = JSONObject(body)
            val trending = payload.optJSONObject("trending")
                ?: error("Website response has no trending feed.")
            val rows = trending.optJSONArray("trending")
                ?: trending.optJSONArray("data")
                ?: error("Website returned no Trending token list.")
            val included = trending.optJSONArray("included") ?: payload.optJSONArray("included")
            val related = mutableMapOf<String, JSONObject>()
            if (included != null) for (i in 0 until included.length()) {
                val item = included.optJSONObject(i) ?: continue
                related[item.optString("id")] = item
            }

            val tokens = (0 until rows.length()).mapNotNull { index ->
                val row = rows.optJSONObject(index) ?: return@mapNotNull null
                normalize(row, related)
            }.filter { it.name.isNotBlank() && it.symbol.isNotBlank() && it.address.isNotBlank() }
                .take(24)

            if (tokens.isEmpty()) error("Trending feed loaded, but no complete token metadata was returned.")

            val stored = JSONArray()
            tokens.forEach { token ->
                stored.put(JSONObject().apply {
                    put("name", token.name); put("symbol", token.symbol); put("address", token.address)
                    put("imageUrl", token.imageUrl); put("price", token.price)
                    put("change1h", token.change1h); put("change4h", token.change4h)
                    put("change12h", token.change12h); put("change24h", token.change24h)
                    put("volume", token.volume); put("liquidity", token.liquidity)
                    put("marketCap", token.marketCap)
                })
            }
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("trending", stored.toString())
                .putLong("updatedAt", System.currentTimeMillis())
                .apply()

            // Cache the exact image URL metadata supplied by the website, with its
            // own IPFS gateway normalization matching the website's image helper.
            tokens.take(6).forEach { token -> cacheLogo(context, token) }
            Result.success(tokens)
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    private fun normalize(row: JSONObject, related: Map<String, JSONObject>): TokenSnapshot? {
        val token = row.optJSONObject("token") ?: row.optJSONObject("tokenData")
            ?: row.optJSONObject("token_data") ?: row.optJSONObject("baseToken")
            ?: row.optJSONObject("base_token") ?: JSONObject()
        val attrs = row.optJSONObject("attributes")
            ?: row.optJSONObject("pool")?.optJSONObject("attributes") ?: JSONObject()
        val relationship = row.optJSONObject("relationships")?.optJSONObject("base_token")?.optJSONObject("data")
        val linked = relationship?.optString("id")?.let { related[it] } ?: JSONObject()
        val linkedAttrs = linked.optJSONObject("attributes") ?: JSONObject()
        val market = row.optJSONObject("market") ?: row.optJSONObject("marketData")
            ?: row.optJSONObject("poolMarketData") ?: token.optJSONObject("market") ?: JSONObject()

        val address = pick(token, "address", "tokenAddress", "token_address", "contractAddress", "contract_address")
            .ifBlank { pick(row, "address", "tokenAddress", "token_address", "contractAddress", "contract_address") }
            .ifBlank { pick(linkedAttrs, "address", "token_address", "tokenAddress", "contract_address") }
            .ifBlank { Regex("0x[a-fA-F0-9]{40}").find(relationship?.optString("id").orEmpty())?.value.orEmpty() }
        val symbol = pick(token, "symbol", "ticker", "tokenSymbol", "token_symbol")
            .ifBlank { pick(row, "symbol", "ticker", "tokenSymbol", "token_symbol") }
            .ifBlank { pick(linkedAttrs, "symbol", "ticker", "tokenSymbol", "token_symbol") }
        val name = pick(token, "name", "tokenName", "token_name")
            .ifBlank { pick(row, "name", "tokenName", "token_name") }
            .ifBlank { pick(linkedAttrs, "name", "tokenName", "token_name") }
            .ifBlank { symbol }

        val metadata = token.optJSONObject("metadata") ?: row.optJSONObject("metadata") ?: JSONObject()
        var image = pickImage(token, "img_url", "imgUrl", "image_url", "imageUrl", "token_image", "tokenImage", "logo_url", "logoUrl", "logoURI", "image", "logo")
            .ifBlank { pickImage(row, "img_url", "imgUrl", "image_url", "imageUrl", "token_image", "tokenImage", "logo_url", "logoUrl", "logoURI", "image", "logo") }
            .ifBlank { pickImage(metadata, "image", "image_url", "imageUrl", "image_uri", "imageUri", "media", "img_url") }
        if (image.startsWith("ipfs://")) image = "https://www.clanker.world/ipfs/" + image.removePrefix("ipfs://").removePrefix("ipfs/")
        if (image.startsWith("ar://")) image = "https://arweave.net/" + image.removePrefix("ar://")

        val changes = attrs.optJSONObject("price_change_percentage")
            ?: attrs.optJSONObject("priceChangePercentage") ?: JSONObject()
        val volumes = attrs.optJSONObject("volume_usd") ?: attrs.optJSONObject("volumeUsd") ?: JSONObject()
        val price = pick(market, "priceUsd", "priceUSD", "price", "tokenPrice")
            .ifBlank { pick(row, "priceUsd", "priceUSD", "price") }
            .ifBlank { pick(token, "priceUsd", "price") }
            .ifBlank { pick(attrs, "base_token_price_usd", "token_price_usd") }
        val change1h = pick(changes, "h1", "1h")
        val change4h = pick(changes, "h4", "4h")
        val change12h = pick(changes, "h12", "12h")
        val change24h = pick(changes, "h24", "24h")
            .ifBlank { pick(row, "priceChange24h", "priceChange24hPercent", "change24h") }
        val volume = pick(market, "volume24h", "volume24hUsd", "volumeUSD24h", "volume")
            .ifBlank { pick(row, "volume24h", "volume24hUsd", "volumeUSD24h") }
            .ifBlank { pick(volumes, "h24", "24h") }
        val liquidity = pick(market, "liquidity", "liquidityUsd", "liquidityUSD")
            .ifBlank { pick(row, "liquidity", "liquidityUsd") }
            .ifBlank { pick(attrs, "reserve_in_usd", "liquidity_usd") }
        val cap = pick(market, "marketCap", "marketCapUsd", "fdv", "fdvUsd")
            .ifBlank { pick(row, "marketCap", "marketCapUsd", "fdv") }
            .ifBlank { pick(attrs, "market_cap_usd", "fdv_usd") }

        if (name.isBlank() || symbol.isBlank() || address.isBlank()) return null
        return TokenSnapshot(name, symbol, address, image, cash(price), pct(change1h), pct(change4h),
            pct(change12h), pct(change24h), cash(volume), cash(liquidity), cash(cap))
    }

    private fun pickImage(obj: JSONObject, vararg keys: String): String {
        for (key in keys) {
            val value = obj.opt(key) ?: continue
            if (value == JSONObject.NULL) continue
            if (value is JSONObject) {
                val nested = pick(value, "url", "uri", "src")
                if (nested.isNotBlank()) return nested
            } else if (value !is JSONArray && value.toString().isNotBlank()) {
                return value.toString()
            }
        }
        return ""
    }

    private fun pick(obj: JSONObject, vararg keys: String): String {
        for (key in keys) {
            val value = obj.opt(key) ?: continue
            if (value == JSONObject.NULL) continue
            if (value is JSONObject) {
                val nested = pick(value, "usd", "value", "h24", "24h")
                if (nested.isNotBlank()) return nested
            } else if (value !is JSONArray && value.toString().isNotBlank()) return value.toString()
        }
        return ""
    }

    private fun number(raw: String): Double? = raw.replace(",", "").replace("$", "").replace("%", "").trim().toDoubleOrNull()

    private fun cash(raw: String): String {
        val value = number(raw) ?: return "—"
        if (!value.isFinite()) return "—"
        val abs = kotlin.math.abs(value)
        return when {
            abs >= 1_000_000_000 -> "$" + fixed(value / 1_000_000_000, 2) + "B"
            abs >= 1_000_000 -> "$" + fixed(value / 1_000_000, 2) + "M"
            abs >= 1_000 -> "$" + fixed(value / 1_000, 1) + "K"
            abs >= 1 -> "$" + DecimalFormat("#,##0.##", DecimalFormatSymbols(Locale.US)).format(value)
            else -> "$" + BigDecimal.valueOf(value).round(MathContext(3)).stripTrailingZeros().toPlainString()
        }
    }

    private fun fixed(value: Double, digits: Int): String =
        DecimalFormat("0." + "0".repeat(digits), DecimalFormatSymbols(Locale.US)).format(value)

    private fun pct(raw: String): String {
        val value = number(raw) ?: return "—"
        if (!value.isFinite()) return "—"
        return (if (value > 0) "+" else "") + fixed(value, 2) + "%"
    }

    private fun cacheLogo(context: Context, token: TokenSnapshot) {
        if (token.imageUrl.isBlank() || !token.imageUrl.startsWith("https://")) return
        val key = token.address.lowercase(Locale.US)
        val file = java.io.File(context.filesDir, "logo_$key.png")
        if (file.exists()) return
        try {
            val connection = (URL(token.imageUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 7000; readTimeout = 7000
                setRequestProperty("User-Agent", "ClankWidget-Android/2.0")
            }
            try {
                val bitmap = connection.inputStream.use { BitmapFactory.decodeStream(it) } ?: return
                file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 90, it) }
                bitmap.recycle()
            } finally { connection.disconnect() }
        } catch (_: Exception) { /* Keep the token's symbol fallback if its image is unavailable. */ }
    }
}
