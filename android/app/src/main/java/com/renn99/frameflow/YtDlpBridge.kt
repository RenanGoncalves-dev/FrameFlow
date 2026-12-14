package com.renn99.frameflow

import android.content.Context
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.yausername.ffmpeg.FFmpeg
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import org.json.JSONObject
import java.io.File
import java.util.concurrent.Executors

class YtDlpBridge(
    private val context: Context,
    private val webView: WebView
) {
    private val executor = Executors.newSingleThreadExecutor()
    @Volatile
    private var initialized = false

    init {
        executor.execute {
            try {
                YoutubeDL.getInstance().init(context.applicationContext)
                FFmpeg.getInstance().init(context.applicationContext)
                initialized = true
            } catch (_: Exception) {
                initialized = false
            }
        }
    }

    @JavascriptInterface
    fun downloadAudio(queryOrUrl: String, callbackId: String) {
        executor.execute {
            if (!initialized) {
                try {
                    YoutubeDL.getInstance().init(context.applicationContext)
                    FFmpeg.getInstance().init(context.applicationContext)
                    initialized = true
                } catch (e: Exception) {
                    emitResult(callbackId, false, "", "", e.message ?: "Init failed")
                    return@execute
                }
            }

            val trimmed = queryOrUrl.trim()
            val target = if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
                trimmed
            } else {
                "ytsearch1:$trimmed"
            }

            val outDir = File(context.cacheDir, "ytdlp").apply { mkdirs() }
            val beforeFiles = outDir.listFiles()?.map { it.name }?.toSet() ?: emptySet()

            try {
                runDownload(target, outDir, useExtractorArgs = true)
                val outFile = findOutputFile(outDir, beforeFiles)
                val title = outFile?.nameWithoutExtension ?: "Audio"
                emitResult(callbackId, true, title, outFile?.absolutePath ?: "", "")
            } catch (primaryErr: Exception) {
                try {
                    runDownload(target, outDir, useExtractorArgs = false)
                    val outFile = findOutputFile(outDir, beforeFiles)
                    val title = outFile?.nameWithoutExtension ?: "Audio"
                    emitResult(callbackId, true, title, outFile?.absolutePath ?: "", "")
                } catch (fallbackErr: Exception) {
                    val msg = fallbackErr.message ?: primaryErr.message ?: "Download failed"
                    emitResult(callbackId, false, "", "", msg)
                }
            }
        }
    }

    private fun runDownload(target: String, outDir: File, useExtractorArgs: Boolean) {
        val request = YoutubeDLRequest(target)
        if (useExtractorArgs) {
            request.addOption("--extractor-args", "youtube:player_client=visionos,android_vr,android,ios")
            request.addOption("-f", "bestaudio[ext=m4a]/bestaudio/bestaudio*/best*")
        } else {
            request.addOption("-f", "bestaudio/best")
        }
        request.addOption("-x")
        request.addOption("--audio-format", "m4a")
        request.addOption("--windows-filenames")
        request.addOption("--no-overwrites")
        request.addOption("--no-mtime")
        request.addOption("-o", "${outDir.absolutePath}/%(title)s.%(ext)s")
        YoutubeDL.getInstance().execute(request, null, null)
    }

    private fun findOutputFile(outDir: File, beforeFiles: Set<String>): File? {
        val files = outDir.listFiles() ?: return null
        return files.firstOrNull { !beforeFiles.contains(it.name) }
            ?: files.maxByOrNull { it.lastModified() }
    }

    private fun emitResult(
        callbackId: String,
        success: Boolean,
        title: String,
        filePath: String,
        error: String
    ) {
        val payload = JSONObject().apply {
            put("success", success)
            put("title", title)
            put("filePath", filePath)
            put("error", error)
        }.toString()
        val safeId = JSONObject.quote(callbackId)
        webView.post {
            webView.evaluateJavascript("window.__onYtDlpResult($safeId, $payload)", null)
        }
    }
}
