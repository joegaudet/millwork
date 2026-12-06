"""The values of the Millwork codecs on the wire: money, decimal, date, datetime, time, uuid,
latlng and url. Each test checks the exact JSON that a Millwork codec reads, and the value that
the database keeps."""

from __future__ import annotations

import datetime as dt
import json
import uuid
from collections.abc import AsyncIterator
from decimal import Decimal
from typing import Any

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker

from example.app import Invoice, create_app
from tests.conftest import JSONAPI, seed

pytestmark = pytest.mark.anyio

UTC = dt.UTC
BIG = "12345678901234567890.123456789"

#: The wire form of each seeded invoice: what the Millwork codecs read.
INVOICES: dict[str, dict[str, Any]] = {
    "1": {
        "number": "A-1",
        "total": {"amount": "19.99", "currency": "USD"},
        "rate": "0.10",
        "due": "2026-12-01",
        "issued": "2026-12-01T14:30:00Z",
        "cutoff": "17:00:00",
        "reference": "6f9619ff-8b86-d011-b42d-00c04fc964ff",
        "origin": {"lat": 43.6532, "lng": -79.3832},
        "link": "https://example.com/invoices/1",
    },
    "2": {
        "number": "A-2",
        "total": {"amount": "12345678901234567890.12", "currency": "USD"},
        "rate": BIG,
        "due": "2027-01-15",
        "issued": "2027-01-01T04:30:00.123000Z",
        "cutoff": None,
        "reference": "1b4e28ba-2fa1-41d2-883f-0016d3cca427",
        "origin": None,
        "link": None,
    },
    "3": {
        "number": "B-1",
        "total": {"amount": "5.00", "currency": "EUR"},
        "rate": "0.0000001",
        "due": "2026-11-30",
        "issued": "2026-11-30T09:00:00Z",
        "cutoff": "09:15:30.250000",
        "reference": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
        "origin": {"lat": -33.8688, "lng": 151.2093},
        "link": "mailto:billing@example.com",
    },
}


async def seed_invoices(engine: AsyncEngine) -> None:
    """Three invoices, written with SQLAlchemy and no Pydantic. Ada (1) has 1 and 2, Bob (2)
    has 3. The datetimes are in UTC, the form that the app keeps."""
    async with async_sessionmaker(engine)() as session:
        session.add_all(
            [
                Invoice(
                    number="A-1",
                    total={"amount": "19.99", "currency": "USD"},
                    rate=Decimal("0.10"),
                    due=dt.date(2026, 12, 1),
                    issued=dt.datetime(2026, 12, 1, 14, 30, tzinfo=UTC),
                    cutoff=dt.time(17, 0),
                    reference=uuid.UUID("6F9619FF-8B86-D011-B42D-00C04FC964FF"),
                    origin={"lat": 43.6532, "lng": -79.3832},
                    link="https://example.com/invoices/1",
                    customer_id=1,
                ),
                Invoice(
                    number="A-2",
                    total={"amount": "12345678901234567890.12", "currency": "USD"},
                    rate=Decimal(BIG),
                    due=dt.date(2027, 1, 15),
                    issued=dt.datetime(2027, 1, 1, 4, 30, 0, 123000, tzinfo=UTC),
                    reference=uuid.UUID("1b4e28ba-2fa1-41d2-883f-0016d3cca427"),
                    customer_id=1,
                ),
                Invoice(
                    number="B-1",
                    total={"amount": "5.00", "currency": "EUR"},
                    # str() of this Decimal is "1E-7": the wire form is the plain "0.0000001".
                    rate=Decimal("1E-7"),
                    due=dt.date(2026, 11, 30),
                    issued=dt.datetime(2026, 11, 30, 9, 0, tzinfo=UTC),
                    cutoff=dt.time(9, 15, 30, 250000),
                    reference=uuid.UUID("f47ac10b-58cc-4372-a567-0e02b2c3d479"),
                    origin={"lat": -33.8688, "lng": 151.2093},
                    link="mailto:billing@example.com",
                    customer_id=2,
                ),
            ]
        )
        await session.commit()


@pytest.fixture
async def invoices(engine: AsyncEngine) -> AsyncIterator[httpx.AsyncClient]:
    """The example app with the people, the computers and the invoices."""
    await seed(engine)
    await seed_invoices(engine)
    app: FastAPI = create_app(engine)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://test", headers={"accept": JSONAPI}
    ) as http:
        yield http


async def stored(engine: AsyncEngine, id_: str) -> Invoice:
    """The invoice as the database keeps it."""
    async with async_sessionmaker(engine)() as session:
        invoice = (
            await session.execute(select(Invoice).where(Invoice.id == int(id_)))
        ).scalar_one()
        return invoice


async def send(client: httpx.AsyncClient, method: str, url: str, body: object) -> httpx.Response:
    return await client.request(method, url, json=body, headers={"content-type": JSONAPI})


def ids(response: httpx.Response) -> list[str]:
    return [item["id"] for item in response.json()["data"]]


def where(*conditions: dict[str, Any]) -> dict[str, str]:
    return {"filter": json.dumps(list(conditions))}


# The reads


async def test_a_read_writes_each_value_in_its_wire_form(invoices: httpx.AsyncClient) -> None:
    for id_, attributes in INVOICES.items():
        response = await invoices.get(f"/invoices/{id_}")
        assert response.status_code == 200
        assert response.json()["data"]["attributes"] == attributes


async def test_the_wire_keeps_the_scale_and_the_digits(invoices: httpx.AsyncClient) -> None:
    """``0.10`` stays ``"0.10"``, not ``0.1``, and no digit is lost. A JSON number would lose
    both: the decimal codec reads a string."""
    response = await invoices.get("/invoices/2")
    text = response.text
    assert f'"rate":"{BIG}"' in text
    assert '"amount":"12345678901234567890.12"' in text
    response = await invoices.get("/invoices/1")
    assert '"rate":"0.10"' in response.text


async def test_a_list_writes_the_same_wire_forms(invoices: httpx.AsyncClient) -> None:
    response = await invoices.get("/invoices", params={"sort": "number"})
    assert response.status_code == 200
    assert {item["id"]: item["attributes"] for item in response.json()["data"]} == INVOICES


async def test_sparse_fields_write_the_same_wire_forms(invoices: httpx.AsyncClient) -> None:
    fields = "total,rate,issued,cutoff,reference,origin,link"
    response = await invoices.get("/invoices", params={"fields[invoice]": fields})
    assert response.status_code == 200
    wanted = fields.split(",")
    expected = {id_: {name: value[name] for name in wanted} for id_, value in INVOICES.items()}
    assert {item["id"]: item["attributes"] for item in response.json()["data"]} == expected


async def test_included_resources_write_the_same_wire_forms(invoices: httpx.AsyncClient) -> None:
    response = await invoices.get("/people/1", params={"include": "invoices"})
    included = {item["id"]: item["attributes"] for item in response.json()["included"]}
    assert included == {"1": INVOICES["1"], "2": INVOICES["2"]}

    response = await invoices.get(
        "/people/1", params={"include": "invoices", "fields[invoice]": "rate,due"}
    )
    included = {item["id"]: item["attributes"] for item in response.json()["included"]}
    assert included == {
        "1": {"rate": "0.10", "due": "2026-12-01"},
        "2": {"rate": BIG, "due": "2027-01-15"},
    }


# The writes, with the wire forms that the Millwork codecs write


def new_invoice(**attributes: Any) -> dict[str, Any]:
    """The POST body of ``serializeResources``: ``"id": null``, a ``lid`` and each attribute."""
    return {
        "data": {
            "type": "invoice",
            "id": None,
            "lid": "@lid:invoice-1",
            "attributes": {
                "number": "C-1",
                "total": {"amount": "0.10", "currency": "CAD"},
                "rate": "0.10",
                "due": "2027-02-28",
                "issued": "2027-02-01T12:00:00Z",
                "cutoff": "08:00:00",
                "reference": "9c5b94b1-35ad-49bb-b118-8e8fc24abf80",
                "origin": {"lat": 45.5017, "lng": -73.5673},
                "link": "https://example.com/invoices/c-1",
                **attributes,
            },
            "relationships": {"customer": {"data": {"type": "person", "id": "3"}}},
        }
    }


async def test_create_reads_and_writes_the_wire_forms(
    invoices: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    body = new_invoice()
    response = await send(invoices, "POST", "/invoices", body)
    assert response.status_code == 201, response.text
    data = response.json()["data"]
    assert data["id"] == "4"
    assert data["attributes"] == body["data"]["attributes"]
    assert (await invoices.get("/invoices/4")).json()["data"]["attributes"] == body["data"][
        "attributes"
    ]

    row = await stored(engine, "4")
    assert row.total == {"amount": "0.10", "currency": "CAD"}
    assert str(row.rate) == "0.10"
    assert row.due == dt.date(2027, 2, 28)
    assert row.issued.replace(tzinfo=UTC) == dt.datetime(2027, 2, 1, 12, 0, tzinfo=UTC)
    assert row.cutoff == dt.time(8, 0)
    assert row.reference == uuid.UUID("9c5b94b1-35ad-49bb-b118-8e8fc24abf80")
    assert row.origin == {"lat": 45.5017, "lng": -73.5673}
    assert row.link == "https://example.com/invoices/c-1"


async def test_create_keeps_the_precision(invoices: httpx.AsyncClient, engine: AsyncEngine) -> None:
    body = new_invoice(rate=BIG, total={"amount": "98765432109876543210.98", "currency": "USD"})
    response = await send(invoices, "POST", "/invoices", body)
    assert response.status_code == 201, response.text
    attributes = (await invoices.get("/invoices/4")).json()["data"]["attributes"]
    assert attributes["rate"] == BIG
    assert attributes["total"] == {"amount": "98765432109876543210.98", "currency": "USD"}
    row = await stored(engine, "4")
    assert row.rate == Decimal(BIG)
    assert str(row.rate) == BIG


async def test_a_datetime_with_an_offset_is_kept_in_utc(
    invoices: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    body = new_invoice(issued="2027-02-01T07:00:00-05:00")
    response = await send(invoices, "POST", "/invoices", body)
    assert response.status_code == 201, response.text
    assert response.json()["data"]["attributes"]["issued"] == "2027-02-01T12:00:00Z"
    assert (await invoices.get("/invoices/4")).json()["data"]["attributes"]["issued"] == (
        "2027-02-01T12:00:00Z"
    )
    row = await stored(engine, "4")
    assert row.issued.replace(tzinfo=row.issued.tzinfo or UTC) == dt.datetime(
        2027, 2, 1, 12, 0, tzinfo=UTC
    )


async def test_patch_changes_only_the_values_in_the_body(
    invoices: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    changes = {
        "total": {"amount": "25.50", "currency": "USD"},
        "rate": "0.25",
        "issued": "2026-12-02T14:00:00Z",
    }
    body = {"data": {"type": "invoice", "id": "1", "attributes": changes}}
    response = await send(invoices, "PATCH", "/invoices/1", body)
    assert response.status_code == 200, response.text
    expected = {**INVOICES["1"], **changes}
    assert response.json()["data"]["attributes"] == expected
    assert (await invoices.get("/invoices/1")).json()["data"]["attributes"] == expected
    row = await stored(engine, "1")
    assert row.total == {"amount": "25.50", "currency": "USD"}
    assert str(row.rate) == "0.25"


async def test_patch_of_each_value(invoices: httpx.AsyncClient) -> None:
    changes: dict[str, Any] = {
        "due": "2026-12-15",
        "cutoff": "23:59:59.999999",
        "reference": "c56a4180-65aa-42ec-a945-5fd21dec0538",
        "origin": {"lat": 0.0, "lng": -180.0},
        "link": "https://example.com/a%20b",
    }
    for name, value in changes.items():
        body = {"data": {"type": "invoice", "id": "1", "attributes": {name: value}}}
        response = await send(invoices, "PATCH", "/invoices/1", body)
        assert response.status_code == 200, response.text
    attributes = (await invoices.get("/invoices/1")).json()["data"]["attributes"]
    assert attributes == {**INVOICES["1"], **changes}


async def test_patch_keeps_the_precision(invoices: httpx.AsyncClient, engine: AsyncEngine) -> None:
    body = {"data": {"type": "invoice", "id": "1", "attributes": {"rate": BIG}}}
    response = await send(invoices, "PATCH", "/invoices/1", body)
    assert response.status_code == 200, response.text
    assert response.json()["data"]["attributes"]["rate"] == BIG
    assert str((await stored(engine, "1")).rate) == BIG


async def test_patch_can_set_a_nullable_value_to_null(invoices: httpx.AsyncClient) -> None:
    attributes = {"cutoff": None, "origin": None, "link": None}
    body = {"data": {"type": "invoice", "id": "1", "attributes": attributes}}
    response = await send(invoices, "PATCH", "/invoices/1", body)
    assert response.status_code == 200, response.text
    assert (await invoices.get("/invoices/1")).json()["data"]["attributes"] == {
        **INVOICES["1"],
        **attributes,
    }


@pytest.mark.parametrize(
    ("name", "value", "pointer"),
    [
        ("rate", "NaN", "rate"),
        ("rate", "ten", "rate"),
        ("total", {"amount": "1.00", "currency": "dollars"}, "total/currency"),
        ("total", {"amount": "1.00"}, "total/currency"),
        ("total", {"amount": "1,00", "currency": "EUR"}, "total/amount"),
        ("origin", {"lat": 91, "lng": 0}, "origin/lat"),
        ("origin", {"lat": 0, "lng": -180.5}, "origin/lng"),
        ("reference", "not-a-uuid", "reference"),
        ("due", "2026-02-30", "due"),
        ("issued", "tomorrow", "issued"),
        ("link", "javascript:alert(1)", "link"),
    ],
)
async def test_a_bad_value_is_a_422_that_points_at_it(
    invoices: httpx.AsyncClient, name: str, value: Any, pointer: str
) -> None:
    body = {"data": {"type": "invoice", "id": "1", "attributes": {name: value}}}
    response = await send(invoices, "PATCH", "/invoices/1", body)
    assert response.status_code == 422, response.text
    pointers = [error["source"]["pointer"] for error in response.json()["errors"]]
    assert pointers == [f"/data/attributes/{pointer}"]


# Filter and sort


async def test_sort_by_a_date_and_a_datetime(invoices: httpx.AsyncClient) -> None:
    assert ids(await invoices.get("/invoices", params={"sort": "due"})) == ["3", "1", "2"]
    assert ids(await invoices.get("/invoices", params={"sort": "-issued"})) == ["2", "1", "3"]


async def test_filter_by_a_date(invoices: httpx.AsyncClient) -> None:
    response = await invoices.get(
        "/invoices", params=where({"name": "due", "op": "ge", "val": "2026-12-01"})
    )
    assert sorted(ids(response)) == ["1", "2"]


async def test_filter_by_a_datetime_with_an_offset(invoices: httpx.AsyncClient) -> None:
    """``09:30-05:00`` is ``14:30Z``, the time of invoice 1: so ``lt`` gives only invoice 3."""
    condition = {"name": "issued", "op": "lt", "val": "2026-12-01T09:30:00-05:00"}
    assert ids(await invoices.get("/invoices", params=where(condition))) == ["3"]
    condition["op"] = "eq"
    assert ids(await invoices.get("/invoices", params=where(condition))) == ["1"]


async def test_filter_by_a_uuid(invoices: httpx.AsyncClient) -> None:
    condition = {"name": "reference", "op": "eq", "val": "F47AC10B-58CC-4372-A567-0E02B2C3D479"}
    assert ids(await invoices.get("/invoices", params=where(condition))) == ["3"]


async def test_filter_by_a_decimal(invoices: httpx.AsyncClient) -> None:
    condition = {"name": "rate", "op": "eq", "val": "0.10"}
    assert ids(await invoices.get("/invoices", params=where(condition))) == ["1"]


async def test_sort_and_compare_decimals_as_numbers(
    invoices: httpx.AsyncClient, engine: AsyncEngine
) -> None:
    if engine.dialect.name == "sqlite":
        pytest.skip("SQLite has no decimal type: the example keeps the exact text there")
    assert ids(await invoices.get("/invoices", params={"sort": "rate"})) == ["3", "1", "2"]
    condition = {"name": "rate", "op": "gt", "val": "0.1"}
    assert sorted(ids(await invoices.get("/invoices", params=where(condition)))) == ["2"]
