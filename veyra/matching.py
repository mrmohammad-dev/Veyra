import os
import re
import subprocess
from pathlib import Path
from typing import Any

from .models import Part

DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩كيى", "01234567890123456789کیی")
NUMBERS = {
    v: str(i)
    for i, v in enumerate(
        "صفر یک دو سه چهار پنج شش هفت هشت نه ده یازده دوازده سیزده چهارده پانزده شانزده هفده هجده نوزده بیست".split()
    )
}
NUMBERS.update({"یه": "1", "دوتا": "2"})
TENS = "بیست سی چهل پنجاه شصت هفتاد هشتاد نود".split()
NUMBERS.update({name: str(10 * i) for i, name in enumerate(TENS, start=2)})
COMPOUND = re.compile(r"\b(" + "|".join(TENS) + r")\s+و\s+(یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه)\b")
NUM = r"(?:[+\-]?\d+(?:[./٫]\d+)?|" + "|".join(NUMBERS) + ")"
UNIT = r"(?:تا|عدد|دستگاه|دست|جفت|بسته|کارتن|کیسه|کیلو|گرم|متر|لیتر|رول|قوطی|شاخه|تن|جعبه|بطری|سری|طاقه|پالت)"
COUNT = re.compile(rf"(?<!\S)({NUM})\s*({UNIT})(?=\s|$)")
HISTORY = re.compile(r"\b(?:مثل قبل|قبلی|دفعه قبل|سری قبل|همیشگی)\b")
FILLER = re.compile(
    r"\b(?:هم|از|اون|آن|همون|همان|مدل|لطفا|سلام|ممنون|میخوام|میخواهم|بده|برام|بفرست|لازم دارم|رو|برای من)\b"
)
BINARY = Path(
    os.environ.get(
        "VEYRA_ENGINE",
        Path(__file__).resolve().parents[1]
        / "engine"
        / "target"
        / "release"
        / ("veyra-match.exe" if os.name == "nt" else "veyra-match"),
    )
)


def normalize(text: str) -> str:
    return " ".join(re.sub(r"[^\w]+", " ", text.translate(DIGITS).lower()).split())


def split_message(text: str) -> list[str]:
    def combine(m: re.Match[str]) -> str:
        return str(int(NUMBERS[m[1]]) + int(NUMBERS[m[2]]))

    text = COMPOUND.sub(combine, text.translate(DIGITS).replace("\u200c", " "))
    parts = re.split(rf"[\n،,؛;]+|[ \t]+و[ \t]+(?={NUM}\s*{UNIT}\b)", text)
    lines: list[str] = []
    for raw in parts:
        fragment = raw.strip()
        if not fragment:
            continue
        # Speech recognizers often omit commas. Only split a prefix-quantity list.
        markers = list(COUNT.finditer(fragment))
        if (
            len(markers) > 1
            and markers[0].start() == 0
            and all(
                fragment[a.end() : b.start()].strip()
                for a, b in zip(markers, markers[1:], strict=False)
            )
        ):
            starts = [m.start() for m in markers] + [len(fragment)]
            lines.extend(fragment[a:b].strip() for a, b in zip(starts, starts[1:], strict=False))
        else:
            lines.append(fragment)
    return lines


def parse_line(raw: str) -> tuple[str, int | None, bool, str]:
    text = raw.replace("\u200c", " ").strip(" .!؟")
    historical = bool(HISTORY.search(text))
    text = " ".join(FILLER.sub(" ", HISTORY.sub(" ", text)).split())
    counts = list(COUNT.finditer(text))
    qty = None
    unit = ""
    if len(counts) == 1:
        number, unit = counts[0].groups()
        number = NUMBERS.get(number, number)
        if number.isdecimal() and len(number) <= 4 and 0 < int(number) <= 9999:
            qty = int(number)
        text = COUNT.sub(" ", text)
    elif not counts:
        # A leading model number such as 206 must never become a quantity.
        first, _, rest = text.partition(" ")
        n = NUMBERS.get(first, first)
        if rest and n.isdecimal() and len(n) <= 2 and int(n) > 0:
            qty = int(n)
            text = rest
    return normalize(text), qty, historical, unit


def ranked(queries: list[str], catalog: list[Part]) -> list[list[tuple[str, int]]]:
    records = ["?\t" + q for q in queries]
    for part in catalog:
        variants = " ".join(v for v in (part.option1, part.option2) if v)
        labels = [part.sku, part.name, part.name + " " + part.brand, *part.aliases]
        if variants:
            labels.extend([name + " " + variants for name in labels[1:]])
        records.append("\t".join(["+", part.sku, *map(normalize, labels)]))
    run = subprocess.run(
        [str(BINARY)],
        input="\n".join(records) + "\n",
        encoding="utf-8",
        capture_output=True,
        timeout=8,
        check=True,
    )

    def decode(line: str) -> list[tuple[str, int]]:
        return [(sku, int(score)) for pair in line.split() for sku, score in [pair.split(":")]]

    return [decode(line) for line in run.stdout.splitlines()]


def match(text: str, parts: list[Part], previous: list[str]) -> list[dict[str, Any]]:
    lines = split_message(text)
    if not 1 <= len(lines) <= 60:
        raise ValueError("بین یک تا ۶۰ ردیف وارد کنید.")
    parsed = [parse_line(line) for line in lines]
    results = []
    by_sku = {p.sku: p for p in parts}
    for line, (query, qty, historical, unit), hits in zip(
        lines, parsed, ranked([p[0] for p in parsed], parts), strict=True
    ):
        if historical:
            # Prior sales suggest candidates, never auto-select.
            hits = [
                (sku, 90)
                for sku in previous
                if sku in by_sku
                and (
                    not query
                    or query in normalize(by_sku[sku].name)
                    or any(sku == s for s, _ in hits)
                )
            ]
        exact = [sku for sku, score in hits if score == 100]
        selected = exact[0] if len(exact) == 1 else None
        problem = ""
        if not hits:
            problem = "کالا پیدا نشد"
        elif historical:
            problem = "از آخرین خرید"
        elif not selected:
            problem = "انتخاب مدل" if exact else "بررسی پیشنهاد"
        elif unit not in ("", "تا", by_sku[selected].unit):
            problem = "واحد متفاوت است"
            selected = None
        results.append(
            {
                "source": line,
                "sku": selected,
                "qty": qty,
                "options": exact or [s for s, _ in hits],
                "issue": problem,
            }
        )
    return results
