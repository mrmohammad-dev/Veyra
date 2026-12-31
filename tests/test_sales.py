import io
import shutil
import threading
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

from veyra import store
from veyra.api import create_app

HEADERS = {"X-Veyra": "desk"}


@pytest.fixture
def client(tmp_path: Path) -> Iterator[TestClient]:
    with TestClient(create_app(tmp_path / "test.sqlite", True), headers=HEADERS) as c:
        yield c


def workspace(c: TestClient) -> dict[str, Any]:
    return dict(c.get("/api/workspace").json())


def payload(c: TestClient, qty: int = 1, count: int = 1) -> dict[str, Any]:
    data = workspace(c)
    return {
        "buyer_id": 1,
        "key": str(uuid4()),
        "discount": 5,
        "items": [
            {"sku": p["sku"], "price": p["price"], "version": p["version"], "qty": qty}
            for p in data["parts"][:count]
        ],
    }


def issue(c: TestClient, qty: int = 1, count: int = 1) -> int:
    q = c.post("/api/quotes", json=payload(c, qty, count))
    assert q.status_code == 200
    return int(q.json()["id"])


def test_manual_start_and_persistence(tmp_path: Path) -> None:
    path = tmp_path / "local.sqlite"
    with TestClient(create_app(path), headers=HEADERS) as c:
        assert workspace(c)["docs"] == [] and not workspace(c)["sample"]
        assert c.post("/api/buyers", json={"name": "خریدار", "tier": "bulk"}).status_code == 200
        item = {"name": "لامپ", "brand": "برند", "sku": "L-1", "price": 151, "stock": 3}
        assert c.post("/api/parts", json=item).status_code == 200
        assert c.post("/api/parts", json=item).status_code == 409
        body = {**payload(c), "discount": 10}
        q = c.post("/api/quotes", json=body).json()
        assert q["total"] == 136
    with TestClient(create_app(path, True), headers=HEADERS) as second:
        assert workspace(second)["docs"] == [q]
        assert not workspace(second)["sample"]


def test_issue_idempotent_discount_and_snapshot(client: TestClient) -> None:
    req = payload(client, 2)
    result = client.post("/api/quotes", json=req).json()
    assert client.post("/api/quotes", json=req).json() == result
    assert (result["subtotal"], result["discount"], result["total"]) == (2500000, 125000, 2375000)
    assert workspace(client)["parts"][0]["stock"] == 18
    req["items"][0]["qty"] = 3
    assert client.post("/api/quotes", json=req).status_code == 409
    client.post("/api/seller", json={"name": "فروشگاه دیگر"})
    assert workspace(client)["docs"][0] == result


def test_double_click_never_charges_twice(client: TestClient) -> None:
    idx = issue(client, 2)
    url = f"/api/quotes/{idx}/sold"
    first = client.post(url)
    assert first.json()["status"] == "sold"
    assert client.post(url).json() == first.json()
    assert workspace(client)["parts"][0]["stock"] == 16
    assert client.post(f"/api/quotes/{idx}/void").status_code == 409


def test_last_units_cannot_be_oversold(client: TestClient) -> None:
    ids = [issue(client, 18), issue(client, 18)]
    barrier = threading.Barrier(2)

    def confirm(i: int) -> int:
        barrier.wait(timeout=5)
        return client.post(f"/api/quotes/{i}/sold").status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(confirm, ids)) == [200, 409]
    assert workspace(client)["parts"][0]["stock"] == 0


@pytest.mark.parametrize(
    "changes", [{"stock": 0}, {"price": 100}, {"brand": "دیگر"}, {"unit": "جفت"}]
)
def test_failure_rolls_back_earlier_lines(client: TestClient, changes: dict[str, Any]) -> None:
    idx = issue(client, 2, 2)
    second = workspace(client)["parts"][1]
    assert client.post("/api/parts", json={**second, **changes}).status_code == 200
    assert client.post("/api/parts", json=second).status_code == 409
    assert client.post(f"/api/quotes/{idx}/sold").status_code == 409
    data = workspace(client)
    assert data["parts"][0]["stock"] == 18
    assert data["docs"][0]["status"] == "open"


def test_void_and_expiry(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    idx = issue(client)
    later = store.now() + timedelta(days=2)
    monkeypatch.setattr(store, "now", lambda: later)
    assert client.post(f"/api/quotes/{idx}/sold").status_code == 409
    assert client.post(f"/api/quotes/{idx}/void").status_code == 200
    assert client.post(f"/api/quotes/{idx}/sold").status_code == 409
    assert workspace(client)["parts"][0]["stock"] == 18


@pytest.mark.parametrize("qty", [0, -1, 1.3, True, "2", 10000])
def test_quantity_validation(client: TestClient, qty: Any) -> None:
    assert client.post("/api/quotes", json=payload(client, qty)).status_code == 422


def test_rejects_price_injection_and_duplicates(client: TestClient) -> None:
    req = payload(client)
    assert client.post("/api/quotes", json={**req, "discount": 10}).status_code == 409
    assert client.post("/api/quotes", json=payload(client, 19)).status_code == 409
    assert client.post("/api/quotes", json={**req, "items": req["items"] * 2}).status_code == 422
    req["items"][0]["price"] = 1
    assert client.post("/api/quotes", json=req).status_code == 409


def test_pdf_and_voided_status(client: TestClient) -> None:
    idx = issue(client)
    url = f"/api/quotes/{idx}/pdf"
    result = client.get(url)
    assert result.content.startswith(b"%PDF-")
    doc = PdfReader(io.BytesIO(result.content))
    assert len(doc.pages) == 1 and "BP-206-05" in doc.pages[0].extract_text()
    client.post(f"/api/quotes/{idx}/void")
    assert client.get(url).content != result.content
    assert client.get("/api/quotes/900/pdf").status_code == 404


def test_local_request_boundary(client: TestClient) -> None:
    assert client.get("/api/workspace", headers={"X-Veyra": ""}).status_code == 403
    assert client.get("/", headers={"host": "untrusted.local"}).status_code == 400
    assert client.post("/api/parts", content=b"x" * 65537).status_code == 413
    assert client.post("/api/voice", content=b"audio").status_code == 503
    assert (
        client.post(
            "/api/parts", json={"name": "<b>", "brand": "a", "sku": "A", "stock": 1, "price": 4}
        ).status_code
        == 422
    )
    assert "frame-ancestors 'none'" in client.get("/").headers["content-security-policy"]


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="needs FFmpeg")
def test_invalid_audio(tmp_path: Path) -> None:
    with TestClient(create_app(tmp_path / "voice.db", voice_model=tmp_path), headers=HEADERS) as c:
        assert c.post("/api/voice", content=b"broken").status_code == 422


def test_history_is_customer_scoped(client: TestClient) -> None:
    def options(buyer: int) -> list[str]:
        rows = client.post(
            "/api/match", json={"text": "۲ تا از همون فیلتر قبلی", "buyer_id": buyer}
        ).json()
        assert rows[0]["sku"] is None
        return list(rows[0]["options"])

    assert options(1) == ["OF-TU5-01"]
    assert options(2) == []
    assert client.post("/api/match", json={"text": "لنت", "buyer_id": 500}).status_code == 404
