use std::fs;
use std::path::PathBuf;
use std::process::Command;

#[derive(serde::Serialize)]
struct DownloadMediaResult {
    title: String,
    file_path: String,
}

fn map_ytdlp_error(raw: &str) -> String {
    let lower = raw.to_lowercase();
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
        return "yt-dlp não encontrado no sistema. Instale yt-dlp e ffmpeg ou use um backend HTTP.".to_string();
    }
    "Falha ao baixar mídia com yt-dlp. Verifique o link e sua conexão.".to_string()
}

fn run_ytdlp(
    target: &str,
    mode: &str,
    out_template: &str,
    client_args: &str,
    cookie_path: Option<&PathBuf>,
) -> Result<String, String> {
    let mut cmd = Command::new("yt-dlp");
    let is_yt = target.contains("youtube.com") || target.contains("youtu.be") || target.starts_with("ytsearch");
    if is_yt {
        cmd.args(["--extractor-args", client_args]);
    }
    if let Some(cp) = cookie_path {
        cmd.arg("--cookies").arg(cp);
    }
    if mode == "video" {
        cmd.args([
            "-f",
            "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b",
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

#[tauri::command]
fn download_media(url: String, mode: String, cookies: Option<String>) -> Result<DownloadMediaResult, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("Informe uma URL ou termo de busca.".to_string());
    }
    let target = if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        trimmed.to_string()
    } else {
        format!("ytsearch1:{trimmed}")
    };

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

    let first = run_ytdlp(
        &target,
        &mode,
        &out_template,
        "youtube:player_client=android,tv,web",
        cookie_path.as_ref(),
    );

    let result = match first {
        Ok(path) => Ok(path),
        Err(err) => {
            let lower = err.to_lowercase();
            if lower.contains("yt-dlp not found") {
                Err(format!("{}|||{}", map_ytdlp_error(&err), err))
            } else {
                if lower.contains("precondition") || lower.contains("400") || lower.contains("sign in") {
                    eprintln!("[FrameFlow][yt-dlp] Attempting yt-dlp -U self-update...");
                    let _ = Command::new("yt-dlp").arg("-U").output();
                }
                run_ytdlp(
                    &target,
                    &mode,
                    &out_template,
                    "youtube:player_client=tv,android_vr,web",
                    cookie_path.as_ref(),
                )
                .map_err(|e| format!("{}|||{}", map_ytdlp_error(&e), e))
            }
        }
    };

    if let Some(ref p) = cookie_path {
        let _ = fs::remove_file(p);
    }

    let file_path = result?;
    let title = PathBuf::from(&file_path)
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "Mídia".to_string());

    Ok(DownloadMediaResult { title, file_path })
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
