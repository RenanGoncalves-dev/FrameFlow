package com.renn99.frameflow;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import org.json.JSONObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.concurrent.Executors;

public class MediaGalleryBridge {
    private final Context context;
    private final WebView webView;
    private final java.util.concurrent.ExecutorService executor = Executors.newSingleThreadExecutor();

    public MediaGalleryBridge(Context context, WebView webView) {
        this.context = context.getApplicationContext();
        this.webView = webView;
    }

    @JavascriptInterface
    public void saveVideoToGallery(String base64Data, String fileName, String mimeType, String callbackId) {
        executor.execute(() -> {
            try {
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                String safeName = (fileName == null || fileName.trim().isEmpty())
                    ? "FrameFlow_" + System.currentTimeMillis() + ".mp4"
                    : fileName.trim();
                String safeMime = (mimeType == null || mimeType.trim().isEmpty())
                    ? "video/mp4"
                    : mimeType.trim();

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = context.getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Video.Media.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Video.Media.MIME_TYPE, safeMime);
                    values.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/FrameFlow");
                    values.put(MediaStore.Video.Media.IS_PENDING, 1);

                    Uri uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) {
                        emit(callbackId, false, "", "MediaStore.insert retornou null.");
                        return;
                    }
                    try (OutputStream out = resolver.openOutputStream(uri)) {
                        if (out == null) {
                            emit(callbackId, false, "", "Falha ao abrir OutputStream da Galeria.");
                            return;
                        }
                        out.write(bytes);
                        out.flush();
                    }
                    values.clear();
                    values.put(MediaStore.Video.Media.IS_PENDING, 0);
                    resolver.update(uri, values, null, null);
                    emit(callbackId, true, "Galeria > Movies/FrameFlow/" + safeName, "");
                } else {
                    File moviesDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES);
                    File targetDir = new File(moviesDir, "FrameFlow");
                    if (!targetDir.exists()) targetDir.mkdirs();
                    File outFile = new File(targetDir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    MediaScannerConnection.scanFile(
                        context,
                        new String[]{outFile.getAbsolutePath()},
                        new String[]{safeMime},
                        null
                    );
                    emit(callbackId, true, "Galeria > Movies/FrameFlow/" + safeName, "");
                }
            } catch (Exception e) {
                emit(callbackId, false, "", e.getMessage() != null ? e.getMessage() : "Erro ao salvar na galeria.");
            }
        });
    }

    private void emit(String callbackId, boolean success, String location, String error) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("success", success);
            obj.put("location", location);
            obj.put("error", error);
            String quoted = JSONObject.quote(obj.toString());
            webView.post(() -> webView.evaluateJavascript("window.__onGallerySaveResult('" + callbackId + "', " + quoted + ")", null));
        } catch (Exception ignored) {
        }
    }
}
