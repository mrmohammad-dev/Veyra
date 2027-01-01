using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class Desk : Form {
    const string HostName = "desk.veyra.example";
    readonly WebView2 browser = new WebView2 { Dock = DockStyle.Fill };
    static readonly string Data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Veyra", "Profile");

    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Desk());
    }

    Desk() {
        Text = "ویرا | میز فروش";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(420, 540);
        Size = new Size(1320, 900);
        BackColor = Color.FromArgb(255, 252, 246);
        Controls.Add(browser);
        Shown += Start;
    }

    static void OpenBrowser(string url) {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || u.Scheme != Uri.UriSchemeHttps ||
            u.UserInfo.Length != 0 || u.Host.Length == 0 || u.Host == HostName) return;
        try {
            Process.Start(new ProcessStartInfo { FileName = u.AbsoluteUri, UseShellExecute = true });
        } catch (System.ComponentModel.Win32Exception) {
            MessageBox.Show("مرورگر پیش‌فرض را بررسی کنید.", "Veyra");
        }
    }

    async void Start(object sender, EventArgs args) {
        try {
            var folder = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "desk");
            if (!File.Exists(Path.Combine(folder, "index.html")))
                throw new FileNotFoundException("Please extract all files before running Veyra.");
            Directory.CreateDirectory(Data);
            var env = await CoreWebView2Environment.CreateAsync(null, Data);
            await browser.EnsureCoreWebView2Async(env);
            var web = browser.CoreWebView2;
            web.Settings.AreHostObjectsAllowed = false;
            web.Settings.IsWebMessageEnabled = false;
            web.Settings.IsStatusBarEnabled = false;
            web.Settings.AreDevToolsEnabled = false;
            web.Settings.AreDefaultContextMenusEnabled = false;
            web.Settings.IsPasswordAutosaveEnabled = false;
            web.SetVirtualHostNameToFolderMapping(HostName,folder,CoreWebView2HostResourceAccessKind.DenyCors);
            web.NavigationStarting += (o, e) => {
                if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri) && uri.Scheme=="https" &&
                    uri.Host == HostName && uri.IsDefaultPort && uri.AbsolutePath=="/index.html") return;
                e.Cancel = true;
                OpenBrowser(e.Uri);
            };
            web.NewWindowRequested += (o, e) => {
                e.Handled = true;
                if (e.IsUserInitiated) OpenBrowser(e.Uri);
            };
            web.PermissionRequested += (o, e) => {
                e.State = e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead && e.IsUserInitiated
                    ? CoreWebView2PermissionState.Default : CoreWebView2PermissionState.Deny;
            };
            web.Navigate("https://" + HostName + "/index.html");
        } catch (WebView2RuntimeNotFoundException) {
            if (MessageBox.Show("برای اجرای ویرا باید Microsoft Edge WebView2 نصب باشد. صفحهٔ دریافت باز شود؟",
                "Veyra", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                OpenBrowser("https://developer.microsoft.com/microsoft-edge/webview2/");
            Close();
        } catch (Exception ex) {
            MessageBox.Show("راه‌اندازی ویرا انجام نشد.\n" + ex.Message, "Veyra", MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }
}
