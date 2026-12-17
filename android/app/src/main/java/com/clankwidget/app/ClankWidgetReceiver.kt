package com.clankwidget.app

import android.content.Context
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver

class ClankWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = ClankWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        ClankWidgetWorker.enqueueNow(context)
    }
}
