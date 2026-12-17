package com.clankwidget.app

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionRunCallback
import androidx.glance.action.actionStartActivity
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.LocalSize
import androidx.glance.layout.Alignment
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import androidx.glance.unit.DpSize
import androidx.glance.background
import androidx.glance.cornerRadius
import androidx.glance.clickable
import androidx.glance.LocalContext
import androidx.glance.color.ColorProvider
import androidx.glance.action.actionStartActivity
import androidx.glance.text.TextAlign
import androidx.glance.unit.ColorProvider
import androidx.glance.unit.FixedColorProvider
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.layout.defaultWeight
import androidx.glance.unit.ColorProvider
import androidx.glance.layout.wrapContentHeight
import androidx.glance.text.TextDecoration
import androidx.glance.text.TextAlign
import androidx.glance.unit.ColorProvider
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.layout.Alignment

private val Canvas = androidx.compose.ui.graphics.Color(0xFF111614)
private val Muted = androidx.compose.ui.graphics.Color(0xFF89958F)
private val White = androidx.compose.ui.graphics.Color(0xFFF1F5F2)

class ClankWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Responsive(
        setOf(DpSize(180.dp, 100.dp), DpSize(300.dp, 160.dp))
    )

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            val snapshot = ClankData.cached(LocalContext.current)
            val config = ClankData.config(LocalContext.current)
            val accent = when (config.optString("accent")) {
                "blue" -> androidx.compose.ui.graphics.Color(0xFF73A7FF)
                "amber" -> androidx.compose.ui.graphics.Color(0xFFFFC16B)
                else -> androidx.compose.ui.graphics.Color(0xFF00D992)
            }
            val wide = LocalSize.current.width >= 250.dp
            Column(
                modifier = GlanceModifier
                    .fillMaxSize()
                    .background(Canvas)
                    .cornerRadius(18.dp)
                    .padding(14.dp)
                    .clickable(actionStartActivity<MainActivity>()),
                verticalAlignment = Alignment.Vertical.Top
            ) {
                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    verticalAlignment = Alignment.Vertical.CenterVertically
                ) {
                    Text(
                        text = "●  CLANKWIDGET",
                        style = TextStyle(color = ColorProvider(accent), fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    )
                    Spacer(modifier = GlanceModifier.defaultWeight())
                    Text(
                        text = "BASE",
                        style = TextStyle(color = ColorProvider(Muted), fontSize = 9.sp, fontWeight = FontWeight.Medium)
                    )
                }
                Spacer(modifier = GlanceModifier.height(12.dp))
                if (snapshot == null) {
                    Text("Waiting for market data", style = TextStyle(color = ColorProvider(White), fontSize = 15.sp, fontWeight = FontWeight.Bold))
                    Spacer(modifier = GlanceModifier.height(5.dp))
                    Text("Tap refresh to load Clanker trending.", style = TextStyle(color = ColorProvider(Muted), fontSize = 11.sp))
                } else {
                    Row(
                        modifier = GlanceModifier.fillMaxWidth(),
                        verticalAlignment = Alignment.Vertical.CenterVertically
                    ) {
                        Column(modifier = GlanceModifier.defaultWeight()) {
                            Text(snapshot.name, maxLines = 1, style = TextStyle(color = ColorProvider(White), fontSize = 14.sp, fontWeight = FontWeight.Bold))
                            Text("$${snapshot.symbol}", style = TextStyle(color = ColorProvider(Muted), fontSize = 10.sp))
                        }
                        Text(snapshot.price, style = TextStyle(color = ColorProvider(White), fontSize = 16.sp, fontWeight = FontWeight.Bold))
                    }
                    if (config.optBoolean("showChange", true) || (wide && config.optBoolean("showVolume", true))) {
                        Spacer(modifier = GlanceModifier.height(10.dp))
                        Row(modifier = GlanceModifier.fillMaxWidth()) {
                            if (config.optBoolean("showChange", true)) {
                                Column(modifier = GlanceModifier.defaultWeight()) {
                                    Text("24H CHANGE", style = TextStyle(color = ColorProvider(Muted), fontSize = 8.sp))
                                    Text(snapshot.change, style = TextStyle(color = ColorProvider(if (snapshot.change.startsWith("-")) androidx.compose.ui.graphics.Color(0xFFFF7777) else accent), fontSize = 12.sp, fontWeight = FontWeight.Bold))
                                }
                            }
                            if (wide && config.optBoolean("showVolume", true)) {
                                Column(modifier = GlanceModifier.defaultWeight()) {
                                    Text("24H VOLUME", style = TextStyle(color = ColorProvider(Muted), fontSize = 8.sp))
                                    Text(snapshot.volume, style = TextStyle(color = ColorProvider(White), fontSize = 12.sp, fontWeight = FontWeight.Bold))
                                }
                            }
                        }
                    }
                }
                Spacer(modifier = GlanceModifier.defaultWeight())
                Row(
                    modifier = GlanceModifier.fillMaxWidth(),
                    verticalAlignment = Alignment.Vertical.CenterVertically
                ) {
                    Text("CLANKER · PUBLIC DATA", style = TextStyle(color = ColorProvider(Muted), fontSize = 8.sp))
                    Spacer(modifier = GlanceModifier.defaultWeight())
                    Text("↻ REFRESH", modifier = GlanceModifier.clickable(actionRunCallback<RefreshWidgetAction>()), style = TextStyle(color = ColorProvider(accent), fontSize = 9.sp, fontWeight = FontWeight.Bold))
                }
            }
        }
    }
}

class RefreshWidgetAction : ActionCallback {
    override suspend fun onRun(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        ClankWidgetWorker.enqueueNow(context)
    }
}
