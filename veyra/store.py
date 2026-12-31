import json
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4
from zoneinfo import ZoneInfo

from . import demo
from .models import Buyer, Item, Part, Request, Seller

TEHRAN = ZoneInfo("Asia/Tehran")
SCHEMA = """
CREATE TABLE IF NOT EXISTS instance (id INTEGER PRIMARY KEY CHECK(id=1), identifier TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shop (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT, sample INTEGER);
CREATE TABLE IF NOT EXISTS parts (sku TEXT PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS buyers (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS quotes (
 id INTEGER PRIMARY KEY, buyer INTEGER NOT NULL REFERENCES buyers(id),
 key TEXT UNIQUE NOT NULL, payload TEXT NOT NULL, snapshot TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('open','sold','void')),
 due TEXT NOT NULL, sold_at TEXT
);
CREATE INDEX IF NOT EXISTS history ON quotes(buyer,status,sold_at);
"""
Document = dict[str, Any]


class Problem(Exception):
    def __init__(self, message: str, code: int = 409):
        self.message = message
        self.code = code


def now() -> datetime:
    return datetime.now(TEHRAN).replace(microsecond=0)


@contextmanager
def transaction(path: Path, write: bool = False) -> Iterator[sqlite3.Connection]:
    db = sqlite3.connect(path, timeout=8)
    db.row_factory = sqlite3.Row
    try:
        db.execute("PRAGMA foreign_keys=ON")
        with db:
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db
    finally:
        db.close()


def initialize(path: Path, sample: bool) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with transaction(path) as db:
        db.executescript(SCHEMA)
    with transaction(path, True) as db:
        db.execute("INSERT OR IGNORE INTO instance VALUES (1,?)", (str(uuid4()),))
        if db.execute("SELECT id FROM shop").fetchone():
            return
        seller = demo.SELLER if sample else Seller(name="فروشگاه من")
        db.execute("INSERT INTO shop VALUES(1,?,?)", (seller.model_dump_json(), int(sample)))
        if sample:
            for b in demo.BUYERS:
                add_buyer(db, b)
            for p in demo.PARTS:
                save_part(db, p)
            for age, buyer, skus, sold in [
                (12, 1, ["TB-TU5", "OF-TU5-01"], True),
                (5, 1, ["OF-TU5-01", "SP-7955"], True),
                (1, 2, ["BP-405", "BD-405"], False),
            ]:
                moment = now() - timedelta(days=age)
                req = Request(
                    key=uuid4(),
                    buyer_id=buyer,
                    discount=get_buyer(db, buyer).discount,
                    items=[
                        Item(sku=s, price=part(db, s).price, qty=2, version=part(db, s).version)
                        for s in skus
                    ],
                )
                q = create_quote(db, req, moment)
                if sold:
                    change(db, q["id"], "sold", moment)


def seller(db: sqlite3.Connection) -> Seller:
    return Seller.model_validate_json(db.execute("SELECT body FROM shop").fetchone()[0])


def add_buyer(db: sqlite3.Connection, b: Buyer) -> int:
    idx = db.execute("INSERT INTO buyers(body) VALUES(?)", (b.model_dump_json(),)).lastrowid
    if idx is None:
        raise Problem("ثبت مشتری انجام نشد.")
    return idx


def get_buyer(db: sqlite3.Connection, idx: int) -> Buyer:
    row = db.execute("SELECT body FROM buyers WHERE id=?", (idx,)).fetchone()
    if not row:
        raise Problem("مشتری پیدا نشد.", 404)
    return Buyer.model_validate_json(row[0])


def part(db: sqlite3.Connection, sku: str) -> Part:
    row = db.execute("SELECT body FROM parts WHERE sku=?", (sku,)).fetchone()
    if not row:
        raise Problem("کالا در انبار پیدا نشد.", 404)
    return Part.model_validate_json(row[0])


def save_part(db: sqlite3.Connection, p: Part) -> None:
    found = db.execute("SELECT body FROM parts WHERE sku=?", (p.sku,)).fetchone()
    prior = Part.model_validate_json(found[0]) if found else None
    if p.version != (prior.version if prior else 0):
        raise Problem("کد تکراری است یا مشخصات کالا تغییر کرده. انبار را به‌روز کنید.")
    updated = p.model_copy(update={"version": p.version + 1})
    db.execute(
        "INSERT INTO parts VALUES (?,?) ON CONFLICT(sku) DO UPDATE SET body=excluded.body",
        (p.sku, updated.model_dump_json()),
    )


def catalog(db: sqlite3.Connection) -> list[Part]:
    return [
        Part.model_validate_json(r[0]) for r in db.execute("SELECT body FROM parts ORDER BY rowid")
    ]


def unpack(row: sqlite3.Row) -> Document:
    return {
        **json.loads(row["snapshot"]),
        "id": row["id"],
        "status": row["status"],
        "due": row["due"],
        "sold_at": row["sold_at"],
    }


def document(db: sqlite3.Connection, idx: int) -> Document:
    row = db.execute("SELECT * FROM quotes WHERE id=?", (idx,)).fetchone()
    if not row:
        raise Problem("این پیش‌فاکتور پیدا نشد.", 404)
    return unpack(row)


def previous(db: sqlite3.Connection, idx: int) -> list[str]:
    get_buyer(db, idx)
    row = db.execute(
        "SELECT * FROM quotes WHERE buyer=? AND status='sold' ORDER BY sold_at DESC,id DESC LIMIT 1",
        (idx,),
    ).fetchone()
    return [item["sku"] for item in unpack(row)["lines"]] if row else []


def create_quote(db: sqlite3.Connection, req: Request, moment: datetime) -> Document:
    existing = db.execute("SELECT * FROM quotes WHERE key=?", (str(req.key),)).fetchone()
    if existing:
        if existing["payload"] != req.model_dump_json():
            raise Problem("درخواست تکراری با اطلاعات متفاوت.")
        return unpack(existing)
    buyer = get_buyer(db, req.buyer_id)
    if req.discount != buyer.discount:
        raise Problem("تخفیف مشتری تغییر کرده است.")
    lines = []
    subtotal = 0
    for item in req.items:
        p = part(db, item.sku)
        if p.price != item.price or item.version != p.version:
            raise Problem(f"قیمت یا موجودی {p.name} تغییر کرده. فهرست را تازه کنید.")
        if p.stock < item.qty:
            raise Problem(f"موجودی {p.name} کافی نیست.")
        subtotal += p.price * item.qty
        lines.append({**p.model_dump(exclude={"aliases", "stock", "version"}), "qty": item.qty})
    discount = subtotal * buyer.discount // 100
    snapshot = {
        "seller": seller(db).model_dump(),
        "buyer": buyer.model_dump(),
        "buyer_id": req.buyer_id,
        "created": moment.isoformat(),
        "expires": (moment + timedelta(hours=48)).isoformat(),
        "lines": lines,
        "subtotal": subtotal,
        "discount": discount,
        "total": subtotal - discount,
    }
    due = (moment.date() + timedelta(days=1)).isoformat()
    result = db.execute(
        "INSERT INTO quotes (buyer,key,payload,snapshot,status,due) VALUES(?,?,?,?,'open',?)",
        (
            req.buyer_id,
            str(req.key),
            req.model_dump_json(),
            json.dumps(snapshot, ensure_ascii=False),
            due,
        ),
    )
    if result.lastrowid is None:
        raise Problem("ثبت انجام نشد.")
    return document(db, result.lastrowid)


def change(db: sqlite3.Connection, idx: int, status: str, moment: datetime) -> Document:
    q = document(db, idx)
    if q["status"] == status:
        return q
    if q["status"] != "open":
        raise Problem("این پیش‌فاکتور قبلاً بسته شده.")
    if status == "sold":
        if moment >= datetime.fromisoformat(q["expires"]):
            raise Problem("اعتبار قیمت تمام شده. پیش‌فاکتور تازه بسازید.")
        for item in q["lines"]:
            p = part(db, item["sku"])
            if any(
                getattr(p, k) != item.get(k)
                for k in ("name", "price", "unit", "brand", "option1", "option2")
            ):
                raise Problem(f"اطلاعات {p.name} تغییر کرده. پیش‌فاکتور تازه بسازید.")
            if p.stock < item["qty"]:
                raise Problem(f"موجودی {p.name} کافی نیست.")
            save_part(db, p.model_copy(update={"stock": p.stock - item["qty"]}))
    db.execute(
        "UPDATE quotes SET status=?,sold_at=? WHERE id=?",
        (status, moment.isoformat() if status == "sold" else None, idx),
    )
    return document(db, idx)


def workspace(db: sqlite3.Connection) -> Document:
    demo_mode = bool(db.execute("SELECT sample FROM shop").fetchone()[0])
    return {
        "seller": seller(db),
        "sample": demo_mode,
        "database": db.execute("SELECT identifier FROM instance").fetchone()[0],
        "example": demo.TEXT if demo_mode else "",
        "buyers": [
            {"id": r[0], **json.loads(r[1]), "discount": Buyer.model_validate_json(r[1]).discount}
            for r in db.execute("SELECT id,body FROM buyers")
        ],
        "parts": catalog(db),
        "today": now().date().isoformat(),
        "docs": [unpack(row) for row in db.execute("SELECT * FROM quotes ORDER BY id DESC")],
    }
