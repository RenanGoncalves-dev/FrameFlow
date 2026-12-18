#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    eprintln!("[FrameFlow][main] Starting FrameFlow v{}...", env!("CARGO_PKG_VERSION"));

    #[cfg(target_os = "linux")]
    {
        // Avoid WebKitGTK 2.46+/2.52+ DMA-BUF / Wayland / GStreamer VA-API crashes on <video>
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
        // Do NOT disable compositing mode on WebKitGTK 2.52+, as it crashes <video> / <canvas> WebProcess
        if std::env::var_os("GDK_BACKEND").is_none() {
            std::env::set_var("GDK_BACKEND", "x11");
        }
        if std::env::var_os("GST_PLUGIN_FEATURE_RANK").is_none() {
            std::env::set_var(
                "GST_PLUGIN_FEATURE_RANK",
                "vaapidecodebin:NONE,vaapih264dec:NONE,vaapih265dec:NONE,vaapivp8dec:NONE,vaapivp9dec:NONE,vaapipostproc:NONE,vaapisink:NONE",
            );
        }
        // AppImage bundles libgstreamer without gst plugins (appsink/autoaudiosink); expose host plugins
        let host_gst_dirs = [
            "/usr/lib/x86_64-linux-gnu/gstreamer-1.0",
            "/usr/lib64/gstreamer-1.0",
            "/usr/lib/gstreamer-1.0",
            "/usr/lib/aarch64-linux-gnu/gstreamer-1.0",
        ];
        let existing_gst: Vec<&str> = host_gst_dirs
            .iter()
            .copied()
            .filter(|p| std::path::Path::new(p).is_dir())
            .collect();
        if !existing_gst.is_empty() {
            let joined = existing_gst.join(":");
            let prev = std::env::var("GST_PLUGIN_SYSTEM_PATH_1_0").unwrap_or_default();
            let combined = if prev.is_empty() {
                joined.clone()
            } else {
                format!("{prev}:{joined}")
            };
            std::env::set_var("GST_PLUGIN_SYSTEM_PATH_1_0", &combined);
            std::env::set_var("GST_PLUGIN_PATH_1_0", &combined);
            std::env::set_var("GST_PLUGIN_SYSTEM_PATH", &combined);
        }
        println!(
            "[FrameFlow][linux] WEBKIT_DISABLE_DMABUF_RENDERER={:?}, GDK_BACKEND={:?}, GST_PLUGIN_SYSTEM_PATH_1_0={:?}",
            std::env::var("WEBKIT_DISABLE_DMABUF_RENDERER").ok(),
            std::env::var("GDK_BACKEND").ok(),
            std::env::var("GST_PLUGIN_SYSTEM_PATH_1_0").ok(),
        );
    }

    eprintln!("[FrameFlow][main] Calling frameflow_lib::run()");
    frameflow_lib::run()
}
