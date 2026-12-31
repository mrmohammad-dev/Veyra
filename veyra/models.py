from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

Sku = Annotated[str, StringConstraints(pattern=r"^[A-Z0-9][A-Z0-9._/-]{0,31}$")]
Label = Annotated[str, StringConstraints(min_length=1, max_length=96, pattern=r"^[^\p{Cc}<>]+$")]
Price = Annotated[int, Field(ge=1, le=1_000_000_000, strict=True)]
Phone = Annotated[str, StringConstraints(pattern=r"^[0-9 +()-]{0,25}$")]


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Seller(Record):
    name: Label
    phone: Phone = ""


class Buyer(Seller):
    tier: Literal["retail", "shop", "bulk"] = "retail"

    @property
    def discount(self) -> int:
        return {"retail": 0, "shop": 5, "bulk": 10}[self.tier]


class Part(Record):
    sku: Sku
    name: Label
    brand: Label
    kind: Literal["pad", "filter", "plug", "disc", "belt", "other"] = "other"
    option1: Label | None = None
    option2: Label | None = None
    unit: Literal[
        "عدد",
        "دست",
        "جفت",
        "بسته",
        "کارتن",
        "کیسه",
        "کیلو",
        "گرم",
        "متر",
        "لیتر",
        "رول",
        "قوطی",
        "شاخه",
        "تن",
        "جعبه",
        "دستگاه",
        "بطری",
        "سری",
        "طاقه",
        "پالت",
    ] = "عدد"
    price: Price
    stock: Annotated[int, Field(ge=0, le=1_000_000, strict=True)]
    aliases: list[Label] = Field(default_factory=list, max_length=16)
    version: int = Field(default=0, ge=0)


class Message(Record):
    text: str = Field(min_length=1, max_length=2000)
    buyer_id: int = Field(gt=0)


class Item(Record):
    sku: Sku
    qty: int = Field(ge=1, le=9999, strict=True)
    price: Price
    # Compare against what the operator actually reviewed, including part identity.
    version: int = Field(ge=1)


class Request(Record):
    buyer_id: int = Field(gt=0)
    discount: int = Field(ge=0, le=10, strict=True)
    items: list[Item] = Field(min_length=1, max_length=60)
    key: UUID

    @field_validator("items")
    @classmethod
    def unique(cls, items: list[Item]) -> list[Item]:
        if len({item.sku for item in items}) != len(items):
            raise ValueError("duplicate SKU")
        return items
