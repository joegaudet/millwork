"""Pydantic types for the wire forms of the Millwork codecs.

Use them in a schema of fastapi-jsonapi. Then the attribute is on the wire in the form that the
Millwork codec reads, and the schema reads the form that the codec writes:

- ``DecimalString``: a ``Decimal``, as a plain decimal string (``"0.10"``). Codec ``decimal``.
- ``UtcDateTime``: an aware ``datetime`` in UTC (``"2026-12-01T14:30:00Z"``). Codec ``datetime``.
- ``Money``: an amount and a currency (``{"amount": "19.99", "currency": "USD"}``). Codec
  ``money`` with ``{ wire: 'decimal' }``.
- ``LatLng``: a point (``{"lat": 43.65, "lng": -79.38}``). Codec ``latlng``.
- ``UrlString``: a URL as a ``str`` (``"https://example.com/"``). Codec ``url``.

``date``, ``time`` (with no offset) and ``UUID`` need no help: Pydantic writes them in the form
that the codecs ``date``, ``time`` and ``uuid`` read.

Each alias is a ``TypeAliasType``, not a plain ``Annotated`` alias. fastapi-jsonapi makes its
own schemas from the annotation of each field, and keeps only the validators of an
``Annotated`` field. A ``TypeAliasType`` keeps its serializer and its validators, in each
schema of fastapi-jsonapi, in ``patch_schema`` and in the filters.
"""

from __future__ import annotations

import datetime as dt
from decimal import Decimal
from typing import Annotated

from pydantic import (
    AfterValidator,
    AnyUrl,
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    TypeAdapter,
    UrlConstraints,
    ValidationError,
)
from typing_extensions import TypeAliasType

__all__ = [
    "DecimalString",
    "LatLng",
    "Money",
    "UrlString",
    "UtcDateTime",
    "plain_decimal",
]


def plain_decimal(value: Decimal) -> str:
    """``value`` as a plain decimal string, with its scale: ``"0.10"``, ``"0.0000001"``.

    ``str(value)`` can give exponent notation (``"1E-7"``). The ``money`` codec does not read
    it."""
    return format(value, "f")


#: A ``Decimal`` that is a plain decimal string on the wire, such as ``"0.10"``. The value keeps
#: its digits and its scale. ``NaN`` and ``Infinity`` are not valid.
DecimalString = TypeAliasType(
    "DecimalString",
    Annotated[Decimal, PlainSerializer(plain_decimal, return_type=str, when_used="json")],
)


def to_utc(value: dt.datetime) -> dt.datetime:
    """``value`` in UTC. A ``datetime`` with no offset is UTC: SQLite keeps no offset."""
    if value.tzinfo is None:
        return value.replace(tzinfo=dt.UTC)
    return value.astimezone(dt.UTC)


#: A ``datetime`` in UTC. The schema reads an RFC 3339 string with any offset, and changes it to
#: UTC. The wire form has ``Z``: ``"2026-12-01T14:30:00Z"``. A value with no offset is UTC.
UtcDateTime = TypeAliasType("UtcDateTime", Annotated[dt.datetime, AfterValidator(to_utc)])


def _currency_code(value: str) -> str:
    code = value.upper()
    if len(code) != 3 or not code.isascii() or not code.isalpha():
        raise ValueError("must be an ISO 4217 currency code, such as USD")
    return code


class Money(BaseModel):
    """An amount of money: ``{"amount": "19.99", "currency": "USD"}``. Codec ``money`` with
    ``{ wire: 'decimal' }``.

    ``amount`` is a ``Decimal``. It is a plain decimal string in each dump, in Python mode too,
    so a JSON column can keep a ``Money``. ``currency`` is an ISO 4217 code in upper case.
    A ``Money`` is immutable.
    """

    model_config = ConfigDict(frozen=True)

    amount: Annotated[Decimal, PlainSerializer(plain_decimal, return_type=str)]
    currency: Annotated[str, AfterValidator(_currency_code)]


class LatLng(BaseModel):
    """A point on the earth in degrees: ``{"lat": 43.65, "lng": -79.38}``. Codec ``latlng``.

    The latitude is in ±90 and the longitude is in ±180. A ``LatLng`` is immutable.
    """

    model_config = ConfigDict(frozen=True)

    lat: Annotated[float, Field(ge=-90, le=90)]
    lng: Annotated[float, Field(ge=-180, le=180)]


# The schemes that the `url` codec accepts by default (DEFAULT_URL_PROTOCOLS).
_URL_SCHEMES = ["http", "https", "mailto", "tel"]
_URL: TypeAdapter[AnyUrl] = TypeAdapter(
    Annotated[AnyUrl, UrlConstraints(allowed_schemes=_URL_SCHEMES)]
)


def _url(value: str) -> str:
    try:
        return str(_URL.validate_python(value))
    except ValidationError:
        raise ValueError("must be an http, https, mailto or tel URL") from None


#: A URL as a ``str``, in the form of the WHATWG ``URL`` of the browser: ``"https://example.com"``
#: becomes ``"https://example.com/"``. The scheme is ``http``, ``https``, ``mailto`` or ``tel``.
#: The value is a ``str``, so a ``String`` column can keep it.
UrlString = TypeAliasType("UrlString", Annotated[str, AfterValidator(_url)])
