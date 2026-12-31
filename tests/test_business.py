"""Account, isolation, billing and offline merchant-contract tests."""

import io
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

from veyra import billing, store
from veyra.accounts import Portal
from veyra.api import create_app
from veyra.store import Document, Problem

HEAD = {"X-Veyra": "desk"}
ORIGIN = "https://merchant.example"
AUTHORITY = "A" + "0" * 35
CREDS = {"username": "baran", "password": "testing-only-shop"}
SHOP = {**CREDS, "name": "پوشاک باران", "sector": "fashion"}
PART = {
    "name": "کتانی",
    "sku": "K-42",
    "option1": "سفید",
    "option2": "۴۲",
    "unit": "جفت",
    "price": 12000,
    "stock": 9,
    "brand": "آفتاب",
}


def client(p: Portal) -> TestClient:
    return TestClient(
        create_app(p.root / "unused", portal=p),
        base_url=p.origin or "http://testserver",
        headers=HEAD,
    )


def signup(c: TestClient) -> str:
    r = c.post("/api/auth/register", json=SHOP)
    assert r.status_code == 200, r.text
    return str(r.json()["recovery"])


def session(c: TestClient) -> Document:
    return dict(c.get("/api/session").json()["account"])


def order(plan: str = "month", amount: int = 490000) -> Document:
    return {"product": plan, "expected": amount, "key": str(uuid4())}


@pytest.fixture
def sandbox(tmp_path: Path) -> Portal:
    return Portal(tmp_path, sandbox=True)


@pytest.fixture
def owner(sandbox: Portal) -> Iterator[TestClient]:
    with client(sandbox) as c:
        signup(c)
        yield c


def test_store_isolation(owner: TestClient, sandbox: Portal) -> None:
    assert owner.post("/api/parts", json=PART).status_code == 200
    assert owner.post("/api/buyers", json={"name": "مشتری اول"}).status_code == 200
    b = owner.post("/api/billing", json=order()).json()
    with client(sandbox) as c:
        assert c.get("/api/workspace").status_code == 401
        assert c.post("/api/auth/register", json={**SHOP, "username": "other"}).status_code == 200
        assert c.get("/api/workspace").json()["parts"] == []
        assert c.get("/api/workspace").json()["buyers"] == []
        assert c.get("/api/quotes/1/pdf").status_code == 404
        assert c.get("/api/billing").json() == []
        assert c.post("/api/billing/" + b["id"] + "/simulate/paid", json={}).status_code == 404
        assert c.get("/api/billing/" + b["id"] + "/pdf").status_code == 404
        assert (
            c.post(
                "/api/parts",
                json=PART,
                headers={"X-Veyra-Context": session(owner)["shop"] + "/baran"},
            ).status_code
            == 401
        )
        assert session(owner)["shop"] != session(c)["shop"]


def test_variants(owner: TestClient) -> None:
    for item in (PART, {**PART, "option2": "۴۱", "sku": "K-41"}):
        assert owner.post("/api/parts", json=item).status_code == 200
    owner.post("/api/buyers", json={"name": "خریدار"})
    r = owner.post(
        "/api/match", json={"buyer_id": 1, "text": "۳ جفت کتانی سفید ۴۲، یک جفت کتانی"}
    ).json()
    assert [i["sku"] for i in r] == ["K-42", None]
    assert r[0]["qty"] == 3
    assert set(r[1]["options"]) == {"K-41", "K-42"}
    q = owner.post(
        "/api/quotes",
        json={
            "key": str(uuid4()),
            "buyer_id": 1,
            "items": [{"sku": "K-42", "price": 12000, "version": 1, "qty": 3}],
            "discount": 0,
        },
    ).json()
    assert q["lines"][0]["option2"] == "۴۲"
    assert (
        owner.post("/api/parts", json={**PART, "option1": "قرمز", "version": 1}).status_code == 200
    )
    assert owner.post("/api/quotes/1/sold", json={}).status_code == 409


def test_team_roles_and_revocation(owner: TestClient, sandbox: Portal) -> None:
    code = owner.post("/api/account/invite/create", json={}).json()["code"]
    with client(sandbox) as staff:
        join = {**CREDS, "username": "staff", "code": code}
        assert staff.post("/api/auth/join", json=join).status_code == 200
        assert (
            staff.post("/api/auth/join", json={**join, "username": "staffsecond"}).status_code
            == 422
        )
        assert staff.get("/api/billing").status_code == 403
        assert staff.post("/api/billing", json=order()).status_code == 403
        assert staff.post("/api/parts", json=PART).status_code == 403
        assert staff.post("/api/seller", json={"name": "تغییر"}).status_code == 403
        assert staff.post("/api/buyers", json={"name": "فروش"}).status_code == 200
        assert owner.get("/api/workspace").json()["buyers"][0]["name"] == "فروش"
        assert owner.post("/api/account/team/baran/disable", json={}).status_code == 404
        assert owner.post("/api/account/team/staff/disable", json={}).status_code == 200
        assert staff.get("/api/workspace").status_code == 401
        assert staff.post("/api/auth/login", json={**CREDS, "username": "staff"}).status_code == 401
        assert owner.post("/api/account/team/staff/enable", json={}).status_code == 200
        assert staff.get("/api/workspace").status_code == 401


def test_recovery_revokes_other_sessions(sandbox: Portal) -> None:
    with client(sandbox) as a, client(sandbox) as b:
        secret = signup(a)
        assert b.post("/api/auth/login", json=CREDS).status_code == 200
        new = {**CREDS, "password": "new-passphrase", "code": secret}
        assert a.post("/api/auth/recover", json=new).status_code == 200
        assert a.post("/api/auth/recover", json=new).status_code == 403
        assert b.get("/api/workspace").status_code == 401
        assert b.post("/api/auth/login", json=CREDS).status_code == 401
        assert (
            a.post(
                "/api/account/password",
                json={"current": "new-passphrase", "new": "last-passphrase"},
            ).status_code
            == 200
        )
        assert a.post("/api/auth/logout", json={}).status_code == 200
        assert a.get("/api/workspace").status_code == 401


def test_duplicate_registration_and_invalid_input(owner: TestClient) -> None:
    assert owner.post("/api/auth/register", json={**SHOP, "username": "BARAN"}).status_code == 409
    assert (
        owner.post(
            "/api/auth/register", json={**SHOP, "username": "other", "sector": "unknown"}
        ).status_code
        == 422
    )
    assert owner.post("/api/auth/register", json={**SHOP, "password": "short"}).status_code == 422


def test_ratelimit(sandbox: Portal) -> None:
    with client(sandbox) as c:
        for i in range(13):
            r = c.post("/api/auth/register", json={**SHOP, "sector": "invalid"})
            assert r.status_code == (429 if i == 12 else 422)


@pytest.mark.parametrize("outcome", ["failed", "cancelled"])
def test_failed_attempt_does_not_activate(owner: TestClient, outcome: str) -> None:
    trial = session(owner)["until_at"]
    idx = owner.post("/api/billing", json=order()).json()["id"]
    url = f"/api/billing/{idx}"
    assert owner.post(url + "/simulate/" + outcome, json={}).json()["state"] == outcome
    assert owner.post(url + "/simulate/paid", json={}).json()["state"] == outcome
    assert owner.get(url + "/pdf").status_code == 409
    assert session(owner)["until_at"] == trial


def test_renewal_atomic_and_idempotent(owner: TestClient) -> None:
    original = datetime.fromisoformat(session(owner)["until_at"])
    purchase = order()
    pending = owner.post("/api/billing", json=purchase).json()
    assert owner.post("/api/billing", json=order()).json() == pending
    idx = pending["id"]
    with ThreadPoolExecutor(max_workers=2) as pool:
        a, b = pool.map(
            lambda _: owner.post("/api/billing/" + idx + "/simulate/paid", json={}).json(), range(2)
        )
    assert a == b
    assert owner.post("/api/billing", json=purchase).json() == a
    assert datetime.fromisoformat(a["starts"]) == original
    receipt = owner.get(f"/api/billing/{idx}/pdf")
    assert receipt.content.startswith(b"%PDF-")
    assert len(PdfReader(io.BytesIO(receipt.content)).pages) == 1
    second = owner.post("/api/billing", json=order("year", 4490000)).json()
    owner.post("/api/billing/" + second["id"] + "/simulate/paid", json={})
    assert datetime.fromisoformat(session(owner)["until_at"]) == original + timedelta(days=395)


def test_price_from_server(owner: TestClient) -> None:
    assert owner.post("/api/billing", json=order(amount=1)).status_code == 409
    assert owner.post("/api/billing", json={**order(), "days": 9000}).status_code == 422
    assert owner.post("/api/billing", json=order("century")).status_code == 422
    assert not owner.get("/api/billing").json()


def test_expired_shop_is_readable(owner: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    now = store.now() + timedelta(days=20)
    monkeypatch.setattr(store, "now", lambda: now)
    assert session(owner)["expired"]
    assert owner.post("/api/parts", json=PART).status_code == 402
    assert owner.get("/api/workspace").status_code == 200
    idx = owner.post("/api/billing", json=order()).json()["id"]
    result = owner.post("/api/billing/" + idx + "/simulate/paid", json={}).json()
    assert datetime.fromisoformat(result["starts"]) == now
    assert owner.post("/api/parts", json=PART).status_code == 200


def test_production_no_merchant(tmp_path: Path) -> None:
    with client(Portal(tmp_path)) as c:
        signup(c)
        assert c.post("/api/billing", json=order()).status_code == 503
        assert c.post("/api/billing/x/simulate/paid", json={}).status_code == 404
    with pytest.raises(ValueError):
        Portal(tmp_path, origin=ORIGIN, sandbox=True)
    with pytest.raises(ValueError):
        Portal(tmp_path, merchant=str(uuid4()))
    with pytest.raises(ValueError):
        Portal(tmp_path, origin="http://example.test")


def test_gateway_protocol_and_retry(tmp_path: Path) -> None:
    portal = Portal(tmp_path, origin=ORIGIN, merchant=str(uuid4()))
    with client(portal) as c, patch("veyra.billing.httpx.post") as post:
        signup(c)
        assert (
            c.post(
                "/api/billing", json=order(), headers={"origin": "https://other.invalid"}
            ).status_code
            == 403
        )

        def partner(data: Document) -> httpx.Response:
            return httpx.Response(200, request=httpx.Request("POST", ORIGIN), json={"data": data})

        post.return_value = partner({"code": 100, "authority": AUTHORITY})
        p = c.post("/api/billing", json=order()).json()
        assert p["url"] == billing.START + AUTHORITY
        request = post.call_args.kwargs["json"]
        assert request["amount"] == 4_900_000 and request["currency"] == "IRR"
        assert request["callback_url"] == ORIGIN + "/pay/return/" + p["id"]
        url = request["callback_url"]
        assert c.get(url + "?Status=OK&Authority=BAD").status_code == 400
        assert post.call_count == 1
        post.side_effect = httpx.TimeoutException("timeout")
        assert (
            c.get(url + "?Status=OK&Authority=" + AUTHORITY, follow_redirects=False).status_code
            == 303
        )
        assert not session(c)["paid"]
        post.side_effect = None
        verify = f"/api/billing/{p['id']}/verify"
        for invalid in [{"code": -51}, {"code": 101}, {"code": 100, "ref_id": 5, "amount": 1}]:
            post.return_value = partner(invalid)
            assert c.post(verify, json={}).status_code == 409
            assert not session(c)["paid"]
        post.return_value = partner({"code": 101, "ref_id": 123456})
        paid = c.post(verify, json={}).json()
        assert paid["reference"] == "123456"
        assert post.call_args.kwargs["json"]["amount"] == 4_900_000
        calls = post.call_count
        c.get(url + "?Status=OK&Authority=" + AUTHORITY, follow_redirects=False)
        assert post.call_count == calls
        assert session(c)["until_at"] == paid["ends"]
        assert c.post(f"/api/billing/{p['id']}/simulate/paid", json={}).status_code == 404


def test_distinct_portals(tmp_path: Path) -> None:
    with client(Portal(tmp_path, sandbox=True)) as a, client(Portal(tmp_path)) as b:
        signup(a)
        assert b.post("/api/auth/login", json=CREDS).status_code == 401
        signup(b)
        assert session(a)["shop"] != session(b)["shop"]


def test_invalid_gateway_address_and_ref_reuse(tmp_path: Path) -> None:
    p = Portal(tmp_path, origin=ORIGIN, merchant=str(uuid4()))
    with client(p) as c, patch("veyra.billing.gateway") as remote:
        signup(c)
        remote.return_value = {"code": 100, "authority": "not a valid key"}
        assert c.post("/api/billing", json=order()).status_code == 502
        remote.return_value = {"code": 100, "authority": AUTHORITY}
        first = c.post("/api/billing", json=order()).json()
        remote.return_value = {"code": 100, "authority": AUTHORITY + "b"}
        second = c.post("/api/billing", json=order("year", 4490000)).json()
        remote.return_value = {"code": 100, "ref_id": 991}
        result = c.get(
            "/pay/return/" + first["id"] + "?Status=OK&Authority=" + AUTHORITY,
            follow_redirects=False,
        )
        assert result.status_code == 303
        assert session(c)["paid"] == 1
        before = session(c)["until_at"]
        with pytest.raises(Problem):
            billing.grant(p, second["id"], "991")
        assert session(c)["until_at"] == before


def test_operator_totals_and_restorable_snapshot(
    owner: TestClient, sandbox: Portal, tmp_path: Path
) -> None:
    from veyra.manage import backup, summary

    idx = owner.post("/api/billing", json=order()).json()["id"]
    assert summary(sandbox)["pending"][0]["id"] == idx
    owner.post(f"/api/billing/{idx}/simulate/paid", json={})
    assert owner.post("/api/parts", json=PART).status_code == 200
    totals = summary(sandbox)
    assert totals["gross_toman"] == 490000 and totals["paying"] == 1 and totals["pending"] == []
    destination = tmp_path / "restored" / "simulation"
    assert backup(sandbox, destination) == 1
    assert (destination / "manifest.json").is_file()
    with pytest.raises(FileExistsError):
        backup(sandbox, destination)
    with client(Portal(destination.parent, sandbox=True)) as copy:
        assert copy.post("/api/auth/login", json=CREDS).status_code == 200
        assert session(copy)["paid"] == 1
        assert copy.get("/api/workspace").json()["parts"][0]["sku"] == "K-42"
