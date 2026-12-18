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
                try {
                    YoutubeDL.getInstance().updateYoutubeDL(
                        context.applicationContext,
                        YoutubeDL.UpdateChannel._NIGHTLY
                    )
                } catch (_: Exception) {
                    // Network may be unavailable at startup; retry on demand if needed
                }
            } catch (_: Exception) {
                initialized = false
            }
        }
    }

    @JavascriptInterface
    fun downloadAudio(queryOrUrl: String, callbackId: String) {
        downloadMedia(queryOrUrl, "audio", "", callbackId)
    }

    @JavascriptInterface
    fun downloadMedia(queryOrUrl: String, mode: String, cookiesText: String, callbackId: String) {
        executor.execute {
            if (!initialized) {
                try {
                    YoutubeDL.getInstance().init(context.applicationContext)
                    FFmpeg.getInstance().init(context.applicationContext)
                    initialized = true
                } catch (e: Exception) {
                    emitResult(callbackId, false, "", "", mode, friendlyError(e.message), e.message ?: "Init failed")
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
            var cookieFile: File? = null

            if (cookiesText.isNotBlank()) {
                cookieFile = File(context.cacheDir, "ytdlp_cookies_${System.currentTimeMillis()}.txt")
                cookieFile.writeText(cookiesText)
            }

            try {
                runDownload(target, mode, outDir, cookieFile, clientArgs = "youtube:player_client=android,tv,web", strictFormat = true)
                val outFile = findOutputFile(outDir, beforeFiles)
                val title = outFile?.nameWithoutExtension ?: "Mídia"
                emitResult(callbackId, true, title, outFile?.absolutePath ?: "", mode, "", "")
            } catch (primaryErr: Exception) {
                val msg = primaryErr.message ?: ""
                android.util.Log.e("FrameFlowYtDlp", "Primary download failed: $msg", primaryErr)
                if (msg.contains("Precondition", ignoreCase = true) ||
                    msg.contains("400", ignoreCase = true) ||
                    msg.contains("403", ignoreCase = true) ||
                    msg.contains("Signature", ignoreCase = true) ||
                    msg.contains("Sign in", ignoreCase = true)
                ) {
                    try {
                        YoutubeDL.getInstance().updateYoutubeDL(
                            context.applicationContext,
                            YoutubeDL.UpdateChannel._NIGHTLY
                        )
                    } catch (_: Exception) {
                    }
                }
                try {
                    runDownload(target, mode, outDir, cookieFile, clientArgs = "youtube:player_client=ios,android_sdkless,mweb", strictFormat = false)
                    val outFile = findOutputFile(outDir, beforeFiles)
                    val title = outFile?.nameWithoutExtension ?: "Mídia"
                    emitResult(callbackId, true, title, outFile?.absolutePath ?: "", mode, "", "")
                } catch (fallbackErr: Exception) {
                    val rawMsg = fallbackErr.message ?: primaryErr.message ?: "Falha desconhecida no YoutubeDL"
                    android.util.Log.e("FrameFlowYtDlp", "Fallback download failed: $rawMsg", fallbackErr)
                    emitResult(callbackId, false, "", "", mode, friendlyError(rawMsg), rawMsg.takeLast(1200))
                }
            } finally {
                cookieFile?.delete()
            }
        }
    }

    private fun runDownload(
        target: String,
        mode: String,
        outDir: File,
        cookieFile: File?,
        clientArgs: String,
        strictFormat: Boolean
    ) {
        val request = YoutubeDLRequest(target)
        val isYoutube = target.contains("youtube.com", true) ||
            target.contains("youtu.be", true) ||
            target.startsWith("ytsearch", true)

        if (isYoutube) {
            request.addOption("--extractor-args", clientArgs)
        }
        if (cookieFile != null && cookieFile.exists()) {
            request.addOption("--cookies", cookieFile.absolutePath)
        }

        if (mode == "video") {
            if (strictFormat) {
                request.addOption("-f", "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b")
                request.addOption("--merge-output-format", "mp4")
            } else {
                request.addOption("-f", "b/best")
            }
        } else {
            request.addOption("-f", "bestaudio[ext=m4a]/bestaudio/best")
            request.addOption("-x")
            request.addOption("--audio-format", "m4a")
        }

        request.addOption("--no-playlist")
        request.addOption("--rm-cache-dir")
        request.addOption("--windows-filenames")
        request.addOption("--no-overwrites")
        request.addOption("--no-mtime")
        request.addOption("-o", "${outDir.absolutePath}/%(title)s.%(ext)s")
        YoutubeDL.getInstance().execute(request, null, null)
    }

    private fun friendlyError(raw: String?): String {
        val msg = raw ?: ""
        return when {
            msg.contains("HTTP Error 403", true) || msg.contains("Signature solving", true) || msg.contains("PO Token", true) ->
                "O YouTube bloqueou o download direto no celular (403 / exige runtime JS ou PO Token). Use Cookies ou uma API Cobalt/Backend nas opções avançadas."
            msg.contains("Precondition", true) || msg.contains("HTTP Error 400", true) ->
                "O YouTube bloqueou a requisição (Erro 400). Tente novamente ou configure cookies/API externa."
            msg.contains("Please sign in", true) || msg.contains("Sign in to confirm", true) ->
                "Este vídeo exige login/verificação. Adicione cookies Netscape nas opções avançadas."
            msg.contains("Unsupported URL", true) ->
                "Link não suportado. Use links do YouTube, Instagram ou TikTok."
            msg.contains("Private video", true) || msg.contains("unavailable", true) ->
                "Vídeo privado ou indisponível."
            else -> "Não foi possível baixar a mídia. Verifique os detalhes técnicos abaixo."
        }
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
        mode: String,
        error: String,
        rawError: String
    ) {
        val json = JSONObject().apply {
            put("success", success)
            put("title", title)
            put("filePath", filePath)
            put("mode", mode)
            put("error", error)
            put("rawError", rawError)
        }.toString()

        webView.post {
            val escaped = JSONObject.quote(json)
            webView.evaluateJavascript("window.__onYtDlpResult('$callbackId', $escaped)", null)
        }
    }
}
