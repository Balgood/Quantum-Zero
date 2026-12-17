package com.clankwidget.app

import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkInfo
import java.util.concurrent.TimeUnit
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    private lateinit var status: TextView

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
                status.text = "Settings imported. Updating market data…"
                ClankWidgetWorker.enqueueNow(this)
            } catch (e: Exception) {
                status.text = "Import failed: ${e.message ?: "Unknown error"}"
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
                // Immediate feedback confirms that Android delivered the tap to this button.
                status.text = "Button tap detected · requesting market refresh…"
                Toast.makeText(this@MainActivity, "Refresh button detected", Toast.LENGTH_SHORT).show()
                try {
                    ClankWidgetWorker.enqueueNow(this@MainActivity)
                } catch (e: Exception) {
                    status.text = "Could not queue refresh: ${e.message ?: e.javaClass.simpleName}"
                    Toast.makeText(this@MainActivity, "Refresh could not be queued", Toast.LENGTH_LONG).show()
                }
            }
        }
        status = TextView(this).apply {
            text = "Preparing market data…"
            textSize = 13f
            setTextColor(android.graphics.Color.rgb(0, 217, 146))
            setPadding(0, 16, 0, 8)
        }
        val help = TextView(this).apply {
            text = "To add the widget: long-press an empty area on your Android home screen, open Widgets, find ClankWidget, and drag it onto the screen. Android controls background refresh frequency; use the refresh action for an immediate update."
            textSize = 13f
            setTextColor(android.graphics.Color.LTGRAY)
            setPadding(0, 20, 0, 0)
        }
        root.addView(title)
        root.addView(description)
        root.addView(import)
        root.addView(refresh)
        root.addView(status)
        root.addView(help)
        setContentView(root)
        observeRefresh()
    }

    private fun observeRefresh() {
        WorkManager.getInstance(this)
            .getWorkInfosForUniqueWorkLiveData("clankwidget-manual-refresh")
            .observe(this) { workInfos ->
                val work = workInfos.firstOrNull() ?: return@observe
                when (work.state) {
                    WorkInfo.State.ENQUEUED, WorkInfo.State.BLOCKED ->
                        status.text = "Waiting to refresh market data…"
                    WorkInfo.State.RUNNING ->
                        status.text = "Connecting to Clanker…"
                    WorkInfo.State.SUCCEEDED -> {
                        val updated = java.text.DateFormat.getTimeInstance(java.text.DateFormat.SHORT)
                            .format(java.util.Date())
                        status.text = "Market data updated · $updated"
                    }
                    WorkInfo.State.FAILED -> {
                        val reason = work.outputData.getString("error")
                            ?: "Clanker API did not return usable market data."
                        status.text = "Update failed: $reason"
                    }
                    WorkInfo.State.CANCELLED -> status.text = "Update cancelled."
                }
            }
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
