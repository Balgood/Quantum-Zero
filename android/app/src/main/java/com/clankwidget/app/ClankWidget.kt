package com.clankwidget.app

import android.content.Context
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.LocalSize
import androidx.glance.action.ActionParameters
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.defaultWeight
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import androidx.glance.ImageProvider

private val Canvas = Color(0xFF111614)
private val Muted = Color(0xFF89958F)
private val White = Color(0xFFF1F5F2)

class ClankWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Responsive(
        setOf(DpSize(180.dp, 100.dp), DpSize(300.dp, 210.dp), DpSize(300.dp, 300.dp))
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val tokens = ClankData.cached(context)
        val logos = tokens.take(5).associate { it.address to ClankData.cachedLogo(context, it) }
        provideContent {
            val accent = Color(0xFF00D992)
            val wide = LocalSize.current.width >= 250.dp
            val maxRows = if (wide) 3 else 2

            Column(
                modifier = GlanceModifier.fillMaxSize().background(ColorProvider(Canvas)).padding(12.dp),
                verticalAlignment = Alignment.Vertical.Top
            ) {
                Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.Vertical.CenterVertically) {
                    Text("●  CLANKER TRENDING", style = TextStyle(color = ColorProvider(accent), fontSize = 10.sp, fontWeight = FontWeight.Bold))
                    Spacer(modifier = GlanceModifier.width(6.dp))
                    Text("BASE", style = TextStyle(color = ColorProvider(Muted), fontSize = 8.sp))
                }
                Spacer(modifier = GlanceModifier.height(8.dp))
                if (tokens.isEmpty()) {
                    Text("Loading Clanker Trending…", style = TextStyle(color = ColorProvider(White), fontSize = 13.sp, fontWeight = FontWeight.Bold))
                    Text("Open ClankWidget to sync the live feed.", style = TextStyle(color = ColorProvider(Muted), fontSize = 9.sp))
                } else {
                    tokens.take(maxRows).forEachIndexed { index, token ->
                        Row(
                            modifier = GlanceModifier.fillMaxWidth().padding(vertical = 4.dp),
                            verticalAlignment = Alignment.Vertical.CenterVertically
                        ) {
                            val bitmap = logos[token.address]
                            if (bitmap != null) {
                                Image(provider = ImageProvider(bitmap), contentDescription = token.name,
                                    modifier = GlanceModifier.width(27.dp).height(27.dp))
                            } else {
                                Column(
                                    modifier = GlanceModifier.width(27.dp).height(27.dp).background(ColorProvider(Color(0xFF25332D))).padding(3.dp),
                                    horizontalAlignment = Alignment.Horizontal.CenterHorizontally,
                                    verticalAlignment = Alignment.Vertical.CenterVertically
                                ) {
                                    Text(token.symbol.take(2).uppercase(), style = TextStyle(color = ColorProvider(accent), fontSize = 9.sp, fontWeight = FontWeight.Bold))
                                }
                            }
                            Spacer(modifier = GlanceModifier.width(7.dp))
                            Column(modifier = GlanceModifier.defaultWeight()) {
                                Text(token.name, maxLines = 1, style = TextStyle(color = ColorProvider(White), fontSize = if (wide) 11.sp else 9.sp, fontWeight = FontWeight.Bold))
                                Text("$" + token.symbol, maxLines = 1, style = TextStyle(color = ColorProvider(Muted), fontSize = 8.sp))
                            }
                            Spacer(modifier = GlanceModifier.width(5.dp))
                            Column(horizontalAlignment = Alignment.Horizontal.End) {
                                Text(token.price, maxLines = 1, style = TextStyle(color = ColorProvider(White), fontSize = if (wide) 10.sp else 8.sp, fontWeight = FontWeight.Bold))
                                Text(token.change24h, maxLines = 1, style = TextStyle(color = ColorProvider(if (token.change24h.startsWith("-")) Color(0xFFFF7777) else accent), fontSize = 8.sp))
                            }
                        }
                        if (wide) {
                            Row(modifier = GlanceModifier.fillMaxWidth().padding(start = 34.dp, bottom = 1.dp)) {
                                Text("1H ", style = TextStyle(color = ColorProvider(Muted), fontSize = 7.sp))
                                Text(token.change1h, style = TextStyle(color = ColorProvider(White), fontSize = 7.sp))
                                Spacer(modifier = GlanceModifier.width(6.dp))
                                Text("4H ", style = TextStyle(color = ColorProvider(Muted), fontSize = 7.sp))
                                Text(token.change4h, style = TextStyle(color = ColorProvider(White), fontSize = 7.sp))
                                Spacer(modifier = GlanceModifier.width(6.dp))
                                Text("12H ", style = TextStyle(color = ColorProvider(Muted), fontSize = 7.sp))
                                Text(token.change12h, style = TextStyle(color = ColorProvider(White), fontSize = 7.sp))
                                Spacer(modifier = GlanceModifier.width(6.dp))
                                Text("24H ", style = TextStyle(color = ColorProvider(Muted), fontSize = 7.sp))
                                Text(token.change24h, style = TextStyle(color = ColorProvider(if (token.change24h.startsWith("-")) Color(0xFFFF7777) else accent), fontSize = 7.sp))
                            }
                            Row(modifier = GlanceModifier.fillMaxWidth().padding(start = 34.dp, bottom = 2.dp)) {
                                Text("VOL ", style = TextStyle(color = ColorProvider(Muted), fontSize = 7.sp))
                                Text(token.volume, style = TextStyle(color = ColorProvider(White), fontSize = 7.sp))
                                Spacer(modifier = GlanceModifier.width(7.dp))
                                Text("LIQ ", style = TextStyle(color = ColorProvider(Muted), fontSize = 7.sp))
                                Text(token.liquidity, style = TextStyle(color = ColorProvider(White), fontSize = 7.sp))
                                Spacer(modifier = GlanceModifier.width(7.dp))
                                Text("MCAP ", style = TextStyle(color = ColorProvider(Muted), fontSize = 7.sp))
                                Text(token.marketCap, style = TextStyle(color = ColorProvider(White), fontSize = 7.sp))
                            }
                        }
                    }
                }
                Spacer(modifier = GlanceModifier.height(4.dp))
                Row(modifier = GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.Vertical.CenterVertically) {
                    Text("CLANKER.WORLD DATA", style = TextStyle(color = ColorProvider(Muted), fontSize = 7.sp))
                    Spacer(modifier = GlanceModifier.width(6.dp))
                    Text("↻ REFRESH", modifier = GlanceModifier.clickable(actionRunCallback<RefreshWidgetAction>()),
                        style = TextStyle(color = ColorProvider(accent), fontSize = 8.sp, fontWeight = FontWeight.Bold))
                }
            }
        }
    }
}

class RefreshWidgetAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        ClankWidgetWorker.enqueueNow(context)
    }
}
