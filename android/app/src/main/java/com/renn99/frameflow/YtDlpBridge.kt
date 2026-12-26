package com.renn99.frameflow

import android.content.Context
import android.webkit.JavascriptInterface
import android.webkit.WebView
import com.yausername.ffmpeg.FFmpeg
import com.yausername.youtubedl_android.YoutubeDL
import com.yausername.youtubedl_android.YoutubeDLRequest
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executors
import java.util.regex.Pattern

class YtDlpBridge(
    private val context: Context,
    private val webView: WebView
) {
    private val executor = Executors.newSingleThreadExecutor()
    private val updateExecutor = Executors.newSingleThreadExecutor()
    @Volatile
    private var initialized = false
    @Volatile
    private var updateStarted = false

    private val userAgent = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36"
    private val pipedInstances = listOf(
        "https://api.piped.private.coffee",
        "https://pipedapi.kavin.rocks",
        "https://pipedapi.adminforge.de"
    )
    private val invidiousInstances = listOf(
        "https://inv.nadeko.net",
        "https://yewtu.be",
        "https://iv.datura.network"
    )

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
            // 1. Inicializar YoutubeDL e FFmpeg primeiro para que init() não sobrescreva o binário embutido
            YoutubeDL.getInstance().init(appCtx)
            FFmpeg.getInstance().init(appCtx)

            // 2. Copiar binário yt-dlp embutido e garantir permissão de execução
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
            if (ytdlpBin.exists()) {
                ytdlpBin.setExecutable(true, false)
            }

            initialized = true

            // 3. Atualizar em segundo plano sem bloquear o primeiro download
            if (!updateStarted) {
                updateStarted = true
                updateExecutor.execute {
                    try {
                        YoutubeDL.getInstance().updateYoutubeDL(appCtx, YoutubeDL.UpdateChannel.STABLE)
                    } catch (_: Exception) {
                        // Mantém binário embutido se offline
                    }
                }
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

            val isYoutube = target.contains("youtube.com", true) ||
                target.contains("youtu.be", true) ||
                target.startsWith("ytsearch", true)

            var ytdlpErrMsg = ""
            try {
                if (initYoutubeDlEngine()) {
                    executeYtDlpWithFallback(target, mode, outDir, cookieFile, isYoutube)
                    val outFile = findOutputFile(outDir, beforeFiles)
                    if (outFile != null && outFile.exists() && outFile.length() > 10_000L) {
                        val title = outFile.nameWithoutExtension
                        emitResult(callbackId, true, title, outFile.absolutePath, mode, "", "")
                        return@execute
                    }
                    ytdlpErrMsg = "yt-dlp terminou sem gerar arquivo válido."
                } else {
                    ytdlpErrMsg = "Falha ao inicializar yt-dlp embutido."
                }
            } catch (err: Exception) {
                ytdlpErrMsg = err.message ?: "Falha ao extrair mídia com yt-dlp"
                android.util.Log.w("FrameFlowYtDlp", "yt-dlp failed: $ytdlpErrMsg")
            } finally {
                cookieFile?.delete()
            }

            // Tentativa 3: Fallback HTTP nativo (Piped / Invidious) para YouTube sem CORS
            if (isYoutube) {
                val fallbackRes = tryYouTubeHttpFallback(trimmed, mode, outDir)
                if (fallbackRes != null) {
                    emitResult(callbackId, true, fallbackRes.first, fallbackRes.second.absolutePath, mode, "", "")
                    return@execute
                }
            }

            android.util.Log.e("FrameFlowYtDlp", "All download attempts failed: $ytdlpErrMsg")
            emitResult(callbackId, false, "", "", mode, friendlyError(ytdlpErrMsg), ytdlpErrMsg.takeLast(1200))
        }
    }

    private fun executeYtDlpWithFallback(
        targetUrl: String,
        mode: String,
        outDir: File,
        cookieFile: File?,
        isYoutube: Boolean
    ) {
        val primaryFmt = if (mode == "video") {
            "best[ext=mp4][height<=1080]/bestvideo[ext=mp4][height<=1080]+bestaudio[ext=m4a]/best"
        } else {
            "bestaudio[ext=m4a]/bestaudio/best"
        }
        val hasCookies = cookieFile != null && cookieFile.exists()

        fun buildReq(extractorArgs: String?, fmt: String): YoutubeDLRequest {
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
                if (isYoutube && extractorArgs != null) {
                    addOption("--extractor-args", extractorArgs)
                }
                if (hasCookies && cookieFile != null) {
                    addOption("--cookies", cookieFile.absolutePath)
                }
            }
        }

        // Tentativa 1: clientes sem PO token android_vr
        val attempt1 = runCatching {
            YoutubeDL.getInstance().execute(
                buildReq("youtube:player_client=ios,android_sdkless,web_embedded", primaryFmt),
                null,
                null
            )
        }
        if (attempt1.isSuccess) return

        val err1Msg = attempt1.exceptionOrNull()?.message ?: ""
        android.util.Log.w("FrameFlowYtDlp", "Attempt 1 failed: $err1Msg")

        // Tentativa 2: deixar o binário usar sua cadeia padrão atualizada (sem --extractor-args)
        val attempt2 = runCatching {
            YoutubeDL.getInstance().execute(
                buildReq(null, primaryFmt),
                null,
                null
            )
        }
        if (attempt2.isSuccess) return

        throw (attempt2.exceptionOrNull() ?: attempt1.exceptionOrNull() ?: RuntimeException("Falha ao extrair mídia"))
    }

    private fun extractYoutubeVideoId(input: String): String? {
        val patterns = listOf(
            Pattern.compile("(?:v=|/shorts/|/embed/|youtu\\.be/)([A-Za-z0-9_-]{11})")
        )
        for (p in patterns) {
            val m = p.matcher(input)
            if (m.find()) return m.group(1)
        }
        return null
    }

    private fun httpGetString(urlStr: String, timeoutMs: Int = 12_000): String? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = timeoutMs
                readTimeout = timeoutMs
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", userAgent)
                setRequestProperty("Accept", "application/json")
            }
            if (conn.responseCode in 200..299) {
                conn.inputStream.bufferedReader().use { it.readText() }
            } else {
                null
            }
        } catch (_: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun downloadStreamToFile(streamUrl: String, destFile: File): Boolean {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(streamUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 12_000
                readTimeout = 45_000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", userAgent)
            }
            if (conn.responseCode !in 200..299) return false
            conn.inputStream.use { inp ->
                destFile.outputStream().use { out ->
                    inp.copyTo(out)
                }
            }
            destFile.exists() && destFile.length() > 10_000L
        } catch (_: Exception) {
            destFile.delete()
            false
        } finally {
            conn?.disconnect()
        }
    }

    private fun sanitizeFilename(name: String): String {
        val cleaned = name.replace(Regex("[^A-Za-z0-9 _.-]"), "").trim().take(80)
        return if (cleaned.isBlank()) "youtube_media" else cleaned
    }

    private fun resolveVideoIdViaPipedSearch(query: String): String? {
        val encoded = URLEncoder.encode(query, "UTF-8")
        for (base in pipedInstances) {
            val body = httpGetString("$base/search?q=$encoded&filter=videos") ?: continue
            val items = runCatching { JSONObject(body).optJSONArray("items") }.getOrNull() ?: continue
            for (i in 0 until items.length()) {
                val item = items.optJSONObject(i) ?: continue
                val url = item.optString("url")
                val id = extractYoutubeVideoId(url)
                if (id != null) return id
            }
        }
        return null
    }

    private fun tryYouTubeHttpFallback(input: String, mode: String, outDir: File): Pair<String, File>? {
        val isUrl = input.startsWith("http://") || input.startsWith("https://")
        val videoId = extractYoutubeVideoId(input)
            ?: if (!isUrl) resolveVideoIdViaPipedSearch(input) else null
            ?: return null

        val ext = if (mode == "audio") "m4a" else "mp4"

        // Piped API
        for (base in pipedInstances) {
            val body = httpGetString("$base/streams/$videoId") ?: continue
            val json = runCatching { JSONObject(body) }.getOrNull() ?: continue
            val title = json.optString("title").ifBlank { "YouTube $videoId" }
            val streamUrl = if (mode == "audio") {
                pickBestPipedAudio(json.optJSONArray("audioStreams"))
            } else {
                pickBestPipedVideo(json.optJSONArray("videoStreams"))
            } ?: continue
            val dest = File(outDir, "${sanitizeFilename(title)} [$videoId].$ext")
            if (downloadStreamToFile(streamUrl, dest)) {
                return Pair(title, dest)
            }
        }

        // Invidious API
        for (base in invidiousInstances) {
            val body = httpGetString("$base/api/v1/videos/$videoId") ?: continue
            val json = runCatching { JSONObject(body) }.getOrNull() ?: continue
            val title = json.optString("title").ifBlank { "YouTube $videoId" }
            val streamUrl = if (mode == "audio") {
                pickBestInvidiousAudio(json.optJSONArray("adaptiveFormats"))
            } else {
                pickBestInvidiousVideo(json.optJSONArray("formatStreams"))
            } ?: continue
            val dest = File(outDir, "${sanitizeFilename(title)} [$videoId].$ext")
            if (downloadStreamToFile(streamUrl, dest)) {
                return Pair(title, dest)
            }
        }
        return null
    }

    private fun pickBestPipedVideo(arr: JSONArray?): String? {
        if (arr == null) return null
        var bestUrl: String? = null
        var bestHeight = -1
        for (i in 0 until arr.length()) {
            val s = arr.optJSONObject(i) ?: continue
            if (s.optBoolean("videoOnly", true)) continue
            val mime = s.optString("mimeType")
            val url = s.optString("url")
            if (url.isBlank() || (!mime.contains("mp4", true) && s.optString("format") != "MPEG_4")) continue
            val h = s.optInt("height", 0)
            if (h in 1..1080 && h > bestHeight) {
                bestHeight = h
                bestUrl = url
            }
        }
        return bestUrl
    }

    private fun pickBestPipedAudio(arr: JSONArray?): String? {
        if (arr == null) return null
        var bestUrl: String? = null
        var bestBitrate = -1
        var fallbackUrl: String? = null
        for (i in 0 until arr.length()) {
            val s = arr.optJSONObject(i) ?: continue
            val url = s.optString("url")
            if (url.isBlank()) continue
            if (fallbackUrl == null) fallbackUrl = url
            val mime = s.optString("mimeType")
            val bitrate = s.optInt("bitrate", 0)
            if ((mime.contains("mp4", true) || mime.contains("m4a", true)) && bitrate > bestBitrate) {
                bestBitrate = bitrate
                bestUrl = url
            }
        }
        return bestUrl ?: fallbackUrl
    }

    private fun pickBestInvidiousVideo(arr: JSONArray?): String? {
        if (arr == null) return null
        var bestUrl: String? = null
        var bestHeight = -1
        for (i in 0 until arr.length()) {
            val s = arr.optJSONObject(i) ?: continue
            val url = s.optString("url")
            val type = s.optString("type")
            if (url.isBlank() || !type.contains("mp4", true)) continue
            val res = s.optString("resolution").replace("p", "").toIntOrNull() ?: 360
            if (res in 1..1080 && res > bestHeight) {
                bestHeight = res
                bestUrl = url
            }
        }
        return bestUrl
    }

    private fun pickBestInvidiousAudio(arr: JSONArray?): String? {
        if (arr == null) return null
        var bestUrl: String? = null
        var bestBitrate = -1
        for (i in 0 until arr.length()) {
            val s = arr.optJSONObject(i) ?: continue
            val type = s.optString("type")
            val url = s.optString("url")
            if (url.isBlank() || !type.startsWith("audio/")) continue
            val br = s.optString("bitrate").toIntOrNull() ?: 0
            if (type.contains("mp4", true) && br > bestBitrate) {
                bestBitrate = br
                bestUrl = url
            } else if (bestUrl == null) {
                bestUrl = url
            }
        }
        return bestUrl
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
