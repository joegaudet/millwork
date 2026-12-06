"""millwork_fastapi.types: the Pydantic types for the wire forms of the Millwork codecs."""

from __future__ import annotations

import datetime as dt
import json
import uuid
from decimal import Decimal
from typing import Annotated, Any

from millwork_fastapi import _compat, patch_schema
from millwork_fastapi.types import (
    DecimalString,
    LatLng,
    Money,
    UrlString,
    UtcDateTime,
    plain_decimal,
)

# isort: split

import pytest
from fastapi_jsonapi.data_layers.sqla.query_building import cast_value_with_schema
from fastapi_jsonapi.schema_builder import SchemaBuilder
from pydantic import (
    AfterValidator,
    BaseModel,
    PlainSerializer,
    TypeAdapter,
    ValidationError,
    create_model,
)

BIG = "12345678901234567890.123456789"


def wire(annotation: Any, value: Any) -> Any:
    """The JSON of ``value`` as ``annotation`` writes it."""
    return json.loads(TypeAdapter(annotation).dump_json(value))


def read(annotation: Any, raw: Any) -> Any:
    """``raw``, as the schema reads it from a JSON body."""
    return TypeAdapter(annotation).validate_json(json.dumps(raw))


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("0.10", "0.10"),
        ("19.99", "19.99"),
        (BIG, BIG),
        ("-0.00", "-0.00"),
        ("1E-7", "0.0000001"),
        ("1E+2", "100"),
        ("0E-7", "0.0000000"),
    ],
)
def test_decimal_string(raw: str, expected: str) -> None:
    value = read(DecimalString, raw)
    assert value == Decimal(raw)
    assert value.as_tuple() == Decimal(raw).as_tuple()
    assert wire(DecimalString, value) == expected
    assert plain_decimal(Decimal(raw)) == expected
    # Python mode keeps the Decimal, for a Numeric column.
    assert TypeAdapter(DecimalString).dump_python(value) is value


@pytest.mark.parametrize("raw", ["NaN", "Infinity", "-Infinity", "ten", "1,5", ""])
def test_decimal_string_refuses_what_is_not_a_finite_decimal(raw: str) -> None:
    with pytest.raises(ValidationError):
        read(DecimalString, raw)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("2026-12-01T14:30:00Z", "2026-12-01T14:30:00Z"),
        ("2026-12-01T14:30:00+00:00", "2026-12-01T14:30:00Z"),
        ("2026-12-01T09:30:00-05:00", "2026-12-01T14:30:00Z"),
        ("2026-12-02T00:30:00+10:00", "2026-12-01T14:30:00Z"),
        ("2026-12-01T14:30:00.123Z", "2026-12-01T14:30:00.123000Z"),
        ("2026-12-01T14:30:00.123456Z", "2026-12-01T14:30:00.123456Z"),
        # No offset: UTC, the form that SQLite gives back.
        ("2026-12-01T14:30:00", "2026-12-01T14:30:00Z"),
    ],
)
def test_utc_datetime(raw: str, expected: str) -> None:
    value = read(UtcDateTime, raw)
    assert value.utcoffset() == dt.timedelta(0)
    assert wire(UtcDateTime, value) == expected


def test_utc_datetime_from_the_database() -> None:
    naive = dt.datetime(2026, 12, 1, 14, 30)
    aware = dt.datetime(2026, 12, 1, 9, 30, tzinfo=dt.timezone(dt.timedelta(hours=-5)))
    for value in (naive, aware):
        assert wire(UtcDateTime, TypeAdapter(UtcDateTime).validate_python(value)) == (
            "2026-12-01T14:30:00Z"
        )


def test_money() -> None:
    money = read(Money, {"amount": "19.99", "currency": "usd"})
    assert money == Money(amount=Decimal("19.99"), currency="USD")
    assert money.amount.as_tuple() == Decimal("19.99").as_tuple()
    assert wire(Money, money) == {"amount": "19.99", "currency": "USD"}
    # Python mode is the wire form too: a JSON column can keep it.
    assert money.model_dump() == {"amount": "19.99", "currency": "USD"}
    big = read(Money, {"amount": "12345678901234567890.12", "currency": "EUR"})
    assert big.model_dump() == {"amount": "12345678901234567890.12", "currency": "EUR"}
    assert read(Money, {"amount": "1E-7", "currency": "USD"}).model_dump()["amount"] == "0.0000001"
    with pytest.raises(ValidationError):
        money.amount = Decimal(1)


@pytest.mark.parametrize(
    "raw",
    [
        {"amount": "1.00", "currency": "dollars"},
        {"amount": "1.00", "currency": "U$D"},
        {"amount": "1.00"},
        {"amount": "NaN", "currency": "USD"},
        {"currency": "USD"},
    ],
)
def test_money_refuses_a_bad_value(raw: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        read(Money, raw)


def test_lat_lng() -> None:
    point = read(LatLng, {"lat": 43.6532, "lng": -79.3832})
    assert wire(LatLng, point) == {"lat": 43.6532, "lng": -79.3832}
    assert point.model_dump() == {"lat": 43.6532, "lng": -79.3832}
    assert wire(LatLng, read(LatLng, {"lat": 90, "lng": -180})) == {"lat": 90.0, "lng": -180.0}
    for raw in ({"lat": 90.5, "lng": 0}, {"lat": 0, "lng": 180.5}, {"lat": 0}):
        with pytest.raises(ValidationError):
            read(LatLng, raw)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        # The same text as the WHATWG URL of the browser (new URL(raw).href).
        ("https://Example.com", "https://example.com/"),
        ("HTTPS://EXAMPLE.COM/A?b=1#c", "https://example.com/A?b=1#c"),
        ("https://example.com/a b", "https://example.com/a%20b"),
        ("mailto:billing@example.com", "mailto:billing@example.com"),
        ("tel:+15551234567", "tel:+15551234567"),
    ],
)
def test_url_string(raw: str, expected: str) -> None:
    value = read(UrlString, raw)
    assert type(value) is str
    assert value == expected
    assert wire(UrlString, value) == expected


@pytest.mark.parametrize("raw", ["javascript:alert(1)", "data:text/plain,hi", "example.com", ""])
def test_url_string_refuses_other_schemes(raw: str) -> None:
    with pytest.raises(ValidationError, match="http, https, mailto or tel"):
        read(UrlString, raw)


def test_the_types_that_need_no_help() -> None:
    """Pydantic writes a date, a time and a UUID in the forms of the codecs date, time and
    uuid."""
    assert wire(dt.date, dt.date(2026, 12, 1)) == "2026-12-01"
    assert wire(dt.time, dt.time(14, 30)) == "14:30:00"
    assert wire(dt.time, dt.time(14, 30, 5, 123456)) == "14:30:05.123456"
    reference = read(uuid.UUID, "6F9619FF-8B86-D011-B42D-00C04FC964FF")
    assert wire(uuid.UUID, reference) == "6f9619ff-8b86-d011-b42d-00c04fc964ff"


# The aliases in the schemas of fastapi-jsonapi


def _positive(value: Decimal) -> Decimal:
    if value <= 0:
        raise ValueError("must be positive")
    return value


class PriceSchema(BaseModel):
    price: DecimalString
    discount: DecimalString | None = None
    positive: Annotated[DecimalString, AfterValidator(_positive)] = Decimal(1)
    issued: UtcDateTime
    total: Money


PRICE = {
    "price": "1E-7",
    "discount": "1E+2",
    "positive": "0.10",
    "issued": "2026-12-01T09:30:00-05:00",
    "total": {"amount": "1E-7", "currency": "usd"},
}
PRICE_WIRE = {
    "price": "0.0000001",
    "discount": "100",
    "positive": "0.10",
    "issued": "2026-12-01T14:30:00Z",
    "total": {"amount": "0.0000001", "currency": "USD"},
}


def attributes_schema(schema: type[Any]) -> type[BaseModel]:
    """The attributes schema that fastapi-jsonapi makes from ``schema``."""
    info = SchemaBuilder("price").get_info_from_schema_for_building(
        base_name=schema.__name__, schema=schema, operation_type="get"
    )
    built: type[BaseModel] = info.attributes_schema
    return built


def test_the_attributes_schema_of_fastapi_jsonapi_keeps_the_wire_forms() -> None:
    built = attributes_schema(PriceSchema)
    assert built.model_validate(PRICE).model_dump(mode="json") == PRICE_WIRE
    with pytest.raises(ValidationError, match="must be positive"):
        built.model_validate({**PRICE, "positive": "-1"})


def test_the_patch_schema_keeps_the_wire_forms() -> None:
    patched = patch_schema(PriceSchema)
    value = patched.model_validate({"price": "1E-7", "issued": "2026-12-01T09:30:00-05:00"})
    assert value.model_dump(mode="json", exclude_unset=True) == {
        "price": "0.0000001",
        "issued": "2026-12-01T14:30:00Z",
    }
    built = attributes_schema(patched)
    assert built.model_validate(PRICE).model_dump(mode="json") == PRICE_WIRE


def test_the_annotation_shim_of_python_3_13_keeps_the_wire_forms() -> None:
    """``_compat.annotation_with_validators`` replaces the method of fastapi-jsonapi on
    Python 3.13 and later. It is a plain function, so it runs here on each Python."""
    fields = PriceSchema.model_fields
    annotations = {
        name: (_compat.annotation_with_validators(SchemaBuilder, field), field.default)
        for name, field in fields.items()
    }
    built = create_model("PriceAttributes", **annotations)  # type: ignore[call-overload]
    assert built.model_validate(PRICE).model_dump(mode="json") == PRICE_WIRE
    with pytest.raises(ValidationError, match="must be positive"):
        built.model_validate({**PRICE, "positive": "-1"})


def test_a_filter_value_is_read_with_the_alias() -> None:
    """fastapi-jsonapi casts a filter value with ``TypeAdapter(field.annotation)``."""
    annotation: Any = PriceSchema.model_fields["issued"].annotation
    value, errors = cast_value_with_schema([annotation], "2026-12-01T09:30:00-05:00")
    assert errors == []
    assert value == dt.datetime(2026, 12, 1, 14, 30, tzinfo=dt.UTC)
    assert value.utcoffset() == dt.timedelta(0)


PlainAlias = Annotated[Decimal, PlainSerializer(plain_decimal, return_type=str, when_used="json")]


class PlainAliasSchema(BaseModel):
    price: PlainAlias


def test_a_plain_annotated_alias_loses_its_serializer_in_fastapi_jsonapi() -> None:
    """The reason that the aliases are a ``TypeAliasType``. When this fails, fastapi-jsonapi
    keeps the serializer of an ``Annotated`` field."""
    assert PlainAliasSchema(price=Decimal("1E-7")).model_dump(mode="json") == {"price": "0.0000001"}
    built = attributes_schema(PlainAliasSchema)
    assert built.model_validate({"price": "1E-7"}).model_dump(mode="json") == {"price": "1E-7"}
