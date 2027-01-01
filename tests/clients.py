"""Exercise the actual packaged assets without the Veyra network API."""

import argparse
import json
import os
import shutil
import threading
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from mimetypes import guess_type
from pathlib import Path

from playwright.sync_api import Browser, Page, expect, sync_playwright


def assets(build: Path) -> dict[str, bytes]:
    with (
        zipfile.ZipFile(build / "Veyra-1.1.0.apk") as android,
        zipfile.ZipFile(build / "Veyra-Portable-1.1.0-x64.zip") as windows,
    ):
        assert android.testzip() is None and windows.testzip() is None
        assert "classes.dex" in android.namelist()
        assert windows.read("Veyra.exe").startswith(b"MZ")
        data = {
            name[6:]: android.read(name)
            for name in android.namelist()
            if name.startswith("assets/")
        }
        assert data["/static/match.wasm"].startswith(b"\x00asm")
        for key, payload in data.items():
            assert (
                windows.read("desk" + key) == payload == (build / "device" / key[1:]).read_bytes()
            ), key
        return data


def scenario(page: Page, out: Path) -> None:
    def press(name: str) -> None:
        page.get_by_role("button", name=name, exact=True).click()

    def fill(name: str, value: str) -> None:
        page.locator('[name="' + name + '"]').fill(value)

    def photo(name: str) -> None:
        page.locator(".toast").wait_for(state="hidden")
        assert page.evaluate("document.body.scrollWidth <= innerWidth")
        page.screenshot(path=out / (name + ".png"), full_page=True)

    page.locator(".device").wait_for()
    photo("device")
    press("اتصال به سرور")
    fill("server", "http://example.com")
    press("باز کردن فروشگاه")
    expect(page.get_by_role("alert")).to_be_visible()
    press("روی این دستگاه")
    fill("name", "پوشاک باران")
    page.locator("[name=sector]").select_option("fashion")
    press("ساخت فروشگاه")
    press("تعریف اولین کالا")
    for key, value in {
        "name": "کتانی",
        "sku": "SH-42",
        "option1": "سفید",
        "option2": "۴۲",
        "price": "۱۵۰۰۰۰۰",
        "brand": "باران",
        "stock": "۱۲",
    }.items():
        fill(key, value)
    press("ذخیره کالا")
    press("تعریف اولین مشتری")
    fill("name", "مشتری نمونه")
    press("ذخیره")
    expect(page.locator("#buyer")).to_have_value("1")
    expect(page.get_by_text("ضبط صدا", exact=True)).to_have_count(0)
    page.locator("#draft").fill("سه جفت کتانی سفید ۴۲")
    press("بررسی سفارش")
    expect(page.locator(".pay")).to_contain_text("۴٬۵۰۰٬۰۰۰")
    photo("device-sale")
    press("صدور پیش‌فاکتور")
    press("ثبت فروش")
    press("تأیید و کسر از انبار")
    expect(page.get_by_role("dialog")).to_contain_text("ثبت نهایی")
    press("چاپ و PDF")
    expect(page.locator(".printPage")).to_contain_text("۴٬۵۰۰٬۰۰۰")
    page.pdf(path=out / "offline.pdf", format="A4")
    press("بازگشت")
    page.reload()
    press("انبار")
    expect(page.locator(".record")).to_contain_text("۹ جفت")
    press("سفارش‌ها")
    expect(page.locator(".record")).to_contain_text("ثبت نهایی")
    press("خانه")
    with page.expect_download() as save:
        press("ذخیرهٔ پشتیبان")
    save.value.save_as(out / "test.json")


def verify(browser: Browser, build: Path, out: Path) -> None:
    documents = assets(build)

    class Host(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            if self.path not in documents:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", guess_type(self.path)[0] or "application/octet-stream")
            self.end_headers()
            self.wfile.write(documents[self.path])

        def log_message(self, format: str, *args: object) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Host)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        for i, width in enumerate((390, 1366)):
            context = browser.new_context(viewport={"width": width, "height": 870})
            page = context.new_page()
            page.set_default_timeout(6500)
            errors: list[Exception] = []
            page.on("pageerror", errors.append)
            try:
                page.goto(
                    f"http://127.0.0.1:{server.server_port}/index.html", wait_until="networkidle"
                )
                if i == 0:
                    scenario(page, out)
                else:
                    backup = out / "test.json"
                    damaged = json.loads(backup.read_bytes())
                    damaged["db"]["parts"][0]["price"] = 0
                    file = page.locator("input[type=file]")
                    file.set_input_files(
                        {
                            "name": "invalid.json",
                            "mimeType": "application/json",
                            "buffer": json.dumps(damaged).encode(),
                        }
                    )
                    expect(page.get_by_role("alert")).to_contain_text("معتبر نیست")
                    expect(page.get_by_role("button", name="تأیید بازیابی")).to_have_count(0)
                    file.set_input_files(backup)
                    page.get_by_role("button", name="تأیید بازیابی").click()
                    page.get_by_role("button", name="انبار", exact=True).click()
                    expect(page.locator(".record")).to_contain_text("۹ جفت")
                    page.get_by_role("button", name="گزارش‌ها").click()
                    expect(page.locator(".stats")).to_contain_text("۴٬۵۰۰٬۰۰۰")
                    page.screenshot(path=out / "device-desktop.png", full_page=True)
                assert not errors, errors
            except Exception:
                print(errors)
                page.screenshot(path=out / "failed.png", full_page=True)
                raise
            finally:
                context.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


def main() -> None:
    args = argparse.ArgumentParser()
    args.add_argument("--out", type=Path, default=Path("build/qa"))
    dest = args.parse_args().out
    dest.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM") or shutil.which("chromium")
        )
        try:
            verify(browser, Path("build"), dest)
        finally:
            browser.close()
    print("Both packages: assets, offline sale, reload, PDF, backup and restore passed.")


if __name__ == "__main__":
    main()
