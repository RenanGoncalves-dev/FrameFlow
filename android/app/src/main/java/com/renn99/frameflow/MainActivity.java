package com.renn99.frameflow;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import com.getcapacitor.BridgeWebViewClient;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    private ValueCallback<Uri[]> pendingFilePathCallback;
    private ActivityResultLauncher<Intent> fileChooserLauncher;
    private float safeTopDp = 0f;
    private float safeBottomDp = 0f;
    private float safeLeftDp = 0f;
    private float safeRightDp = 0f;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        fileChooserLauncher = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(),
            result -> {
                ValueCallback<Uri[]> callback = pendingFilePathCallback;
                pendingFilePathCallback = null;
                if (callback == null) {
                    return;
                }

                Uri[] uris = extractUris(result.getResultCode(), result.getData());
                if (uris != null) {
                    for (Uri uri : uris) {
                        if (uri != null) {
                            try {
                                getContentResolver().takePersistableUriPermission(
                                    uri,
                                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                                );
                            } catch (SecurityException | UnsupportedOperationException ignored) {
                                // Non-persistable URIs (e.g. from ACTION_GET_CONTENT / Gallery) already have temporary read grant
                            }
                        }
                    }
                }
                callback.onReceiveValue(uris);
            }
        );

        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        WindowInsetsControllerCompat insetsController =
            new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        insetsController.setAppearanceLightStatusBars(false);
        insetsController.setAppearanceLightNavigationBars(false);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            WebSettings settings = webView.getSettings();
            settings.setAllowContentAccess(true);
            settings.setAllowFileAccess(true);

            ViewCompat.setOnApplyWindowInsetsListener(webView, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                float density = getResources().getDisplayMetrics().density;
                if (density <= 0f) density = 1f;
                safeTopDp = bars.top / density;
                safeBottomDp = bars.bottom / density;
                safeLeftDp = bars.left / density;
                safeRightDp = bars.right / density;
                injectSafeAreaCssVars(webView);
                return windowInsets;
            });
            ViewCompat.requestApplyInsets(webView);

            webView.setWebViewClient(new BridgeWebViewClient(getBridge()) {
                @Override
                public void onPageFinished(WebView view, String url) {
                    super.onPageFinished(view, url);
                    injectSafeAreaCssVars(view);
                }
            });

            webView.addJavascriptInterface(
                new YtDlpBridge(this, webView),
                "AndroidYtDlp"
            );

            webView.addJavascriptInterface(
                new MediaGalleryBridge(this, webView),
                "AndroidMediaGallery"
            );

            webView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                @Override
                public boolean onShowFileChooser(
                    WebView view,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
                ) {
                    if (isVideoChooser(fileChooserParams)) {
                        launchVideoChooser(filePathCallback, fileChooserParams);
                        return true;
                    }
                    return super.onShowFileChooser(view, filePathCallback, fileChooserParams);
                }
            });
        }
    }

    private boolean isVideoChooser(WebChromeClient.FileChooserParams params) {
        if (params == null) return false;
        String[] acceptTypes = params.getAcceptTypes();
        if (acceptTypes == null) return false;
        for (String type : acceptTypes) {
            if (type != null && type.trim().toLowerCase().startsWith("video/")) {
                return true;
            }
        }
        return false;
    }

    private void launchVideoChooser(
        ValueCallback<Uri[]> filePathCallback,
        WebChromeClient.FileChooserParams params
    ) {
        if (pendingFilePathCallback != null) {
            pendingFilePathCallback.onReceiveValue(null);
            pendingFilePathCallback = null;
        }
        pendingFilePathCallback = filePathCallback;

        boolean allowMultiple = params != null
            && params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE;

        // Primary: ACTION_OPEN_DOCUMENT surfaces Google Drive, Files, Downloads, and Videos
        Intent openDocIntent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        openDocIntent.addCategory(Intent.CATEGORY_OPENABLE);
        openDocIntent.setType("video/*");
        openDocIntent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        if (allowMultiple) {
            openDocIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }

        // Secondary: ACTION_GET_CONTENT & Gallery ACTION_PICK so OEM Gallery apps also appear
        List<Intent> extraIntents = new ArrayList<>();

        Intent getContentIntent = new Intent(Intent.ACTION_GET_CONTENT);
        getContentIntent.addCategory(Intent.CATEGORY_OPENABLE);
        getContentIntent.setType("video/*");
        getContentIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (allowMultiple) {
            getContentIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }
        extraIntents.add(getContentIntent);

        Intent galleryIntent = new Intent(Intent.ACTION_PICK, MediaStore.Video.Media.EXTERNAL_CONTENT_URI);
        galleryIntent.setType("video/*");
        if (allowMultiple) {
            galleryIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }
        extraIntents.add(galleryIntent);

        Intent chooser = Intent.createChooser(openDocIntent, "Selecionar vídeo");
        chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, extraIntents.toArray(new Intent[0]));

        try {
            fileChooserLauncher.launch(chooser);
        } catch (ActivityNotFoundException e) {
            if (pendingFilePathCallback != null) {
                pendingFilePathCallback.onReceiveValue(null);
                pendingFilePathCallback = null;
            }
        }
    }

    private Uri[] extractUris(int resultCode, Intent data) {
        if (resultCode != Activity.RESULT_OK || data == null) {
            return null;
        }
        ClipData clipData = data.getClipData();
        if (clipData != null && clipData.getItemCount() > 0) {
            int count = clipData.getItemCount();
            Uri[] uris = new Uri[count];
            for (int i = 0; i < count; i++) {
                uris[i] = clipData.getItemAt(i).getUri();
            }
            return uris;
        }
        Uri single = data.getData();
        if (single != null) {
            return new Uri[] { single };
        }
        return WebChromeClient.FileChooserParams.parseResult(resultCode, data);
    }

    private void injectSafeAreaCssVars(WebView webView) {
        if (webView == null) return;
        String js = String.format(
            Locale.US,
            "document.documentElement.style.setProperty('--android-safe-top','%.2fpx');" +
            "document.documentElement.style.setProperty('--android-safe-bottom','%.2fpx');" +
            "document.documentElement.style.setProperty('--android-safe-left','%.2fpx');" +
            "document.documentElement.style.setProperty('--android-safe-right','%.2fpx');",
            safeTopDp, safeBottomDp, safeLeftDp, safeRightDp
        );
        webView.post(() -> webView.evaluateJavascript(js, null));
    }
}
