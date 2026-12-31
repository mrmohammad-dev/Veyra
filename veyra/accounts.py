"""Account and permission boundary. Sales data lives in a separate file per shop."""

import hashlib
import re
import secrets
import sqlite3
import time
from dataclasses import dataclass
from datetime import timedelta
from pathlib import Path
from threading import BoundedSemaphore
from typing import Annotated, Any
from urllib.parse import urlsplit
from uuid import UUID, uuid4

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import FastAPI, Request, Response
from pydantic import Field, StringConstraints, field_validator

from . import store
from .models import Label, Record, Seller
from .store import Document, Problem, transaction

# Values are public labels, prompt examples, units and two industry-specific attributes.
SECTORS = {
    "trade": ("پخش و بازرگانی", "۲ کارتن دستمال کاغذی", "کارتن", "مدل", "بسته‌بندی"),
    "fashion": ("پوشاک و کفش", "۳ جفت کتانی سفید ۴۲", "جفت", "رنگ", "سایز"),
    "mobile": ("موبایل و لوازم جانبی", "۲ عدد قاب A54 مشکی", "عدد", "مدل سازگار", "رنگ"),
    "tech": ("رایانه و شبکه", "۵ عدد حافظه DDR5 ۱۶ گیگ", "عدد", "مدل", "ظرفیت"),
    "grocery": ("مواد غذایی", "۴ بسته قهوه عربیکا", "بسته", "وزن بسته", "طعم یا نوع"),
    "beauty": ("آرایشی و بهداشتی", "۲ عدد کرم آبرسان", "عدد", "رنگ یا نوع", "حجم"),
    "tools": ("ابزار و یراق", "۲ عدد مته آهن ۸", "عدد", "نوع", "اندازه"),
    "building": ("ساختمان و مصالح", "۳ کیسه سیمان سفید", "کیسه", "جنس", "ابعاد یا وزن"),
    "auto": ("قطعات خودرو", "۳ دست لنت جلو ۲۰۶", "دست", "خودرو", "تیپ یا موتور"),
    "other": ("سایر فروشگاه‌ها", "۲ عدد کالای نمونه", "عدد", "مدل", "مشخصه"),
}
SCHEMA = """
CREATE TABLE IF NOT EXISTS businesses(
 id TEXT PRIMARY KEY, sector TEXT NOT NULL, created TEXT NOT NULL, until_at TEXT NOT NULL, paid INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS members(
 username TEXT PRIMARY KEY, shop TEXT NOT NULL REFERENCES businesses, role TEXT NOT NULL,
 password TEXT NOT NULL, recovery TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS member_shop ON members(shop);
CREATE TABLE IF NOT EXISTS sessions(
 token TEXT PRIMARY KEY, member TEXT NOT NULL REFERENCES members, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS session_member ON sessions(member);
CREATE TABLE IF NOT EXISTS invitations(
 code TEXT PRIMARY KEY, shop TEXT NOT NULL REFERENCES businesses, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS attempts(k TEXT PRIMARY KEY, since INTEGER, hits INTEGER);
CREATE TABLE IF NOT EXISTS payments(
 id TEXT PRIMARY KEY,shop TEXT NOT NULL REFERENCES businesses, client_key TEXT NOT NULL,
 product TEXT NOT NULL, days INTEGER NOT NULL, amount INTEGER NOT NULL, gateway TEXT NOT NULL,
 authority TEXT UNIQUE, state TEXT NOT NULL, created TEXT NOT NULL, paid_at TEXT,
 starts TEXT, ends TEXT, reference TEXT UNIQUE, UNIQUE(shop,client_key));
CREATE INDEX IF NOT EXISTS billing_shop ON payments(shop,created);
"""
AUTH = PasswordHasher()
SLOTS = BoundedSemaphore(3)
DUMMY = AUTH.hash(secrets.token_hex(18))
SESSION_TTL = 7 * 86400
TRIAL = 14
Username = Annotated[
    str,
    StringConstraints(
        to_lower=True, min_length=3, max_length=40, pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_.-]*$"
    ),
]
Password = Annotated[str, Field(min_length=10, max_length=128)]


class Credentials(Record):
    # Passwords are not trimmed. The identifier is deliberately case insensitive.
    model_config = {"extra": "forbid", "str_strip_whitespace": False}
    username: Username
    password: Password

    @field_validator("password")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if len(value.strip()) < 10:
            raise ValueError("short password")
        return value


class Signup(Credentials):
    name: Label
    sector: str = Field(max_length=24)


class Join(Credentials):
    code: str = Field(min_length=16, max_length=100)


class ChangePassword(Record):
    current: str = Field(max_length=128)
    new: Password
    model_config = {"extra": "forbid", "str_strip_whitespace": False}


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def verify(encoded: str, password: str) -> bool:
    try:
        with SLOTS:
            return AUTH.verify(encoded, password)
    except VerificationError:
        return False


def hash_password(password: str) -> str:
    with SLOTS:
        return AUTH.hash(password)


@dataclass(frozen=True)
class Portal:
    root: Path
    origin: str = ""
    merchant: str = ""
    sandbox: bool = False
    prices: tuple[int, int, int] = (490000, 1290000, 4490000)

    def __post_init__(self) -> None:
        if self.sandbox and (self.origin or self.merchant):
            raise ValueError("Simulation may only run on a separate local portal")
        if self.origin and not re.fullmatch(r"https://[a-zA-Z0-9.-]+(:[0-9]{1,5})?", self.origin):
            raise ValueError("Expected an HTTPS origin without path or trailing slash")
        if self.merchant and (not self.origin or str(UUID(self.merchant)) != self.merchant.lower()):
            raise ValueError("Set VEYRA_ORIGIN and a valid Zarinpal merchant UUID")
        if any(not 1000 <= p <= 1_000_000_000 for p in self.prices):
            raise ValueError("Invalid prices in toman")
        self.base.mkdir(mode=0o700, parents=True, exist_ok=True)
        with transaction(self.db) as db:
            db.executescript(SCHEMA)

    @property
    def base(self) -> Path:
        return self.root / ("simulation" if self.sandbox else "business")

    @property
    def db(self) -> Path:
        return self.base / "accounts.sqlite"

    @property
    def cookie(self) -> str:
        return ("__Host-" if self.origin else "") + ("veyra_try" if self.sandbox else "veyra_id")

    @property
    def host(self) -> str:
        return urlsplit(self.origin).hostname or "localhost"

    def path(self, shop: str) -> Path:
        return self.base / f"{UUID(shop)}.sqlite"

    def member(self, req: Request, owner: bool = False, write: bool = False) -> sqlite3.Row:
        token = req.cookies.get(self.cookie, "")
        with transaction(self.db) as db:
            row: sqlite3.Row | None = db.execute(
                """SELECT m.username,m.role,m.shop,b.sector,b.paid,b.until_at
                FROM sessions s JOIN members m ON m.username=s.member JOIN businesses b ON b.id=m.shop
                WHERE s.token=? AND s.expires>? AND m.enabled=1""",
                (digest(token), int(time.time())),
            ).fetchone()
        if not row:
            raise Problem("برای ادامه وارد حساب شوید.", 401)
        identity = row["shop"] + "/" + row["username"]
        if req.headers.get("x-veyra-context", identity) != identity:
            raise Problem("حساب فعال در زبانه دیگری تغییر کرده است.", 401)
        if owner and row["role"] != "owner":
            raise Problem("این بخش فقط برای مدیر فروشگاه است.", 403)
        if write and row["until_at"] <= store.now().isoformat():
            raise Problem("اعتبار فروشگاه تمام شده. برای ثبت تغییرات اشتراک را تمدید کنید.", 402)
        return row

    def limit(self, req: Request, section: str, limit: int) -> None:
        # Fixed window persisted between worker restarts. Never store raw addresses.
        now = int(time.time())
        key = digest(section + "/" + (req.client.host if req.client else "local"))
        with transaction(self.db, True) as db:
            db.execute("DELETE FROM attempts WHERE since<=?", (now - 600,))
            db.execute(
                "INSERT INTO attempts VALUES(?,?,1) ON CONFLICT(k) DO UPDATE SET hits=hits+1",
                (key, now),
            )
            hits = db.execute("SELECT hits FROM attempts WHERE k=?", (key,)).fetchone()[0]
        if hits > limit:
            raise Problem("درخواست‌های زیادی ثبت شده. ده دقیقه دیگر تلاش کنید.", 429)

    def issue(self, db: sqlite3.Connection, res: Response, user: str) -> None:
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        db.execute("DELETE FROM sessions WHERE expires<=?", (now,))
        db.execute("INSERT INTO sessions VALUES(?,?,?)", (digest(token), user, now + SESSION_TTL))
        res.set_cookie(
            self.cookie,
            token,
            max_age=SESSION_TTL,
            secure=bool(self.origin),
            httponly=True,
            samesite="lax",
            path="/",
        )


def register_routes(app: FastAPI, portal: Portal) -> None:
    def enroll(body: Signup | Join, req: Request, res: Response) -> Document:
        portal.limit(req, "signup", 12)
        encoded = hash_password(body.password)
        secret = secrets.token_urlsafe(24)
        with transaction(portal.db, True) as db:
            if db.execute("SELECT 1 FROM members WHERE username=?", (body.username,)).fetchone():
                raise Problem("این نام کاربری قبلاً استفاده شده است.")
            if isinstance(body, Signup):
                if body.sector not in SECTORS or not body.name.strip():
                    raise Problem("نام فروشگاه و صنف را بررسی کنید.", 422)
                shop = str(uuid4())
                role = "owner"
                moment = store.now()
                db.execute(
                    "INSERT INTO businesses(id,sector,created,until_at) VALUES(?,?,?,?)",
                    (
                        shop,
                        body.sector,
                        moment.isoformat(),
                        (moment + timedelta(days=TRIAL)).isoformat(),
                    ),
                )
                path = portal.path(shop)
                store.initialize(path, False)
                with transaction(path, True) as desk:
                    desk.execute(
                        "UPDATE shop SET body=?", (Seller(name=body.name).model_dump_json(),)
                    )
            else:
                code = digest(body.code.strip())
                invite = db.execute(
                    "SELECT shop FROM invitations WHERE code=? AND expires>?",
                    (code, int(time.time())),
                ).fetchone()
                if not invite:
                    raise Problem("کد دعوت معتبر نیست یا منقضی شده.", 422)
                shop = invite[0]
                if (
                    db.execute(
                        "SELECT count(*) FROM members WHERE shop=? AND enabled=1", (shop,)
                    ).fetchone()[0]
                    >= 6
                ):
                    raise Problem("ظرفیت فروشگاه تکمیل است.")
                role = "sales"
                db.execute("DELETE FROM invitations WHERE code=?", (code,))
            db.execute(
                "INSERT INTO members(username,shop,role,password,recovery) VALUES(?,?,?,?,?)",
                (body.username, shop, role, encoded, digest(secret)),
            )
            portal.issue(db, res, body.username)
        return {"recovery": secret}

    @app.post("/api/auth/register")
    def signup(body: Signup, req: Request, res: Response) -> Document:
        return enroll(body, req, res)

    @app.post("/api/auth/join")
    def join(body: Join, req: Request, res: Response) -> Document:
        return enroll(body, req, res)

    @app.post("/api/auth/login")
    def login(body: Credentials, req: Request, res: Response) -> Document:
        portal.limit(req, "login", 30)
        with transaction(portal.db) as db:
            user = db.execute(
                "SELECT password FROM members WHERE username=? AND enabled=1", (body.username,)
            ).fetchone()
        if not verify(user[0] if user else DUMMY, body.password) or not user:
            raise Problem("نام کاربری یا رمز عبور درست نیست.", 401)
        with transaction(portal.db, True) as db:
            if not db.execute(
                "SELECT 1 FROM members WHERE username=? AND enabled=1 AND password=?",
                (body.username, user[0]),
            ).fetchone():
                raise Problem("دوباره وارد شوید.", 401)
            portal.issue(db, res, body.username)
        return {"ok": True}

    @app.post("/api/auth/logout")
    def logout(req: Request, res: Response) -> Document:
        with transaction(portal.db, True) as db:
            db.execute(
                "DELETE FROM sessions WHERE token=?", (digest(req.cookies.get(portal.cookie, "")),)
            )
        res.delete_cookie(portal.cookie, secure=bool(portal.origin), httponly=True)
        return {"ok": True}

    def rotate(user: str, key: str, password: str, res: Response, using_code: bool) -> Document:
        token = secrets.token_urlsafe(24)
        encoded = hash_password(password)
        with transaction(portal.db, True) as db:
            query = "UPDATE members SET password=?, recovery=? WHERE username=? AND enabled=1 AND "
            query += "recovery=?" if using_code else "password=?"
            if db.execute(query, (encoded, digest(token), user, key)).rowcount != 1:
                raise Problem("کد یا مشخصات حساب معتبر نیست.", 403)
            db.execute("DELETE FROM sessions WHERE member=?", (user,))
            portal.issue(db, res, user)
        return {"recovery": token}

    @app.post("/api/auth/recover")
    def recover(body: Join, req: Request, res: Response) -> Document:
        portal.limit(req, "recovery", 10)
        return rotate(body.username, digest(body.code.strip()), body.password, res, True)

    @app.post("/api/account/password")
    def change(body: ChangePassword, req: Request, res: Response) -> Document:
        user = portal.member(req)["username"]
        portal.limit(req, "change", 12)
        with transaction(portal.db) as db:
            old = db.execute("SELECT password FROM members WHERE username=?", (user,)).fetchone()[0]
        if not verify(old, body.current) or len(body.new.strip()) < 10:
            raise Problem("رمز فعلی یا طول رمز جدید درست نیست.", 403)
        return rotate(user, old, body.new, res, False)

    @app.get("/api/account/team")
    def team(req: Request) -> Document:
        member = portal.member(req, owner=True)
        with transaction(portal.db) as db:
            people = db.execute(
                "SELECT username,role,enabled FROM members WHERE shop=? ORDER BY role,username",
                (member["shop"],),
            )
            pending = db.execute(
                "SELECT 1 FROM invitations WHERE shop=? AND expires>?",
                (member["shop"], int(time.time())),
            ).fetchone()
            return {"people": [dict(p) for p in people], "pending": bool(pending)}

    @app.post("/api/account/invite/{action}")
    def invitation(action: str, req: Request) -> Document:
        member = portal.member(req, owner=True, write=action != "revoke")
        code = secrets.token_urlsafe(18)
        with transaction(portal.db, True) as db:
            db.execute("DELETE FROM invitations WHERE shop=?", (member["shop"],))
            if action == "create":
                db.execute(
                    "INSERT INTO invitations VALUES(?,?,?)",
                    (digest(code), member["shop"], int(time.time()) + 86400),
                )
            elif action != "revoke":
                raise Problem("درخواست معتبر نیست.", 422)
        return {"code": code if action == "create" else ""}

    @app.post("/api/account/team/{username}/{action}")
    def access(username: str, action: str, req: Request) -> dict[str, Any]:
        member = portal.member(req, owner=True, write=action == "enable")
        if action not in ("enable", "disable"):
            raise Problem("درخواست معتبر نیست.", 422)
        with transaction(portal.db, True) as db:
            if (
                action == "enable"
                and db.execute(
                    "SELECT count(*) FROM members WHERE shop=? AND enabled=1", (member["shop"],)
                ).fetchone()[0]
                >= 6
            ):
                raise Problem("ظرفیت فروشگاه تکمیل است.")
            if (
                db.execute(
                    "UPDATE members SET enabled=? WHERE shop=? AND username=? AND role='sales'",
                    (int(action == "enable"), member["shop"], username),
                ).rowcount
                != 1
            ):
                raise Problem("عضو پیدا نشد.", 404)
            db.execute("DELETE FROM sessions WHERE member=?", (username,))
        return {"ok": True}
