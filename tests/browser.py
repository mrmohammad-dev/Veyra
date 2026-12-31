"""Exercise the actual CLI with isolated, disposable stores and a real browser."""

import argparse
import os
import shutil
import socket
import subprocess
import sys
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import URLError
from urllib.request import urlopen

from playwright.sync_api import Browser, Page, expect, sync_playwright


@contextmanager
def serve(demo: bool, sandbox: bool = False) -> Iterator[str]:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    url = f"http://127.0.0.1:{port}"
    with TemporaryDirectory() as tmp:
        args = [sys.executable, "-m", "veyra", "--port", str(port), "--data", tmp]
        args.append("--sandbox" if sandbox else ("--demo" if demo else "--local"))
        proc = subprocess.Popen(args, stderr=subprocess.PIPE, stdout=subprocess.DEVNULL)
        try:
            for _ in range(100):
                if proc.poll() is not None:
                    raise RuntimeError(proc.communicate()[1].decode()[-500:])
                try:
                    with urlopen(url, timeout=0.5) as r:
                        if r.status == 200:
                            break
                except URLError:
                    time.sleep(0.07)
            else:
                raise RuntimeError("Server did not start")
            yield url
        finally:
            proc.terminate()
            proc.wait(timeout=10)


def press(page: Page, name: str) -> None:
    page.get_by_role("button", name=name, exact=True).click(timeout=4000)


def shot(p: Page, out: Path, name: str) -> None:
    p.locator(".toast").wait_for(state="hidden", timeout=5500)
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
    p.screenshot(path=out / (name + ".png"), full_page=True)


def demo(page: Page, out: Path) -> None:
    expect(page.locator(".item")).to_have_count(4)
    expect(page.locator(".pay")).to_contain_text("۹٬۲۹۱٬۰۰۰")
    shot(page, out, "desk")
    for w in [320, 390, 880, 1024, 1280]:
        page.set_viewport_size({"width": w, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if w == 390:
            shot(page, out, "mobile")
    page.set_viewport_size({"width": 1440, "height": 930})
    press(page, "افزایش 1")
    page.reload()
    expect(page.get_by_label("تعداد ردیف 1")).to_have_value("۴")
    press(page, "کاهش 1")
    press(page, "صدور پیش‌فاکتور")
    expect(page.get_by_role("dialog")).to_contain_text("۹٬۲۹۱٬۰۰۰")
    shot(page, out, "quote")
    with page.expect_download() as downloaded:
        press(page, "دریافت PDF")
    downloaded.value.save_as(out / "sample.pdf")
    assert (out / "sample.pdf").read_bytes()[:5] == b"%PDF-"
    press(page, "کپی پیام")
    expect(page.get_by_role("dialog")).to_contain_text("کپی شد")
    assert "۹٬۲۹۱٬۰۰۰" in page.evaluate("navigator.clipboard.readText()")
    press(page, "ثبت فروش")
    press(page, "تأیید و کسر از انبار")
    expect(page.get_by_role("dialog")).to_contain_text("ثبت نهایی")
    press(page, "بستن")
    expect(page.locator(".item")).to_have_count(0)
    page.locator("nav button").nth(2).click()
    expect(page.locator(".record").first).to_contain_text("۱۵ دست")
    page.locator("nav button").nth(1).click()
    page.get_by_text("پیگیری امروز", exact=False).click()
    expect(page.locator(".record")).to_have_count(1)
    page.locator("nav button").first.click()
    page.set_viewport_size({"width": 390, "height": 844})
    page.locator("#draft").fill("دو دست لنت جلو ۲۰۶، ۹۹ تا شمع بوش")
    press(page, "بررسی سفارش")
    expect(page.locator(".issue")).to_have_count(2)
    expect(page.get_by_role("button", name="صدور پیش‌فاکتور")).to_be_disabled()
    press(page, "کپی پرسش برای مشتری")
    assert "تیپ ۲" in page.evaluate("navigator.clipboard.readText()")
    shot(page, out, "review")
    page.locator(".part").first.click()
    page.get_by_role("dialog").locator(".listing").first.click()
    page.get_by_label("تعداد ردیف 2").fill("۲")
    expect(page.locator(".issue")).to_have_count(0)
    press(page, "صدور پیش‌فاکتور")
    press(page, "ابطال پیش‌فاکتور")
    press(page, "تأیید ابطال")
    expect(page.get_by_role("dialog")).to_contain_text("باطل‌شده")
    press(page, "بستن")
    page.locator(".pastrow .link").first.click()
    expect(page.locator(".item")).to_have_count(4)
    press(page, "ضبط صدا")
    expect(page.get_by_role("dialog")).to_contain_text("Vosk")
    page.keyboard.press("Escape")
    assert not page.locator("dialog").count()


def blank(page: Page, out: Path) -> None:
    page.set_viewport_size({"width": 375, "height": 820})
    press(page, "مشتری جدید")
    page.locator('[name="name"]').fill("مشتری آزمایشی")
    page.locator('[name="phone"]').fill("۰۹۱۲۰۰۰۰۰۰۰")
    page.locator('[name="tier"]').select_option("bulk")
    press(page, "ذخیره")
    expect(page.locator("#buyer")).to_have_value("1")
    page.locator("nav button").nth(2).click()
    press(page, "افزودن کالا")
    for field, v in {
        "name": "پیچ چرخ",
        "brand": "نمونه",
        "price": "۲۵۰۰۰",
        "stock": "۱۲",
        "sku": "w-1",
        "aliases": "پیچ کوچک، پیچ تست",
    }.items():
        page.locator(f'[name="{field}"]').fill(v)
    press(page, "ذخیره کالا")
    expect(page.locator(".record")).to_have_count(1)
    page.locator(".record").click()
    page.locator('[name="stock"]').fill("۸")
    press(page, "ذخیره کالا")
    expect(page.locator(".record")).to_contain_text("۸ عدد")
    page.locator("nav button").first.click()
    page.locator("#draft").fill("چهار عدد پیچ تست")
    press(page, "بررسی سفارش")
    expect(page.locator(".pay")).to_contain_text("۹۰٬۰۰۰")
    press(page, "صدور پیش‌فاکتور")
    press(page, "ثبت فروش")
    press(page, "تأیید و کسر از انبار")
    expect(page.get_by_role("dialog")).to_contain_text("ثبت نهایی")
    press(page, "بستن")
    page.locator("nav button").nth(2).click()
    expect(page.locator(".record")).to_contain_text("۴ عدد")
    shot(page, out, "stock")
    page.locator(".store").click()
    page.locator('[name="name"]').fill("تست فروشگاه")
    press(page, "ذخیره")
    expect(page.locator(".store")).to_contain_text("تست فروشگاه")


def business(page: Page, out: Path) -> None:
    def fill(name: str, value: str) -> None:
        page.locator('[name="' + name + '"]').fill(value)

    def nav(text: str) -> None:
        page.locator("nav").get_by_role("button", name=text, exact=True).click()

    expect(page.locator(".signin")).to_be_visible()
    shot(page, out, "signup")
    press(page, "تعرفهٔ اشتراک")
    expect(page.locator(".signin")).to_contain_text("۴٬۴۹۰٬۰۰۰")
    press(page, "بازگشت")
    page.set_viewport_size({"width": 390, "height": 844})
    shot(page, out, "signup-mobile")
    fill("name", "پوشاک باران")
    page.locator("select[name=sector]").select_option("fashion")
    fill("username", "baran")
    fill("password", "only-fixture-123")
    press(page, "ساخت فروشگاه")
    initial = page.locator(".secret code").inner_text()
    press(page, "کد را ذخیره کردم")
    press(page, "تعریف اولین کالا")
    expect(page.get_by_role("dialog")).to_contain_text("سایز")
    for key, value in {
        "name": "کتانی",
        "sku": "SH-042",
        "brand": "باران",
        "option1": "سفید",
        "option2": "۴۲",
        "stock": "۲۰",
        "price": "۱۴۰۰۰۰۰",
    }.items():
        fill(key, value)
    expect(page.locator("[name=unit]")).to_have_value("جفت")
    press(page, "ذخیره کالا")
    press(page, "تعریف اولین مشتری")
    fill("name", "شرکت یاس")
    press(page, "ذخیره")
    expect(page.locator("#buyer")).to_have_value("1")
    page.locator("#draft").fill("۳ جفت کتانی سفید ۴۲")
    press(page, "بررسی سفارش")
    expect(page.locator(".pay")).to_contain_text("۴٬۲۰۰٬۰۰۰")
    press(page, "صدور پیش‌فاکتور")
    expect(page.get_by_role("dialog")).to_contain_text("کتانی سفید ۴۲")
    with page.expect_download() as sale:
        press(page, "دریافت PDF")
    sale.value.save_as(out / "fashion-quote.pdf")
    press(page, "ثبت فروش")
    press(page, "تأیید و کسر از انبار")
    expect(page.get_by_role("dialog")).to_contain_text("ثبت نهایی")
    press(page, "بستن")
    nav("گزارش‌ها")
    expect(page.locator(".stats")).to_contain_text("۴٬۲۰۰٬۰۰۰")
    page.locator(".reports select").select_option("30")
    expect(page.locator(".salesplot rect")).to_have_count(30)
    shot(page, out, "sales-mobile")
    press(page, "خرید اشتراک")
    expect(page.locator(".membership")).to_have_attribute("aria-current", "page")
    pay = page.get_by_role("button", name="پرداخت آزمایشی", exact=True)
    expect(pay).to_be_disabled()
    page.locator("[value=year]").check()
    page.locator(".accept input").check()
    for w in (320, 390, 740, 880, 1024, 1440):
        page.set_viewport_size({"width": w, "height": 900})
        assert page.evaluate("document.body.scrollWidth <= innerWidth")
        if w in (390, 1440):
            shot(page, out, "billing-mobile" if w == 390 else "billing")
    pay.click()
    press(page, "انصراف")
    expect(page.get_by_role("dialog")).to_contain_text("لغو شده")
    press(page, "بازگشت به خرید")
    page.locator(".accept input").check()
    pay.click()
    press(page, "تأیید پرداخت")
    expect(page.locator(".paid")).to_be_visible()
    with page.expect_download() as receipt:
        press(page, "دریافت رسید PDF")
    receipt.value.save_as(out / "subscription.pdf")
    assert (out / "subscription.pdf").read_bytes()[:5] == b"%PDF-"
    press(page, "بستن")
    expect(page.locator(".paymentRow")).to_have_count(2)
    expect(page.locator(".subTop")).to_contain_text("۳۷۹")
    page.locator("[value=quarter]").check()
    page.locator(".accept input").check()
    pay.click()
    press(page, "تأیید پرداخت")
    expect(page.locator(".paid")).to_be_visible()
    press(page, "بستن")
    expect(page.locator(".subTop")).to_contain_text("۴۶۹")
    page.reload()
    expect(page.locator(".paymentRow")).to_have_count(3)
    shot(page, out, "renewal")
    page.locator(".store").click()
    press(page, "ساخت کد دعوت")
    invite = page.locator(".secret code").inner_text()
    press(page, "خروج از حساب")
    press(page, "از مدیر فروشگاه کد دعوت دارم")
    fill("username", "seller")
    fill("code", invite)
    fill("password", "temporary-fixture")
    press(page, "پیوستن به تیم")
    press(page, "کد را ذخیره کردم")
    nav("انبار")
    expect(page.locator(".record")).to_contain_text("۱۷ جفت")
    expect(page.locator(".membership")).to_have_count(0)
    expect(page.locator(".record")).to_be_disabled()
    page.locator(".store").click()
    press(page, "خروج از حساب")
    press(page, "رمزم را فراموش کردم")
    fill("username", "baran")
    fill("code", initial)
    fill("password", "fresh-password")
    press(page, "تغییر رمز")
    press(page, "کد را ذخیره کردم")
    page.locator(".store").click()
    expect(page.locator(".preferences")).to_contain_text("seller")
    press(page, "قطع دسترسی")
    expect(page.locator(".preferences")).to_contain_text("غیرفعال")
    shot(page, out, "team")


def verify(browser: Browser, out: Path) -> None:
    for fn in (business, demo, blank):
        with serve(fn is demo, fn is business) as url:
            context = browser.new_context(
                viewport={"width": 1440, "height": 930},
                permissions=["clipboard-read", "clipboard-write"],
            )
            page = context.new_page()
            errors: list[Exception] = []
            page.on("pageerror", errors.append)
            page.set_default_timeout(5000)
            try:
                page.goto(url, wait_until="networkidle")
                fn(page, out)
                assert not errors, errors
                print(fn.__name__, "OK")
            except Exception:
                page.screenshot(path=out / "failed.png", full_page=True)
                print(errors[:3])
                raise
            finally:
                context.close()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    out = parser.parse_args().out
    out.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM") or shutil.which("chromium")
        )
        try:
            verify(browser, out)
        finally:
            browser.close()


if __name__ == "__main__":
    main()
