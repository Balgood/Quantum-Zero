package com.clankwidget.app

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.ExistingWorkPolicy
import androidx.work.WorkManager
import androidx.work.workDataOf
import androidx.glance.appwidget.GlanceAppWidgetManager

class ClankWidgetWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val result = ClankData.refresh(applicationContext)
        if (result.isSuccess) {
            val manager = GlanceAppWidgetManager(applicationContext)
            manager.getGlanceIds(ClankWidget::class.java).forEach { widgetId ->
                ClankWidget().update(applicationContext, widgetId)
            }
            return Result.success()
        }
        val message = result.exceptionOrNull()?.message ?: "Unknown market data error"
        return if (runAttemptCount < 2) {
            Result.retry()
        } else {
            Result.failure(workDataOf("error" to message))
        }
    }

    companion object {
        fun enqueueNow(context: Context) {
            val request = OneTimeWorkRequestBuilder<ClankWidgetWorker>().build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                "clankwidget-manual-refresh",
                ExistingWorkPolicy.REPLACE,
                request
            )
        }
    }
}
