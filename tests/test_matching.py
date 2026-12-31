import pytest

from veyra import demo, matching


def test_full_message() -> None:
    rows = matching.match(demo.TEXT, demo.PARTS, [])
    assert [(r["sku"], r["qty"]) for r in rows] == [
        ("BP-206-05", 3),
        ("OF-TU5-01", 6),
        ("SP-7955", 8),
        ("BD-206-F", 2),
    ]


@pytest.mark.parametrize(
    "source,qty,sku",
    [
        ("٢ عدد فيلتر روغن TU5", 2, "OF-TU5-01"),
        ("لنت جلو ۲۰۶ تیپ ۵", None, "BP-206-05"),
        ("۲۰۶ تیپ ۵", None, None),
        ("3 تا BP-206-05", 3, "BP-206-05"),
        ("۲ دست شمع کوتاه", 2, None),
        ("۲ عدد فیلتر روغن TU3", 2, None),
        ("فیلتر روغن TU5 دو عدد", 2, "OF-TU5-01"),
        ("دو عدد فيلتر روغن تی یو پنج", 2, "OF-TU5-01"),
        ("۲.۵ عدد فیلتر روغن TU5", None, "OF-TU5-01"),
        ("۰ عدد شمع بوش", None, "SP-7955"),
        ("دو تا فیلطر روغن tu5", 2, None),
        ("بیست و دو عدد فیلتر روغن tu5", 22, "OF-TU5-01"),
    ],
)
def test_parsing(source: str, qty: int | None, sku: str | None) -> None:
    (row,) = matching.match(source, demo.PARTS, [])
    assert row["sku"] == sku and row["qty"] == qty


def test_ambiguous_request_and_unmatched_retained() -> None:
    rows = matching.match("دو دست لنت جلو ۲۰۶، چراغ سفینه، قیمت عمده حساب کن", demo.PARTS, [])
    assert len(rows) == 3 and all(not r["sku"] for r in rows)
    assert set(rows[0]["options"]) == {"BP-206-02", "BP-206-05"}


def test_voice_without_punctuation() -> None:
    rows = matching.match("سه دست لنت جلو تیپ پنج شش عدد فیلتر روغن تی یو پنج", demo.PARTS, [])
    assert [r["qty"] for r in rows] == [3, 6]
    assert [r["sku"] for r in rows] == ["BP-206-05", "OF-TU5-01"]


def test_max_lines() -> None:
    with pytest.raises(ValueError):
        matching.match("شمع\n" * 61, demo.PARTS, [])
