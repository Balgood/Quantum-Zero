package com.clankwidget.app

import android.app.Activity
import android.os.Bundle
import android.content.Intent
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    private val importConfig = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            try {
                val json = contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }
                    ?: error("File could not be opened")
                val config = JSONObject(json)
                require(config.optString("schema") == "clankwidget.widget-config.v1") {
                    "This is not a ClankWidget configuration file"
                }
                ClankData.saveConfig(this, config)
                Toast.makeText(this, "Widget settings imported", Toast.LENGTH_LONG).show()
                ClankWidgetWorker.enqueueNow(this)
            } catch (e: Exception) {
                Toast.makeText(this, "Import failed: ${e.message}", Toast.LENGTH_LONG).show()
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        scheduleRefresh()
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 64, 48, 48)
            setBackgroundColor(android.graphics.Color.rgb(16, 19, 18))
        }
        val title = TextView(this).apply {
            text = "CLANKWIDGET"
            textSize = 25f
            setTextColor(android.graphics.Color.rgb(0, 217, 146))
        }
        val description = TextView(this).apply {
            text = "Your Clanker market snapshot, right on your home screen. Add the widget from your launcher, then import your exported settings here."
            textSize = 15f
            setTextColor(android.graphics.Color.WHITE)
            setPadding(0, 20, 0, 28)
        }
        val import = Button(this).apply {
            text = "IMPORT WIDGET CONFIG"
            setOnClickListener { importConfig.launch(arrayOf("application/json", "text/json", "*/*")) }
        }
        val refresh = Button(this).apply {
            text = "REFRESH MARKET DATA"
            setOnClickListener {
                ClankWidgetWorker.enqueueNow(this@MainActivity)
                Toast.makeText(this@MainActivity, "Refreshing market data…", Toast.LENGTH_SHORT).show()
            }
        }
        val help = TextView(this).apply {
            text = "To add the widget: long-press an empty area on your Android home screen, open Widgets, find ClankWidget, and drag it onto the screen. Android controls background refresh frequency; use the refresh action for an immediate update."
            textSize = 13f
            setTextColor(android.graphics.Color.LTGRAY)
            setPadding(0, 28, 0, 0)
        }
        root.addView(title)
        root.addView(description)
        root.addView(import)
        root.addView(refresh)
        root.addView(help)
        setContentView(root)
    }

    private fun scheduleRefresh() {
        val request = PeriodicWorkRequestBuilder<ClankWidgetWorker>(30, TimeUnit.MINUTES).build()
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "clankwidget-market-refresh",
            ExistingPeriodicWorkPolicy.UPDATE,
            request
        )
        ClankWidgetWorker.enqueueNow(this)
    }
}
