"""Operator-only reporting, payment reconciliation and backups. No network listener."""

import argparse
import json
import os
import sqlite3
from pathlib import Path

from . import billing, store
from .accounts import Portal
from .store import Document, Problem, transaction


def summary(portal: Portal) -> Document:
    now = store.now().isoformat()
    with transaction(portal.db) as db:
        merchants = db.execute(
            """SELECT count(*) AS shops,
            count(*) filter(where paid=1 AND until_at>?) AS paying,
            count(*) filter(where paid=0 AND until_at>?) AS trial,
            count(*) filter(where until_at<=?) AS expired FROM businesses""",
            (now, now, now),
        ).fetchone()
        revenue = db.execute(
            """SELECT count(*) AS receipts,coalesce(sum(amount),0) AS gross_toman,
            coalesce(sum(amount) filter(where substr(paid_at,1,10)=?),0) AS today_toman
            FROM payments WHERE state='paid' """,
            (now[:10],),
        ).fetchone()
        pending = db.execute("""SELECT id,created,amount FROM payments WHERE state='pending'
            ORDER BY created DESC""")
        return {
            "simulation": portal.sandbox,
            **dict(merchants),
            **dict(revenue),
            "pending": [dict(p) for p in pending],
        }


def backup(portal: Portal, target: Path) -> int:
    """Copy a snapshot of every database. A complete copy has a final manifest."""
    target.mkdir(mode=0o700, parents=True, exist_ok=False)

    def copy(path: Path) -> None:
        if not path.is_file():
            raise Problem("پایگاه دادهٔ فروشگاه پیدا نشد.")
        src = sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)
        dst = sqlite3.connect(target / path.name)
        try:
            src.backup(dst)
            if dst.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise Problem("اعتبارسنجی پشتیبان ناموفق بود.")
        finally:
            dst.close()
            src.close()

    copy(portal.db.resolve())
    with transaction(target / portal.db.name) as db:
        paths = [portal.path(row[0]).resolve() for row in db.execute("SELECT id FROM businesses")]
    for path in paths:
        copy(path)
    (target / "manifest.json").write_text(
        json.dumps(
            {"created": store.now().isoformat(), "simulation": portal.sandbox, "shops": len(paths)}
        ),
        encoding="utf-8",
    )
    return len(paths)


def main() -> None:
    parser = argparse.ArgumentParser(description="Veyra server administration")
    parser.add_argument("--data", type=Path, default=Path.home() / ".veyra")
    parser.add_argument("--sandbox", action="store_true")
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("summary")
    sub.add_parser("backup").add_argument("target", type=Path)
    sub.add_parser("verify").add_argument("order")
    args = parser.parse_args()
    if os.name == "posix":
        os.umask(0o077)
    if not (
        args.data / ("simulation" if args.sandbox else "business") / "accounts.sqlite"
    ).is_file():
        parser.error("No existing portal in this data directory")
    try:
        p = Portal(
            args.data,
            sandbox=args.sandbox,
            origin="" if args.sandbox else os.getenv("VEYRA_ORIGIN", ""),
            merchant="" if args.sandbox else os.getenv("VEYRA_MERCHANT_ID", ""),
        )
        result: Document
        if args.action == "summary":
            result = summary(p)
        elif args.action == "backup":
            result = {"shops_copied": backup(p, args.target)}
        else:
            with transaction(p.db) as db:
                row = billing.find(db, args.order)
            result = billing.verify_payment(p, row)
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except Problem as exc:
        parser.error(exc.message)
    except (OSError, ValueError, sqlite3.Error) as exc:
        parser.error(f"Check configuration and target directory ({type(exc).__name__})")


if __name__ == "__main__":
    main()
