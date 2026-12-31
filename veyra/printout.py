from datetime import datetime
from html import escape
from pathlib import Path

from persiantools.jdatetime import JalaliDate

from .store import Document


def fa(value: object) -> str:
    return str(value).translate(str.maketrans("0123456789,", "۰۱۲۳۴۵۶۷۸۹٬"))


def money(value: int) -> str:
    return fa(format(value, ","))


def date(value: str) -> str:
    return fa(JalaliDate(datetime.fromisoformat(value).date()).strftime("%Y/%m/%d"))


def pdf(q: Document) -> bytes:
    from weasyprint import HTML

    rows = "".join(
        f"""<tr><td>{fa(i)}</td><td class="part">{escape(p["name"])} {escape(p.get("option1") or "")} {escape(p.get("option2") or "")} · {escape(p["brand"])}
    <div dir="ltr">{escape(p["sku"])}</div></td><td>{fa(p["qty"])} {p["unit"]}</td>
    <td>{money(p["price"])}</td><td>{money(p["price"] * p["qty"])}</td></tr>"""
        for i, p in enumerate(q["lines"], start=1)
    )
    title = {"sold": "سفارش ثبت‌شده", "open": "پیش‌فاکتور", "void": "پیش‌فاکتور باطل‌شده"}[q["status"]]
    note = (
        "اعتبار قیمت تا "
        + date(q["expires"])
        + " ساعت "
        + fa(q["expires"][11:16])
        + " | صدور پیش‌فاکتور به معنی رزرو موجودی نیست."
        if q["status"] == "open"
        else title
    )
    html = f"""
    <!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><title>{title}</title>
    <style>
    @font-face{{font-family:V;src:url('Vazirmatn.woff2')}}
    @page{{size:A4;margin:18mm 15mm; @bottom-center{{content:counter(page) "  /  " counter(pages);font:10pt V;color:#526174}}}}
    *{{box-sizing:border-box}}body{{margin:0;color:#12283b;font:11pt V}}
    h1{{font-size:21pt;padding:4mm 0;border-top:2mm solid #142b3a;margin:0}}
    header{{float:left;color:#c0481e}}b{{font-weight:normal}}p{{margin:2mm 0}}
    table{{border-collapse:collapse;width:100%;margin-top:7mm;text-align:center}}
    th{{background:#163045;color:white;font-weight:normal;padding:3mm 1mm}}
    tr,section{{break-inside:avoid}}td{{padding:3mm 1mm;border-bottom:.3mm solid #cbd4db}}
    .part{{text-align:right;width:40%;overflow-wrap:anywhere}}.part div{{color:#556777;font-size:9pt}}
    section{{margin-top:6mm;text-align:left}}h2{{background:#edf1f3;padding:3mm;font-size:14pt}}
    footer{{text-align:right;margin-top:8mm;color:#42505c;border-top:.5mm solid #eb6326;padding-top:3mm}}
    </style>
    <h1><header dir="ltr">V-{q["id"]:05d}</header>{title}</h1>
    <p>تاریخ صدور 　{date(q["created"])}　 ·　 تمام مبالغ به تومان</p>
    <p>فروشنده 　{escape(q["seller"]["name"])}　 <b dir="ltr">{escape(q["seller"]["phone"])}</b></p>
    <p>خریدار 　{escape(q["buyer"]["name"])}　 <b dir="ltr">{escape(q["buyer"]["phone"])}</b></p>
    <table><thead><tr><th>ردیف</th><th>شرح کالا و برند</th><th>تعداد</th><th>فی واحد</th><th>مبلغ کل</th></tr></thead>
    <tbody>{rows}</tbody></table>
    <section><p>جمع کالاها　{money(q["subtotal"])}</p>
    <p>تخفیف مشتری　{money(q["discount"])}</p>
    <h2>مبلغ نهایی　 {money(q["total"])} تومان</h2>
    <footer>{note}<br>این سند فاکتور رسمی مالیاتی نیست.</footer></section></html>"""
    return bytes(HTML(string=html, base_url=Path(__file__).parent / "static").write_pdf())
