#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    eprintln!("[FrameFlow][main] Starting FrameFlow v{}...", env!("CARGO_PKG_VERSION"));

    #[cfg(target_os = "linux")]
    {
        // Avoid WebKitGTK DMA-BUF / compositing freezes inside Linux AppImage bundles
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
        if std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none() {
            std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
        }
        eprintln!(
            "[FrameFlow][linux] WEBKIT_DISABLE_DMABUF_RENDERER={:?}, WEBKIT_DISABLE_COMPOSITING_MODE={:?}",
            std::env::var("WEBKIT_DISABLE_DMABUF_RENDERER").ok(),
            std::env::var("WEBKIT_DISABLE_COMPOSITING_MODE").ok(),
        );
    }

    eprintln!("[FrameFlow][main] Calling frameflow_lib::run()");
    frameflow_lib::run()
}
