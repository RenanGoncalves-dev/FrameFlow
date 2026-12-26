use std::fs;
use std::path::PathBuf;
use std::process::Command;

const PIPED_INSTANCES: [&str; 3] = [
    "https://api.piped.private.coffee",
    "https://pipedapi.kavin.rocks",
    "https://pipedapi.adminforge.de",
];

const INVIDIOUS_INSTANCES: [&str; 3] = [
    "https://inv.nadeko.net",
    "https://yewtu.be",
    "https://iv.datura.network",
];

const DESKTOP_UA: &str = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

#[derive(serde::Serialize)]
struct DownloadMediaResult {
    title: String,
    file_path: String,
}

fn find_ytdlp_binary() -> Option<String> {
    let mut candidates = vec!["yt-dlp".to_string()];
    if let Ok(home) = std::env::var("HOME") {
        candidates.push(format!("{home}/.local/bin/yt-dlp"));
    }
    candidates.push("/usr/local/bin/yt-dlp".to_string());
    candidates.push("/usr/bin/yt-dlp".to_string());

    for bin in candidates {
        let ok = Command::new(&bin)
            .arg("--version")
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if ok {
            return Some(bin);
        }
    }
    None
}

fn detect_js_runtime() -> Option<&'static str> {
    for rt in ["deno", "node"] {
        let ok = Command::new(rt)
            .arg("--version")
            .output()
            .map(|o| o.status.success())
            .unwrap_or(false);
        if ok {
            return Some(rt);
        }
    }
    None
}

fn map_ytdlp_error(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("http error 403") || lower.contains("signature solving") || lower.contains("po token") {
        return "YouTube bloqueou o download direto (403). Instale Deno/Node ou informe cookies.".to_string();
    }
    if lower.contains("precondition") || lower.contains("http error 400") {
        return "YouTube bloqueou a requisição (Erro 400). Atualize o yt-dlp (`yt-dlp -U`) ou informe cookies.".to_string();
    }
    if lower.contains("please sign in") || lower.contains("sign in to confirm") {
        return "Vídeo exige login/verificação. Adicione um arquivo/texto de cookies Netscape.".to_string();
    }
    if lower.contains("unsupported url") {
        return "URL não suportada. Use links do YouTube, Instagram ou TikTok.".to_string();
    }
    if lower.contains("not found") || lower.contains("no such file") {
        return "yt-dlp não encontrado e fallback HTTP falhou. Instale yt-dlp ou informe uma API Cobalt.".to_string();
    }
    "Falha ao baixar mídia com yt-dlp. Verifique o link e sua conexão.".to_string()
}

fn run_ytdlp(
    ytdlp_bin: &str,
    target: &str,
    mode: &str,
    out_template: &str,
    client_args: Option<&str>,
    js_runtime: Option<&str>,
    cookie_path: Option<&PathBuf>,
) -> Result<String, String> {
    let mut cmd = Command::new(ytdlp_bin);
    let is_yt = target.contains("youtube.com") || target.contains("youtu.be") || target.starts_with("ytsearch");
    if is_yt {
        if let Some(args) = client_args {
            cmd.args(["--extractor-args", args]);
        }
        if let Some(rt) = js_runtime {
            cmd.args(["--js-runtimes", rt]);
        }
    }
    if let Some(cp) = cookie_path {
        cmd.arg("--cookies").arg(cp);
    }
    if mode == "video" {
        cmd.args([
            "-f",
            "best[ext=mp4][height<=1080]/bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b",
            "--merge-output-format",
            "mp4",
        ]);
    } else {
        cmd.args(["-f", "bestaudio[ext=m4a]/bestaudio/best", "-x", "--audio-format", "m4a"]);
    }
    cmd.args([
        "--no-playlist",
        "--windows-filenames",
        "--no-mtime",
        "--print",
        "after_move:filepath",
        "-o",
        out_template,
        target,
    ]);

    let output = cmd.output().map_err(|e| format!("yt-dlp not found: {e}"))?;
    if output.status.success() {
        let stdout = String::from_utf8_lossy(&output.stdout);
        let path = stdout.lines().last().unwrap_or("").trim().to_string();
        if path.is_empty() {
            return Err("Arquivo baixado não localizado.".to_string());
        }
        Ok(path)
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).to_string();
        Err(stderr)
    }
}

fn is_valid_yt_id(s: &str) -> bool {
    s.len() == 11 && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn extract_youtube_video_id(input: &str) -> Option<String> {
    for marker in ["v=", "/shorts/", "/embed/", "youtu.be/"] {
        if let Some(pos) = input.find(marker) {
            let candidate = &input[pos + marker.len()..];
            let id: String = candidate.chars().take(11).collect();
            if is_valid_yt_id(&id) {
                return Some(id);
            }
        }
    }
    None
}

fn sanitize_filename(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '_' | '-' | '.'))
        .take(80)
        .collect();
    let trimmed = cleaned.trim().to_string();
    if trimmed.is_empty() {
        "youtube_media".to_string()
    } else {
        trimmed
    }
}

fn curl_get_json(url: &str) -> Option<serde_json::Value> {
    let out = Command::new("curl")
        .args(["-sSL", "--max-time", "12", "-A", DESKTOP_UA, "-H", "Accept: application/json", url])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    serde_json::from_slice(&out.stdout).ok()
}

fn curl_download_to_file(url: &str, dest: &PathBuf) -> bool {
    let ok = Command::new("curl")
        .args(["-sSL", "--fail", "--max-time", "60", "-A", DESKTOP_UA, "-o"])
        .arg(dest)
        .arg(url)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false);
    if !ok {
        let _ = fs::remove_file(dest);
        return false;
    }
    fs::metadata(dest).map(|m| m.len() > 10_000).unwrap_or(false)
}

fn url_encode_simple(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else if b == b' ' {
            out.push('+');
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

fn resolve_video_id_via_piped_search(query: &str) -> Option<String> {
    let encoded = url_encode_simple(query);
    for base in PIPED_INSTANCES {
        let Some(val) = curl_get_json(&format!("{base}/search?q={encoded}&filter=videos")) else {
            continue;
        };
        let Some(items) = val.get("items").and_then(|v| v.as_array()) else {
            continue;
        };
        for item in items {
            if let Some(u) = item.get("url").and_then(|v| v.as_str()) {
                if let Some(id) = extract_youtube_video_id(u) {
                    return Some(id);
                }
            }
        }
    }
    None
}

fn pick_piped_stream(val: &serde_json::Value, mode: &str) -> Option<String> {
    if mode == "audio" {
        let arr = val.get("audioStreams")?.as_array()?;
        let mut best: Option<(i64, String)> = None;
        let mut fallback: Option<String> = None;
        for s in arr {
            let Some(u) = s.get("url").and_then(|v| v.as_str()) else { continue };
            if u.is_empty() { continue; }
            if fallback.is_none() {
                fallback = Some(u.to_string());
            }
            let mime = s.get("mimeType").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
            let br = s.get("bitrate").and_then(|v| v.as_i64()).unwrap_or(0);
            if (mime.contains("mp4") || mime.contains("m4a")) && best.as_ref().map(|b| br > b.0).unwrap_or(true) {
                best = Some((br, u.to_string()));
            }
        }
        best.map(|b| b.1).or(fallback)
    } else {
        let arr = val.get("videoStreams")?.as_array()?;
        let mut best: Option<(i64, String)> = None;
        for s in arr {
            if s.get("videoOnly").and_then(|v| v.as_bool()).unwrap_or(true) {
                continue;
            }
            let Some(u) = s.get("url").and_then(|v| v.as_str()) else { continue };
            let mime = s.get("mimeType").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
            let fmt = s.get("format").and_then(|v| v.as_str()).unwrap_or("");
            if u.is_empty() || (!mime.contains("mp4") && fmt != "MPEG_4") {
                continue;
            }
            let h = s.get("height").and_then(|v| v.as_i64()).unwrap_or(0);
            if (1..=1080).contains(&h) && best.as_ref().map(|b| h > b.0).unwrap_or(true) {
                best = Some((h, u.to_string()));
            }
        }
        best.map(|b| b.1)
    }
}

fn pick_invidious_stream(val: &serde_json::Value, mode: &str) -> Option<String> {
    if mode == "audio" {
        let arr = val.get("adaptiveFormats")?.as_array()?;
        let mut best: Option<(i64, String)> = None;
        let mut fallback: Option<String> = None;
        for s in arr {
            let Some(u) = s.get("url").and_then(|v| v.as_str()) else { continue };
            let ty = s.get("type").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
            if u.is_empty() || !ty.starts_with("audio/") { continue; }
            if fallback.is_none() {
                fallback = Some(u.to_string());
            }
            let br = s.get("bitrate").and_then(|v| v.as_str()).and_then(|b| b.parse::<i64>().ok()).unwrap_or(0);
            if ty.contains("mp4") && best.as_ref().map(|b| br > b.0).unwrap_or(true) {
                best = Some((br, u.to_string()));
            }
        }
        best.map(|b| b.1).or(fallback)
    } else {
        let arr = val.get("formatStreams")?.as_array()?;
        let mut best: Option<(i64, String)> = None;
        for s in arr {
            let Some(u) = s.get("url").and_then(|v| v.as_str()) else { continue };
            let ty = s.get("type").and_then(|v| v.as_str()).unwrap_or("").to_lowercase();
            if u.is_empty() || !ty.contains("mp4") { continue; }
            let h = s.get("resolution")
                .and_then(|v| v.as_str())
                .map(|r| r.trim_end_matches('p').parse::<i64>().unwrap_or(360))
                .unwrap_or(360);
            if (1..=1080).contains(&h) && best.as_ref().map(|b| h > b.0).unwrap_or(true) {
                best = Some((h, u.to_string()));
            }
        }
        best.map(|b| b.1)
    }
}

fn try_youtube_http_fallback(input: &str, mode: &str, out_dir: &PathBuf) -> Option<DownloadMediaResult> {
    let is_url = input.starts_with("http://") || input.starts_with("https://");
    let video_id = extract_youtube_video_id(input)
        .or_else(|| if !is_url { resolve_video_id_via_piped_search(input) } else { None })?;
    let ext = if mode == "audio" { "m4a" } else { "mp4" };

    for base in PIPED_INSTANCES {
        let Some(val) = curl_get_json(&format!("{base}/streams/{video_id}")) else { continue };
        let Some(stream_url) = pick_piped_stream(&val, mode) else { continue };
        let title = val.get("title").and_then(|v| v.as_str()).unwrap_or(&video_id).to_string();
        let dest = out_dir.join(format!("{} [{}].{}", sanitize_filename(&title), video_id, ext));
        if curl_download_to_file(&stream_url, &dest) {
            return Some(DownloadMediaResult {
                title,
                file_path: dest.to_string_lossy().to_string(),
            });
        }
    }

    for base in INVIDIOUS_INSTANCES {
        let Some(val) = curl_get_json(&format!("{base}/api/v1/videos/{video_id}")) else { continue };
        let Some(stream_url) = pick_invidious_stream(&val, mode) else { continue };
        let title = val.get("title").and_then(|v| v.as_str()).unwrap_or(&video_id).to_string();
        let dest = out_dir.join(format!("{} [{}].{}", sanitize_filename(&title), video_id, ext));
        if curl_download_to_file(&stream_url, &dest) {
            return Some(DownloadMediaResult {
                title,
                file_path: dest.to_string_lossy().to_string(),
            });
        }
    }

    None
}

#[tauri::command]
fn download_media(url: String, mode: String, cookies: Option<String>) -> Result<DownloadMediaResult, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("Informe uma URL ou termo de busca.".to_string());
    }
    let is_url = trimmed.starts_with("http://") || trimmed.starts_with("https://");
    let target = if is_url {
        trimmed.to_string()
    } else {
        format!("ytsearch1:{trimmed}")
    };
    let is_yt = target.contains("youtube.com") || target.contains("youtu.be") || target.starts_with("ytsearch");

    let out_dir = std::env::temp_dir().join("frameflow_downloads");
    let _ = fs::create_dir_all(&out_dir);
    let out_template = out_dir.join("%(title)s.%(ext)s").to_string_lossy().to_string();

    let cookie_path = if let Some(ref c) = cookies {
        if !c.trim().is_empty() {
            let p = out_dir.join("cookies_tmp.txt");
            let _ = fs::write(&p, c);
            Some(p)
        } else {
            None
        }
    } else {
        None
    };

    let mut last_err = "yt-dlp not found".to_string();
    let ytdlp_result = if let Some(ytdlp_bin) = find_ytdlp_binary() {
        let js_rt = detect_js_runtime();
        let first = run_ytdlp(&ytdlp_bin, &target, &mode, &out_template, None, js_rt, cookie_path.as_ref());
        match first {
            Ok(path) => Some(path),
            Err(err) => {
                eprintln!("[FrameFlow][yt-dlp] Attempt 1 failed: {err}");
                let lower = err.to_lowercase();
                if lower.contains("precondition") || lower.contains("400") || lower.contains("sign in") {
                    eprintln!("[FrameFlow][yt-dlp] Attempting yt-dlp -U self-update...");
                    let _ = Command::new(&ytdlp_bin).arg("-U").output();
                }
                match run_ytdlp(
                    &ytdlp_bin,
                    &target,
                    &mode,
                    &out_template,
                    Some("youtube:player_client=ios,android_sdkless,web_embedded"),
                    js_rt,
                    cookie_path.as_ref(),
                ) {
                    Ok(path) => Some(path),
                    Err(e2) => {
                        last_err = e2;
                        None
                    }
                }
            }
        }
    } else {
        eprintln!("[FrameFlow][yt-dlp] Binary not found in PATH or ~/.local/bin, trying HTTP fallback.");
        None
    };

    if let Some(ref p) = cookie_path {
        let _ = fs::remove_file(p);
    }

    if let Some(file_path) = ytdlp_result {
        let title = PathBuf::from(&file_path)
            .file_stem()
            .map(|s| s.to_string_lossy().to_string())
            .unwrap_or_else(|| "Mídia".to_string());
        return Ok(DownloadMediaResult { title, file_path });
    }

    if is_yt {
        eprintln!("[FrameFlow][yt-dlp] Trying Piped/Invidious curl fallback...");
        if let Some(res) = try_youtube_http_fallback(trimmed, &mode, &out_dir) {
            return Ok(res);
        }
    }

    Err(format!("{}|||{}", map_ytdlp_error(&last_err), last_err))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    eprintln!("[FrameFlow][lib] Initializing Tauri builder...");
    tauri::Builder::default()
        .setup(|_app| {
            eprintln!("[FrameFlow][lib] Tauri setup hook completed, webview ready.");
            Ok(())
        })
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![download_media])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
