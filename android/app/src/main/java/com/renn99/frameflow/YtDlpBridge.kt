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
            initYoutubeDlEngine()
        }
    }

    @Synchronized
    private fun initYoutubeDlEngine(): Boolean {
        if (initialized) return true
        return try {
            val appCtx = context.applicationContext
            val bundledVer = "2026.10.26"
            val prefs = appCtx.getSharedPreferences("frameflow_ytdlp", Context.MODE_PRIVATE)
            val ytdlpDir = File(appCtx.noBackupFilesDir, "youtubedl-android/yt-dlp")
            val ytdlpBin = File(ytdlpDir, "yt-dlp")
            if (prefs.getString("bundled_ver", null) != bundledVer || !ytdlpBin.exists() || ytdlpBin.length() < 1_000_000L) {
                ytdlpDir.mkdirs()
                appCtx.resources.openRawResource(R.raw.ytdlp).use { inp ->
                    ytdlpBin.outputStream().use { out -> inp.copyTo(out) }
                }
                prefs.edit().putString("bundled_ver", bundledVer).apply()
            }

            YoutubeDL.getInstance().init(appCtx)
            FFmpeg.getInstance().init(appCtx)
            initialized = true

            try {
                YoutubeDL.getInstance().updateYoutubeDL(appCtx, YoutubeDL.UpdateChannel.STABLE)
            } catch (_: Exception) {
                // Segue com o binário embutido 2026.10.26 se estiver offline
            }
            true
        } catch (e: Exception) {
            android.util.Log.e("FrameFlowYtDlp", "Init failed: ${e.message}", e)
            initialized = false
            false
        }
    }

    @JavascriptInterface
    fun downloadAudio(queryOrUrl: String, callbackId: String) {
        downloadMedia(queryOrUrl, "audio", "", callbackId)
    }

    @JavascriptInterface
    fun downloadMedia(queryOrUrl: String, mode: String, cookiesText: String, callbackId: String) {
        executor.execute {
            if (!initYoutubeDlEngine()) {
                emitResult(callbackId, false, "", "", mode, "Falha ao inicializar yt-dlp embutido.", "initYoutubeDlEngine returned false")
                return@execute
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
                executeYtDlpWithFallback(target, mode, outDir, cookieFile)
                val outFile = findOutputFile(outDir, beforeFiles)
                val title = outFile?.nameWithoutExtension ?: "Mídia"
                emitResult(callbackId, true, title, outFile?.absolutePath ?: "", mode, "", "")
            } catch (err: Exception) {
                val rawMsg = err.message ?: "Falha ao extrair mídia"
                android.util.Log.e("FrameFlowYtDlp", "Download failed: $rawMsg", err)
                emitResult(callbackId, false, "", "", mode, friendlyError(rawMsg), rawMsg.takeLast(1200))
            } finally {
                cookieFile?.delete()
            }
        }
    }

    private fun executeYtDlpWithFallback(
        targetUrl: String,
        mode: String,
        outDir: File,
        cookieFile: File?
    ) {
        val isYoutube = targetUrl.contains("youtube.com", true) ||
            targetUrl.contains("youtu.be", true) ||
            targetUrl.startsWith("ytsearch", true)

        val primaryFmt = if (mode == "video") {
            "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best"
        } else {
            "bestaudio[ext=m4a]/bestaudio/bestaudio*/best*"
        }
        val fallbackFmt = if (mode == "video") {
            "best/bestvideo+bestaudio"
        } else {
            "bestaudio/bestaudio*/best*"
        }

        // Clientes nativos que NÃO exigem runtime JavaScript (Deno/Node) no Android
        val jsLessClients = "youtube:player_client=visionos,android_vr,android,ios"
        val broadClients = "youtube:player_client=visionos,android_vr,android,ios,tv_samsung,mweb,web"
        val cookieClients = "youtube:player_client=tv_samsung,mweb,web,web_safari,web_embedded"

        fun buildReq(extractorArgs: String, useCookies: Boolean, fmt: String): YoutubeDLRequest {
            return YoutubeDLRequest(targetUrl).apply {
                addOption("-f", fmt)
                if (mode == "video") {
                    addOption("--merge-output-format", "mp4")
                } else {
                    addOption("-x")
                    addOption("--audio-format", "m4a")
                }
                addOption("-o", "${outDir.absolutePath}/%(title).100s [%(id)s].%(ext)s")
                addOption("--windows-filenames")
                addOption("--no-playlist")
                addOption("--no-overwrites")
                addOption("--no-mtime")
                if (isYoutube) {
                    addOption("--extractor-args", extractorArgs)
                }
                if (useCookies && cookieFile != null && cookieFile.exists()) {
                    addOption("--cookies", cookieFile.absolutePath)
                }
            }
        }

        val attempt1 = runCatching {
            YoutubeDL.getInstance().execute(buildReq(jsLessClients, useCookies = false, fmt = primaryFmt), null, null)
        }
        if (attempt1.isSuccess) return

        val err1Msg = attempt1.exceptionOrNull()?.message ?: ""
        android.util.Log.w("FrameFlowYtDlp", "Attempt 1 failed: $err1Msg")

        val needsAuth = cookieFile != null && (
            err1Msg.contains("Sign in", ignoreCase = true) ||
                err1Msg.contains("age", ignoreCase = true) ||
                err1Msg.contains("private", ignoreCase = true) ||
                err1Msg.contains("members", ignoreCase = true)
            )

        val attempt2 = runCatching {
            val clients = if (needsAuth) cookieClients else broadClients
            YoutubeDL.getInstance().execute(buildReq(clients, useCookies = needsAuth, fmt = fallbackFmt), null, null)
        }
        if (attempt2.isSuccess) return

        throw (attempt1.exceptionOrNull() ?: attempt2.exceptionOrNull() ?: RuntimeException("Falha ao extrair mídia"))
    }

    private fun friendlyError(raw: String?): String {
        val msg = raw ?: ""
        return when {
            msg.contains("bot", true) || msg.contains("Sign in to confirm", true) ->
                "YouTube pediu confirmação anti-bot. Adicione Cookies Netscape nas opções avançadas."
            msg.contains("HTTP Error 403", true) || msg.contains("Signature solving", true) || msg.contains("PO Token", true) ->
                "O YouTube bloqueou o download direto (403). Tente adicionar Cookies ou usar uma API Cobalt/Backend."
            msg.contains("Precondition", true) || msg.contains("HTTP Error 400", true) ->
                "O YouTube bloqueou a requisição (Erro 400). Tente novamente ou configure cookies."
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
