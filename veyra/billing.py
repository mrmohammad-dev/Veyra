"""Prepaid subscriptions. Verification is separate from atomic entitlement grants."""

import re
import sqlite3
from datetime import datetime, timedelta
from html import escape
from pathlib import Path
from typing import Literal
from uuid import UUID, uuid4

import httpx
from fastapi import FastAPI, Request, Response
from fastapi.responses import RedirectResponse
from pydantic import Field

from . import store
from .accounts import SECTORS, TRIAL, Portal
from .models import Record
from .printout import date, fa, money
from .store import Document, Problem, transaction

PERIODS = {"month": ("یک‌ماهه", 30), "quarter": ("سه‌ماهه", 90), "year": ("یک‌ساله", 365)}
START = "https://www.zarinpal.com/pg/StartPay/"
FIELDS = "id,product,days,amount,gateway,state,created,paid_at,starts,ends,reference"


class Purchase(Record):
    product: Literal["month", "quarter", "year"]
    key: UUID
    expected: int = Field(gt=0, strict=True)


def plans(portal: Portal) -> list[Document]:
    return [
        {"id": k, "label": name, "days": days, "price": price}
        for (k, (name, days)), price in zip(PERIODS.items(), portal.prices, strict=True)
    ]


def gateway(action: str, payload: Document) -> Document:
    try:
        r = httpx.post(
            f"https://api.zarinpal.com/pg/v4/payment/{action}.json",
            json=payload,
            timeout=12,
            follow_redirects=False,
        )
        r.raise_for_status()
        result = r.json()
        if isinstance(result, dict) and isinstance(result.get("data"), dict):
            return dict(result["data"])
    except (httpx.HTTPError, ValueError):
        pass
    raise Problem("ارتباط با درگاه تکمیل نشد. اگر مبلغ کسر شده از سوابق، وضعیت را بررسی کنید.", 502)


def find(db: sqlite3.Connection, idx: str, shop: str | None = None) -> sqlite3.Row:
    row: sqlite3.Row | None = db.execute("SELECT * FROM payments WHERE id=?", (idx,)).fetchone()
    if not row or (shop and row["shop"] != shop):
        raise Problem("پرداخت پیدا نشد.", 404)
    return row


def public(row: sqlite3.Row) -> Document:
    data = {k: row[k] for k in FIELDS.split(",")}
    data["url"] = (
        START + row["authority"]
        if row["gateway"] == "zarinpal" and row["authority"] and row["state"] == "pending"
        else ""
    )
    return data


def checkout(portal: Portal, shop: str, body: Purchase) -> Document:
    plan = next(p for p in plans(portal) if p["id"] == body.product)
    if not (portal.merchant or portal.sandbox):
        raise Problem("درگاه این سرویس هنوز فعال نشده است.", 503)
    method = "test" if portal.sandbox else "zarinpal"
    idx = uuid4().hex
    moment = store.now()
    with transaction(portal.db, True) as db:
        prior = db.execute(
            "SELECT * FROM payments WHERE shop=? AND client_key=?", (shop, str(body.key))
        ).fetchone()
        if prior:
            if prior["product"] != body.product or prior["amount"] != body.expected:
                raise Problem("درخواست تکراری با مبلغ یا دورهٔ متفاوت.")
            return public(prior)
        if body.expected != plan["price"]:
            raise Problem("تعرفه تغییر کرده. صفحه را تازه کنید.")
        # Collapse two tabs clicking the same offer. Never reuse a paid request.
        existing = db.execute(
            """SELECT * FROM payments WHERE shop=? AND product=? AND amount=? AND
             state IN ('starting','pending') AND created>? ORDER BY created DESC LIMIT 1""",
            (shop, body.product, body.expected, (moment - timedelta(minutes=2)).isoformat()),
        ).fetchone()
        if existing:
            if existing["state"] == "starting":
                raise Problem("ساخت لینک پرداخت قبلی هنوز در جریان است.")
            return public(existing)
        db.execute(
            """INSERT INTO payments(id,shop,client_key,product,days,amount,gateway,state,created)
                       VALUES(?,?,?,?,?,?,?,'starting',?)""",
            (
                idx,
                shop,
                str(body.key),
                body.product,
                plan["days"],
                plan["price"],
                method,
                moment.isoformat(),
            ),
        )
    try:
        authority = "test" + idx
        if not portal.sandbox:
            result = gateway(
                "request",
                {
                    "merchant_id": portal.merchant,
                    "amount": plan["price"] * 10,
                    "currency": "IRR",
                    "description": "اشتراک ویرا " + plan["label"] + " " + idx[:12],
                    "callback_url": f"{portal.origin}/pay/return/{idx}",
                },
            )
            authority = str(result.get("authority", ""))
            if result.get("code") != 100 or not re.fullmatch(r"[a-zA-Z0-9_-]{16,80}", authority):
                raise Problem("درگاه لینک معتبری برنگرداند. دوباره تلاش کنید.", 502)
        with transaction(portal.db, True) as db:
            db.execute(
                "UPDATE payments SET state='pending',authority=? WHERE id=?", (authority, idx)
            )
            return public(find(db, idx))
    except (Problem, sqlite3.IntegrityError) as exc:
        with transaction(portal.db, True) as db:
            db.execute("UPDATE payments SET state='failed' WHERE id=?", (idx,))
        if isinstance(exc, Problem):
            raise
        raise Problem("شناسهٔ درگاه قبلاً استفاده شده است.", 502) from exc


def grant(portal: Portal, idx: str, reference: str) -> Document:
    with transaction(portal.db, True) as db:
        p = find(db, idx)
        if p["state"] == "paid":
            return public(p)
        if p["state"] not in ("pending", "cancelled") or (
            portal.sandbox and p["state"] == "cancelled"
        ):
            raise Problem("پرداخت آمادهٔ تأیید نیست.")
        if db.execute("SELECT 1 FROM payments WHERE reference=?", (reference,)).fetchone():
            raise Problem("این رسید قبلاً ثبت شده است.")
        until = db.execute("SELECT until_at FROM businesses WHERE id=?", (p["shop"],)).fetchone()[0]
        now = store.now()
        start = max(now, datetime.fromisoformat(until))
        end = start + timedelta(days=p["days"])
        db.execute(
            "UPDATE businesses SET paid=1,until_at=? WHERE id=?", (end.isoformat(), p["shop"])
        )
        db.execute(
            "UPDATE payments SET state='paid',reference=?,paid_at=?,starts=?,ends=? WHERE id=?",
            (reference, now.isoformat(), start.isoformat(), end.isoformat(), idx),
        )
        return public(find(db, idx))


def verify_payment(portal: Portal, p: sqlite3.Row) -> Document:
    if p["state"] == "paid":
        return public(p)
    if (
        p["gateway"] != "zarinpal"
        or not portal.merchant
        or p["state"] not in ("pending", "cancelled")
    ):
        raise Problem("این درخواست قابل بررسی نیست.")
    data = gateway(
        "verify",
        {"merchant_id": portal.merchant, "authority": p["authority"], "amount": p["amount"] * 10},
    )
    reference = str(data.get("ref_id", ""))
    if data.get("code") not in (100, 101) or not re.fullmatch("[1-9][0-9]{0,30}", reference):
        raise Problem(
            "بانک پرداخت را تأیید نکرده است. در صورت کسر مبلغ، دوباره وضعیت را بررسی کنید."
        )
    if data.get("amount", p["amount"] * 10) != p["amount"] * 10:
        raise Problem("مبلغ تأیید با سفارش تطبیق ندارد.")
    return grant(portal, p["id"], reference)


def receipt(p: sqlite3.Row) -> bytes:
    from weasyprint import HTML

    if p["state"] != "paid":
        raise Problem("پرداخت تأیید نشده است.")
    mark = "آزمایشی · بدون ارزش مالی" if p["gateway"] == "test" else "پرداخت تأیید شده"

    def timestamp(key: str) -> str:
        return date(p[key]) + "　" + fa(p[key][11:16])

    html = f"""<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8">
    <style>@font-face{{font-family:V;src:url('Vazirmatn.woff2')}}@page{{size:A5;margin:16mm}}
    body{{font:11pt V;margin:0;color:#142635;border-top:2mm solid #ed5c29}}
    h2{{margin:6mm 0 2mm}}p{{margin:2mm 0 5mm;color:#465961}}
    table{{width:100%;border-collapse:collapse;table-layout:fixed}}
    td{{width:34%;padding:3mm 0;border-bottom:1px solid #dfe3e4}}
    td+td{{width:66%;text-align:left;overflow-wrap:anywhere}}
    td[dir]{{font-size:10pt}}h3{{background:#edf1f2;padding:4mm}}
    footer{{margin-top:7mm;font-size:9pt;color:#53616a;text-align:center}}</style>
    <h2>رسید اشتراک ویرا</h2><p>{mark}</p><table>
    <tr><td>شماره سفارش</td><td dir="ltr">{p["id"][:12].upper()}</td></tr>
    <tr><td>کد پیگیری</td><td dir="ltr">{escape(p["reference"])}</td></tr>
    <tr><td>پرداخت</td><td>{timestamp("paid_at")}</td></tr>
    <tr><td>دورهٔ اشتراک</td><td>{PERIODS[p["product"]][0]}　·　{fa(p["days"])} روز</td></tr>
    <tr><td>شروع دوره</td><td>{timestamp("starts")}</td></tr>
    <tr><td>پایان دوره</td><td>{timestamp("ends")}</td></tr></table>
    <h3>مبلغ پرداختی　{money(p["amount"])} تومان</h3>
    <footer>زمان‌ها به وقت تهران هستند. این رسید فاکتور رسمی مالیاتی نیست.</footer></html>"""
    return bytes(HTML(string=html, base_url=Path(__file__).parent / "static").write_pdf())


def register_routes(app: FastAPI, portal: Portal) -> None:
    @app.get("/api/session")
    def session(req: Request) -> Document:
        profile = None
        if req.cookies.get(portal.cookie):
            try:
                profile = dict(portal.member(req))
            except Problem as exc:
                if exc.code != 401:
                    raise
        now = store.now()
        if profile:
            profile["expired"] = profile["until_at"] <= now.isoformat()
        return {
            "mode": "business",
            "account": profile,
            "plans": plans(portal),
            "sectors": SECTORS,
            "trial": TRIAL,
            "clock": now.isoformat(),
            "gateway": "test" if portal.sandbox else ("zarinpal" if portal.merchant else "off"),
        }

    @app.get("/api/billing")
    def history(req: Request) -> list[Document]:
        user = portal.member(req, owner=True)
        with transaction(portal.db) as db:
            return [
                public(p)
                for p in db.execute(
                    "SELECT * FROM payments WHERE shop=? ORDER BY created DESC,rowid DESC",
                    (user["shop"],),
                )
            ]

    @app.post("/api/billing")
    def create(body: Purchase, req: Request) -> Document:
        user = portal.member(req, owner=True)
        portal.limit(req, "billing", 30)
        return checkout(portal, user["shop"], body)

    @app.post("/api/billing/{idx}/verify")
    def verify(idx: str, req: Request) -> Document:
        user = portal.member(req, owner=True)
        portal.limit(req, "verify", 45)
        with transaction(portal.db) as db:
            p = find(db, idx, user["shop"])
        return verify_payment(portal, p)

    @app.get("/api/billing/{idx}/pdf")
    def download(idx: str, req: Request) -> Response:
        user = portal.member(req, owner=True)
        with transaction(portal.db) as db:
            p = find(db, idx, user["shop"])
        return Response(
            receipt(p),
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="Veyra-{idx[:12]}.pdf"'},
        )

    if portal.sandbox:

        @app.post("/api/billing/{idx}/simulate/{outcome}")
        def simulate(
            idx: str, outcome: Literal["paid", "cancelled", "failed"], req: Request
        ) -> Document:
            user = portal.member(req, owner=True)
            with transaction(portal.db, True) as db:
                p = find(db, idx, user["shop"])
                if p["gateway"] != "test":
                    raise Problem("پرداخت واقعی است.", 403)
                if p["state"] != "pending":
                    return public(p)
                if outcome != "paid":
                    db.execute("UPDATE payments SET state=? WHERE id=?", (outcome, idx))
                    return public(find(db, idx))
            return grant(portal, idx, "TEST-" + idx[:12].upper())

    if portal.merchant:

        @app.get("/pay/return/{idx}")
        def callback(
            idx: str, req: Request, Authority: str = "", Status: str = ""
        ) -> RedirectResponse:
            portal.limit(req, "callback", 90)
            with transaction(portal.db) as db:
                p = find(db, idx)
                if not Authority or p["authority"] != Authority:
                    raise Problem("شناسهٔ پرداخت تطبیق ندارد.", 400)
            if Status == "OK" and p["state"] != "paid":
                try:
                    verify_payment(portal, p)
                except Problem:
                    # Do not destroy a pending authority on timeout. Owner may retry.
                    pass
            elif Status == "NOK":
                with transaction(portal.db, True) as db:
                    db.execute(
                        "UPDATE payments SET state='cancelled' WHERE id=? AND state='pending'",
                        (idx,),
                    )
            return RedirectResponse("/#billing/" + p["id"], 303)
