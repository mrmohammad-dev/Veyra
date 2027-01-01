package dev.mrmohammad.veyra;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.print.PrintManager;
import android.view.WindowInsets;
import android.view.ViewGroup;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;

/** Network-free sales desk. Hosted stores always open in the system browser. */
public final class Desk extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final int EXPORT = 10, IMPORT = 11;
    private final ExecutorService files = Executors.newSingleThreadExecutor();
    private WebView web;
    private String pending;
    private ValueCallback<Uri[]> chooser;

    private void notifyUser(String message) {
        runOnUiThread(() -> Toast.makeText(this, message, Toast.LENGTH_LONG).show());
    }

    private final class LocalTools {
        @JavascriptInterface public void printInvoice() {
            runOnUiThread(() -> {
                if (web == null || isFinishing() || isDestroyed()) return;
                PrintManager pm = (PrintManager)getSystemService(PRINT_SERVICE);
                if (pm != null) pm.print("Veyra", web.createPrintDocumentAdapter("Veyra"), null);
                else notifyUser("سرویس چاپ دستگاه فعال نیست.");
            });
        }

        @JavascriptInterface public void saveFile(String json) {
            runOnUiThread(() -> {
                if (pending != null || isDestroyed()) return;
                pending = json;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                        .putExtra(Intent.EXTRA_TITLE, "veyra-" + System.currentTimeMillis() + ".json");
                try { startActivityForResult(i, EXPORT); }
                catch (ActivityNotFoundException e) {
                    pending = null;
                    notifyUser("انتخاب فایل در دسترس نیست.");
                }
            });
        }
    }

    private final class Assets extends WebViewClient {
        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // Android requires the lost view to be discarded, even when retrying.
            if (view == web) {
                discardView();
                if (!isFinishing() && !isDestroyed()) {
                    new AlertDialog.Builder(Desk.this)
                            .setTitle("نمایش صفحه متوقف شد")
                            .setMessage("ویرا را دوباره باز کنید. اگر مشکل ادامه داشت، Android System WebView را به‌روز کنید. اطلاعات برنامه را پاک نکنید.")
                            .setPositiveButton("تلاش دوباره", (dialog, which) -> recreate())
                            .setNegativeButton("بستن", (dialog, which) -> finish())
                            .setCancelable(false)
                            .show();
                }
            }
            return true;
        }

        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            String path = uri.getPath();
            if (ORIGIN.equals("https://" + uri.getAuthority()) && "https".equals(uri.getScheme())
                    && path != null && path.matches("/(index\\.html|static/[a-zA-Z0-9._-]+)")) {
                String type = path.endsWith(".js") ? "application/javascript" :
                        path.endsWith(".css") ? "text/css" :
                        path.endsWith(".woff2") ? "font/woff2" :
                        path.endsWith(".wasm") ? "application/wasm" :
                        path.endsWith(".svg") ? "image/svg+xml" :
                        path.endsWith(".html") ? "text/html" : "text/plain";
                try { return new WebResourceResponse(type, null, getAssets().open(path.substring(1))); }
                catch (IOException ignored) { /* serve the same local error as blocked URLs */ }
            }
            return new WebResourceResponse("text/plain","utf-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));
        }

        @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (request.isForMainFrame() && "https".equals(uri.getScheme()) && uri.getHost()!=null
                    && uri.getUserInfo()==null && !ORIGIN.equals("https://"+uri.getAuthority())) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)); }
                catch (ActivityNotFoundException ex) { notifyUser("مرورگر در دسترس نیست."); }
            }
            return true;
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(255,252,246));
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(19,38,52));
        root.addView(web);
        root.setOnApplyWindowInsetsListener((v,insets) -> {
            if (Build.VERSION.SDK_INT >= 35) {
                android.graphics.Insets edges = insets.getInsets(WindowInsets.Type.systemBars() |
                    WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(edges.left,edges.top,edges.right,edges.bottom);
                return WindowInsets.CONSUMED;
            }
            return insets;
        });
        setContentView(root);
        WebSettings settings = web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new Assets());
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback,
                                                        FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = callback;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("application/json")
                        .addCategory(Intent.CATEGORY_OPENABLE);
                try { startActivityForResult(i, IMPORT); }
                catch (ActivityNotFoundException e) { chooser = null; return false; }
                return true;
            }
        });
        web.addJavascriptInterface(new LocalTools(), "VeyraNative");
        web.loadUrl(ORIGIN+"/index.html");
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request,result,data);
        Uri uri = result == RESULT_OK && data!=null ? data.getData() : null;
        if(uri!=null && !"content".equals(uri.getScheme())) uri=null;
        if (request == IMPORT && chooser!=null) {
            chooser.onReceiveValue(uri==null ? null : new Uri[]{uri});
            chooser = null;
        } else if (request == EXPORT) {
            final Uri dest=uri;
            final String payload=pending;
            pending=null;
            if(dest!=null && payload!=null) files.execute(() -> {
                try(OutputStream stream=getContentResolver().openOutputStream(dest,"wt")) {
                    if(stream==null) throw new IOException("No output stream");
                    stream.write(payload.getBytes(StandardCharsets.UTF_8));
                } catch(IOException | SecurityException ex) {
                    notifyUser("ذخیرهٔ پشتیبان انجام نشد.");
                    return;
                }
                notifyUser("پشتیبان ذخیره شد.");
            });
        }
    }
    @Override public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("document.querySelector('dialog[open]')!=null||document.body.matches('.printing,.inDesk,.onlineForm')", active -> {
            if (web == null) return;
            if ("true".equals(active)) web.evaluateJavascript("window.dispatchEvent(new Event('device-back'))",null);
            else moveTaskToBack(true);
        });
    }
    private void discardView() {
        if (web == null) return;
        if (chooser!=null) {
            chooser.onReceiveValue(null);
            chooser = null;
        }
        if (web.getParent() instanceof ViewGroup) ((ViewGroup)web.getParent()).removeView(web);
        web.destroy();
        web = null;
    }
    @Override protected void onDestroy() {
        discardView();
        files.shutdown();
        super.onDestroy();
    }
}
