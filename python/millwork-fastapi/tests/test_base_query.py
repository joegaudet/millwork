"""A per-request base query: the host gives the data layer a ``Select``, for example one that an
authorization filter limits. Each read and each write starts from it."""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

from millwork_fastapi import View

# isort: split

import httpx
import pytest
from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from example.app import Computer
from tests.conftest import JSONAPI, seed
from tests.support import build_app, session_dependency, view_with

pytestmark = pytest.mark.anyio


def owner_header(x_owner: int | None = Header(default=None)) -> int | None:
    """The person that the request is for. In a real app, this comes from the login."""
    return x_owner


@pytest.fixture
async def client(engine: AsyncEngine) -> AsyncIterator[httpx.AsyncClient]:
    await seed(engine)
    session = session_dependency(engine)

    class OwnerDependency(session):  # type: ignore[misc, valid-type]
        owner: int | None = Depends(owner_header)

    def data_layer_kwargs(view: View, dto: Any) -> dict[str, Any]:
        query = select(view.model)
        if view.model is Computer and dto.owner is not None:
            # The place of an authorization filter, such as benchdog's sql_filter(plan, columns).
            query = query.where(Computer.owner_id == dto.owner)
        return {"session": dto.session, "query": query}

    app = build_app(view_with(OwnerDependency, data_layer_kwargs))
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://test", headers={"x-owner": "1", "accept": JSONAPI}
    ) as http:
        yield http


async def test_the_list_and_its_count_use_the_base_query(client: httpx.AsyncClient) -> None:
    response = await client.get("/computers", params={"page[size]": "1", "sort": "serial"})
    document = response.json()
    assert [item["attributes"]["serial"] for item in document["data"]] == ["X1"]
    assert document["meta"]["total"] == 2
    assert document["links"]["next"] is not None

    other = await client.get("/computers", headers={"x-owner": "2"})
    assert [item["attributes"]["serial"] for item in other.json()["data"]] == ["Y1"]


async def test_filters_add_to_the_base_query(client: httpx.AsyncClient) -> None:
    response = await client.get("/computers", params={"filter[serial]": "Y1"})
    assert response.json()["data"] == []
    assert response.json()["meta"]["total"] == 0


async def test_a_resource_outside_the_base_query_is_not_found(client: httpx.AsyncClient) -> None:
    assert (await client.get("/computers/1")).status_code == 200
    assert (await client.get("/computers/3")).status_code == 404

    body = {"data": {"type": "computer", "id": "3", "attributes": {"serial": "Hacked"}}}
    response = await client.patch("/computers/3", json=body, headers={"content-type": JSONAPI})
    assert response.status_code == 404

    assert (await client.delete("/computers/3")).status_code == 404
    still_there = await client.get("/computers/3", headers={"x-owner": "2"})
    assert still_there.json()["data"]["attributes"] == {"serial": "Y1"}
