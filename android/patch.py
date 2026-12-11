"""Chỉnh dự án Android do Capacitor sinh ra: cho phép http trong mạng nội bộ, giữ màn hình sáng,
đặt số phiên bản, tên ứng dụng và khóa ký. Chạy sau `cap sync`."""
import re, sys, pathlib, os

ver, code = sys.argv[1], sys.argv[2]
JAVA_UPDATER = r'''package vn.namlinh.digitalfnb;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Tải APK mới ngay trong ứng dụng rồi mở trình cài đặt của Android (không nhảy ra trình duyệt). */
public class DsUpdater {
    private final Activity act;
    private final WebView web;
    private volatile boolean busy = false;
    private File pending = null;

    public DsUpdater(Activity a, WebView w) { act = a; web = w; }

    private void js(final String code) { act.runOnUiThread(new Runnable() { public void run() { web.evaluateJavascript(code, null); } }); }
    private void state(String st, String msg) { js("window.dsApkState&&window.dsApkState(" + q(st) + "," + q(msg) + ")"); }
    private static String q(String s) { return "'" + (s == null ? "" : s.replace("\\", "\\\\").replace("'", "\\'").replace("\r", " ").replace("\n", " ")) + "'"; }

    @JavascriptInterface
    public boolean available() { return true; }

    /** Hỏi thẳng kho phát hành bản Android mới nhất (không cần máy chủ, không cần đăng nhập); trả kết quả qua window.dsApkLatest. */
    @JavascriptInterface
    public void latest(final String url) {
        new Thread(new Runnable() { public void run() {
            String body = "";
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(8000); c.setReadTimeout(8000); c.setUseCaches(false);
                if (c.getResponseCode() == 200) {
                    InputStream in = c.getInputStream();
                    byte[] buf = new byte[4096]; int n = in.read(buf);
                    if (n > 0) body = new String(buf, 0, n, "UTF-8");
                    in.close();
                }
            } catch (Exception e) { body = ""; }
            js("window.dsApkLatest&&window.dsApkLatest(" + q(body) + ")");
        } }).start();
    }

    /** Dò máy chủ cùng mạng: quét dải /24 của wifi trên cổng máy chủ, hỏi /api/hello; trả danh sách qua window.dsScanResult. */
    @JavascriptInterface
    public void scan(final int port, final String ident) {
        new Thread(new Runnable() { public void run() {
            final java.util.List<String> found = java.util.Collections.synchronizedList(new java.util.ArrayList<String>());
            try {
                String ip = localIp();
                if (ip != null) {
                    final String pre = ip.substring(0, ip.lastIndexOf('.') + 1);
                    java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(48);
                    for (int i = 1; i <= 254; i++) {
                        final String host = pre + i;
                        pool.execute(new Runnable() { public void run() {
                            try {
                                HttpURLConnection c = (HttpURLConnection) new URL("http://" + host + ":" + port + "/api/hello").openConnection();
                                c.setConnectTimeout(700); c.setReadTimeout(900); c.setUseCaches(false);
                                if (c.getResponseCode() == 200) {
                                    InputStream in = c.getInputStream();
                                    byte[] buf = new byte[512]; int n = in.read(buf);
                                    in.close();
                                    if (n > 0) {
                                        String b = new String(buf, 0, n, "UTF-8").trim();
                                        if (b.startsWith("{") && b.contains("\"app\":\"" + ident + "\"")) found.add("{\"ip\":\"" + host + "\",\"port\":" + port + ",\"hello\":" + b + "}");
                                    }
                                }
                            } catch (Exception e) { }
                        } });
                    }
                    pool.shutdown();
                    pool.awaitTermination(15, java.util.concurrent.TimeUnit.SECONDS);
                }
            } catch (Exception e) { }
            StringBuilder sb = new StringBuilder("[");
            synchronized (found) { for (int i = 0; i < found.size(); i++) { if (i > 0) sb.append(","); sb.append(found.get(i)); } }
            sb.append("]");
            js("window.dsScanResult&&window.dsScanResult(" + q(sb.toString()) + ")");
        } }).start();
    }

    private static String localIp() {
        String any = null;
        try {
            for (java.util.Enumeration<java.net.NetworkInterface> e = java.net.NetworkInterface.getNetworkInterfaces(); e.hasMoreElements();) {
                java.net.NetworkInterface ni = e.nextElement();
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (java.util.Enumeration<java.net.InetAddress> a = ni.getInetAddresses(); a.hasMoreElements();) {
                    java.net.InetAddress ad = a.nextElement();
                    if (ad instanceof java.net.Inet4Address && ad.isSiteLocalAddress()) {
                        if (ni.getName().startsWith("wlan")) return ad.getHostAddress();
                        if (any == null) any = ad.getHostAddress();
                    }
                }
            }
        } catch (Exception e) { }
        return any;
    }

    /** Bật theo dõi khách gọi món qua QR chạy nền (có thông báo chuông và rung khi tắt màn hình). */
    @JavascriptInterface
    public void watch(final String server, final String token) {
        try {
            if (Build.VERSION.SDK_INT >= 33 && act.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                act.requestPermissions(new String[] { "android.permission.POST_NOTIFICATIONS" }, 7002);
            }
            Intent i = new Intent(act, DsQrWatch.class);
            i.putExtra("server", server); i.putExtra("token", token);
            if (Build.VERSION.SDK_INT >= 26) act.startForegroundService(i); else act.startService(i);
        } catch (Exception e) { }
    }

    @JavascriptInterface
    public void unwatch() {
        try {
            act.getSharedPreferences("qrwatch", Activity.MODE_PRIVATE).edit().remove("token").apply();
            act.stopService(new Intent(act, DsQrWatch.class));
        } catch (Exception e) { }
    }

    /** App đang hiện trên màn hình thì không đẩy thông báo hệ thống (đã có thanh đỏ và loa trong app). */
    @JavascriptInterface
    public void visible(boolean v) { DsQrWatch.appVisible = v; }

    /** Tải và cài. Lần đầu Android hỏi cho phép "cài ứng dụng không rõ nguồn" cho Digital FnB. */
    @JavascriptInterface
    public void install(final String url) {
        if (busy) return;
        busy = true;
        new Thread(new Runnable() { public void run() {
            try {
                File dir = new File(act.getCacheDir(), "apk");
                dir.mkdirs();
                File[] old = dir.listFiles();
                if (old != null) for (File f : old) f.delete();
                File out = new File(dir, "DigitalFnB-update.apk");
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(15000); c.setReadTimeout(30000); c.setInstanceFollowRedirects(true);
                int code = c.getResponseCode();
                if (code != 200) { state("error", "Máy chủ tải trả về mã " + code); return; }
                long total = c.getContentLengthLong(), got = 0; int last = -1;
                InputStream in = c.getInputStream();
                FileOutputStream fo = new FileOutputStream(out);
                byte[] buf = new byte[32768]; int n;
                while ((n = in.read(buf)) > 0) {
                    fo.write(buf, 0, n); got += n;
                    if (total > 0) { int pct = (int) (got * 100 / total); if (pct != last) { last = pct; js("window.dsApkProgress&&window.dsApkProgress(" + pct + ")"); } }
                }
                fo.close(); in.close();
                if (got < 100000) { state("error", "File tải về bị thiếu"); return; }
                pending = out;
                launch();
            } catch (Exception e) {
                state("error", "Không tải được: " + e.getMessage());
            } finally { busy = false; }
        } }).start();
    }

    /** Gọi lại sau khi người dùng đã cho phép cài từ nguồn này. */
    @JavascriptInterface
    public void retryInstall() { if (pending != null && pending.exists()) launch(); else state("error", "Chưa có file, hãy bấm tải lại"); }

    private void launch() {
        try {
            if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
                state("permission", "Cần cho phép Digital FnB cài ứng dụng");
                Intent s = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.getPackageName()));
                s.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                act.startActivity(s);
                return;
            }
            Uri u = FileProvider.getUriForFile(act, act.getPackageName() + ".fileprovider", pending);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(u, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
            state("installing", "Đang mở trình cài đặt");
        } catch (Exception e) { state("error", "Không mở được trình cài đặt: " + e.getMessage()); }
    }
}
'''
JAVA_QRWATCH = r'''package vn.namlinh.digitalfnb;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/** Chạy nền khi tắt màn hình / ở app khác: hỏi máy chủ mỗi 4 giây, có khách gọi món qua QR thì báo bằng thông báo có chuông và rung. */
public class DsQrWatch extends Service {
    static final String CH_WATCH = "ds_watch", CH_QR = "ds_qr";
    static volatile boolean appVisible = false;
    private volatile boolean run = false;
    private Thread th;
    private PowerManager.WakeLock wl;
    private final Set<String> seen = new HashSet<String>();

    @Override public IBinder onBind(Intent i) { return null; }

    private void channels() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        nm.createNotificationChannel(new NotificationChannel(CH_WATCH, "Theo dõi khách gọi món", NotificationManager.IMPORTANCE_MIN));
        NotificationChannel q = new NotificationChannel(CH_QR, "Khách gọi món qua QR", NotificationManager.IMPORTANCE_HIGH);
        q.enableVibration(true);
        q.setVibrationPattern(new long[] { 0, 400, 200, 400 });
        nm.createNotificationChannel(q);
    }

    private PendingIntent open() {
        Intent i = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (i == null) i = new Intent();
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
    }

    @Override
    public int onStartCommand(Intent in, int flags, int startId) {
        SharedPreferences sp = getSharedPreferences("qrwatch", MODE_PRIVATE);
        if (in != null && in.hasExtra("server")) sp.edit().putString("server", in.getStringExtra("server")).putString("token", in.getStringExtra("token")).apply();
        final String server = sp.getString("server", ""), token = sp.getString("token", "");
        if (server.length() == 0 || token.length() == 0) { stopSelf(); return START_NOT_STICKY; }
        channels();
        Notification n = new NotificationCompat.Builder(this, CH_WATCH).setSmallIcon(getApplicationInfo().icon)
            .setContentTitle("Digital FnB").setContentText("Đang theo dõi khách gọi món qua QR").setContentIntent(open()).setOngoing(true).setPriority(NotificationCompat.PRIORITY_MIN).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(7001, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); else startForeground(7001, n);
        if (run) return START_STICKY;
        run = true;
        try { PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE); wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "digitalfnb:qrwatch"); wl.acquire(); } catch (Exception e) { }
        th = new Thread(new Runnable() { public void run() { loop(server, token); } });
        th.start();
        return START_STICKY;
    }

    private void loop(String server, String token) {
        while (run) {
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(server + "/api/qreq").openConnection();
                c.setConnectTimeout(4000); c.setReadTimeout(5000); c.setUseCaches(false);
                c.setRequestProperty("Authorization", "Bearer " + token);
                int code = c.getResponseCode();
                if (code == 401 || code == 403) { getSharedPreferences("qrwatch", MODE_PRIVATE).edit().remove("token").apply(); run = false; break; }
                if (code == 200) {
                    InputStream is = c.getInputStream();
                    ByteArrayOutputStream bo = new ByteArrayOutputStream();
                    byte[] buf = new byte[4096]; int n;
                    while ((n = is.read(buf)) > 0 && bo.size() < 200000) bo.write(buf, 0, n);
                    is.close();
                    JSONArray arr = new JSONArray(bo.toString("UTF-8"));
                    Set<String> now = new HashSet<String>();
                    for (int i = 0; i < arr.length(); i++) {
                        JSONObject o = arr.getJSONObject(i);
                        String id = o.optString("id");
                        now.add(id);
                        if (!seen.contains(id)) {
                            seen.add(id);
                            if (!appVisible) notifyQr(o.optString("tableName", "Bàn"), o.optBoolean("more", false), o.optString("kind", ""), id);
                        }
                    }
                    seen.retainAll(now);
                }
            } catch (Exception e) { }
            try { Thread.sleep(4000); } catch (InterruptedException e) { break; }
        }
        stopSelf();
    }

    private void notifyQr(String table, boolean more, String kind, String id) {
        boolean pay = "pay".equals(kind);
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        Notification n = new NotificationCompat.Builder(this, CH_QR).setSmallIcon(getApplicationInfo().icon)
            .setContentTitle(table + (pay ? " cần thanh toán" : more ? " gọi thêm món" : " gọi món")).setContentText(pay ? "Khách yêu cầu tính tiền qua QR" : "Khách gọi qua QR, chờ xác nhận")
            .setContentIntent(open()).setAutoCancel(true).setPriority(NotificationCompat.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).build();
        nm.notify(id.hashCode(), n);
    }

    @Override
    public void onDestroy() {
        run = false;
        if (th != null) th.interrupt();
        try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception e) { }
        super.onDestroy();
    }
}
'''
root = pathlib.Path("android")

# 1. Manifest: http trong mạng nội bộ (máy chủ Digital FnB chạy http), hướng màn hình theo máy
mf = root / "app/src/main/AndroidManifest.xml"
s = mf.read_text(encoding="utf-8")
if "usesCleartextTraffic" not in s:
    s = s.replace("<application", '<application\n        android:usesCleartextTraffic="true"', 1)
mf.write_text(s, encoding="utf-8")

# 2. Giữ màn hình sáng khi đang mở (quầy bán hàng và màn hình khách không được tự tắt)
for j in (root / "app/src/main/java").rglob("MainActivity.java"):
    t = j.read_text(encoding="utf-8")
    if "FLAG_KEEP_SCREEN_ON" not in t:
        t = t.replace("import com.getcapacitor.BridgeActivity;", "import android.content.Intent;\nimport android.net.Uri;\nimport android.os.Bundle;\nimport android.view.WindowManager;\nimport android.webkit.DownloadListener;\nimport com.getcapacitor.BridgeActivity;", 1)
        t = re.sub(r"public class MainActivity extends BridgeActivity \{\s*\}",
                   "public class MainActivity extends BridgeActivity {\n    @Override\n    public void onCreate(Bundle savedInstanceState) {\n        super.onCreate(savedInstanceState);\n        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);\n        // cập nhật ứng dụng ngay trong app: tải APK và mở trình cài đặt của Android\n        this.bridge.getWebView().addJavascriptInterface(new DsUpdater(this, this.bridge.getWebView()), \"DSUpdater\");\n        // bấm liên kết tải .apk: chuyển cho trình duyệt hệ thống tải về (WebView mặc định không tải file)\n        this.bridge.getWebView().setDownloadListener(new DownloadListener() {\n            @Override\n            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {\n                try {\n                    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));\n                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);\n                    startActivity(i);\n                } catch (Exception e) { }\n            }\n        });\n    }\n}", t, count=1)
        j.write_text(t, encoding="utf-8")

# 2b. Cập nhật trong ứng dụng: quyền cài gói, lớp DsUpdater, và cho FileProvider của Capacitor đọc thư mục cache
if "REQUEST_INSTALL_PACKAGES" not in mf.read_text(encoding="utf-8"):
    m = mf.read_text(encoding="utf-8")
    m = m.replace("<application", '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />\n    <application', 1)
    mf.write_text(m, encoding="utf-8")
for j in (root / "app/src/main/java").rglob("MainActivity.java"):
    (j.parent / "DsUpdater.java").write_text(JAVA_UPDATER, encoding="utf-8")
    (j.parent / "DsQrWatch.java").write_text(JAVA_QRWATCH, encoding="utf-8")
# 2c. Theo dõi khách gọi món qua QR chạy nền: quyền thông báo, dịch vụ nền
m = mf.read_text(encoding="utf-8")
if "DsQrWatch" not in m:
    perms = "".join('<uses-permission android:name="android.permission.%s" />\n    ' % x for x in ("FOREGROUND_SERVICE", "FOREGROUND_SERVICE_DATA_SYNC", "POST_NOTIFICATIONS", "WAKE_LOCK", "VIBRATE"))
    m = m.replace("<application", perms + "<application", 1)
    m = m.replace("</application>", '<service android:name=".DsQrWatch" android:exported="false" android:foregroundServiceType="dataSync" />\n    </application>', 1)
    mf.write_text(m, encoding="utf-8")
fp = root / "app/src/main/res/xml/file_paths.xml"
fp.parent.mkdir(parents=True, exist_ok=True)
fp.write_text('<?xml version="1.0" encoding="utf-8"?>\n<paths xmlns:android="http://schemas.android.com/apk/res/android">\n    <external-path name="my_images" path="." />\n    <cache-path name="my_cache_images" path="." />\n</paths>\n', encoding="utf-8")

# 3. build.gradle: phiên bản + khóa ký
g = root / "app/build.gradle"
t = g.read_text(encoding="utf-8")
t = re.sub(r"versionCode \d+", "versionCode " + code, t, count=1)
t = re.sub(r'versionName "[^"]*"', 'versionName "' + ver + '"', t, count=1)
if os.environ.get("KEYSTORE_FILE") and "signingConfigs" not in t:
    sign = '''    signingConfigs {
        release {
            storeFile file(System.getenv("KEYSTORE_FILE"))
            storePassword System.getenv("KEYSTORE_PASSWORD")
            keyAlias System.getenv("KEY_ALIAS")
            keyPassword System.getenv("KEY_PASSWORD")
        }
    }
'''
    t = t.replace("    buildTypes {", sign + "    buildTypes {", 1)
    t = re.sub(r"(buildTypes \{\s*release \{)", r"\1\n            signingConfig signingConfigs.release", t, count=1)
g.write_text(t, encoding="utf-8")

# 4. Tên hiển thị
sx = root / "app/src/main/res/values/strings.xml"
x = sx.read_text(encoding="utf-8")
x = re.sub(r"(<string name=\"app_name\">)[^<]*(</string>)", r"\1Digital FnB\2", x)
x = re.sub(r"(<string name=\"title_activity_main\">)[^<]*(</string>)", r"\1Digital FnB\2", x)
sx.write_text(x, encoding="utf-8")
# 5. Biểu tượng ứng dụng: dùng cùng hình với bản Windows (installer/icon.png), đã dựng sẵn trong android/icons/res
import shutil
res = root / "app/src/main/res"
for d in res.glob("mipmap-*"):
    for n in ("ic_launcher.png", "ic_launcher_round.png", "ic_launcher_foreground.png", "ic_launcher.webp", "ic_launcher_round.webp", "ic_launcher_foreground.webp"):
        (d / n).unlink(missing_ok=True)
for d in res.glob("drawable*"):
    for n in ("ic_launcher_foreground.xml", "ic_launcher_background.xml"):
        (d / n).unlink(missing_ok=True)
shutil.copytree(pathlib.Path("icons/res"), res, dirs_exist_ok=True)
print("Đã chỉnh dự án Android: phiên bản", ver, "mã", code)
