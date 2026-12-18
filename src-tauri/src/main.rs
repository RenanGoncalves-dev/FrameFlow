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
        println!(
            "[FrameFlow][linux] WEBKIT_DISABLE_DMABUF_RENDERER={:?}, GDK_BACKEND={:?}, GST_PLUGIN_FEATURE_RANK={:?}",
            std::env::var("WEBKIT_DISABLE_DMABUF_RENDERER").ok(),
            std::env::var("GDK_BACKEND").ok(),
            std::env::var("GST_PLUGIN_FEATURE_RANK").ok(),
        );
    }

    eprintln!("[FrameFlow][main] Calling frameflow_lib::run()");
    frameflow_lib::run()
}
