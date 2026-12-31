"""All sample names, prices, inventory and transactions are fictional."""

from .models import Buyer, Part, Seller

SELLER = Seller(name="یدک پارس", phone="021-00000000")
BUYERS = [
    Buyer(name="تعمیرگاه رادمان", phone="09120000000", tier="shop"),
    Buyer(name="پخش سپهر", phone="09130000000", tier="bulk"),
    Buyer(name="امیر نادری", phone="09140000000"),
]
TEXT = """۳ دست لنت جلو ۲۰۶ تیپ ۵
۶ عدد فیلتر روغن TU5
۸ عدد شمع پایه کوتاه
۲ عدد دیسک جلو ۲۰۶"""
PARTS = [
    Part(
        sku="BP-206-05",
        name="لنت ترمز جلو ۲۰۶ تیپ ۵",
        brand="تکستار",
        kind="pad",
        unit="دست",
        price=1250000,
        stock=18,
        aliases=[
            "لنت جلو ۲۰۶ تیپ ۵",
            "لنت جلو ۲۰۶",
            "لنت جلو ۲۰۶ تیپ پنج",
            "لنت ۲۰۶",
            "لنت جلو پژو ۲۰۶ تیپ ۵",
            "لنت جلو تیپ پنج",
        ],
    ),
    Part(
        sku="BP-206-02",
        name="لنت ترمز جلو ۲۰۶ تیپ ۲",
        brand="پارس",
        kind="pad",
        unit="دست",
        price=920000,
        stock=9,
        aliases=["لنت جلو ۲۰۶ تیپ ۲", "لنت جلو ۲۰۶", "لنت ۲۰۶", "لنت جلو تیپ دو"],
    ),
    Part(
        sku="OF-TU5-01",
        name="فیلتر روغن TU5",
        brand="سرکان",
        kind="filter",
        price=185000,
        stock=42,
        aliases=[
            "فیلتر روغن تی یو پنج",
            "فیلتر روغن تی یو ۵",
            "فیلتر روغن ۲۰۶",
            "فیلتر tu5",
            "فیلتر روغن",
        ],
    ),
    Part(
        sku="SP-7955",
        name="شمع موتور پایه کوتاه",
        brand="بوش",
        kind="plug",
        price=245000,
        stock=32,
        aliases=["شمع پایه کوتاه", "شمع بوش", "شمع کوتاه"],
    ),
    Part(
        sku="BD-206-F",
        name="دیسک ترمز جلو ۲۰۶",
        brand="برمبو",
        kind="disc",
        price=1480000,
        stock=6,
        aliases=["دیسک جلو ۲۰۶", "دیسک چرخ جلو ۲۰۶"],
    ),
    Part(
        sku="TB-TU5",
        name="تسمه تایم TU5",
        brand="دایکو",
        kind="belt",
        price=1380000,
        stock=12,
        aliases=["تسمه تایم ۲۰۶", "تسمه TU5"],
    ),
    Part(
        sku="OF-XU7",
        name="فیلتر روغن XU7",
        brand="بهران",
        kind="filter",
        price=153000,
        stock=0,
        aliases=["فیلتر روغن سمند", "فیلتر روغن"],
    ),
    Part(
        sku="SP-4411",
        name="شمع موتور پایه بلند",
        brand="ان‌جی‌کی",
        kind="plug",
        price=310000,
        stock=4,
        aliases=["شمع بلند", "شمع پایه بلند"],
    ),
    Part(
        sku="BP-405",
        name="لنت ترمز جلو ۴۰۵",
        brand="پارس",
        kind="pad",
        unit="دست",
        price=990000,
        stock=8,
        aliases=["لنت ۴۰۵", "لنت جلو ۴۰۵"],
    ),
    Part(
        sku="BD-405",
        name="دیسک ترمز جلو ۴۰۵",
        brand="برمبو",
        kind="disc",
        price=1590000,
        stock=11,
        aliases=["دیسک جلو ۴۰۵"],
    ),
]
