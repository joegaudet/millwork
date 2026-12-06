"""The reads: filter, sort, include, sparse fieldsets, pages, links and counts."""

from __future__ import annotations

import json
from typing import Any
from urllib.parse import parse_qsl, urlsplit

import httpx
import pytest

from tests.conftest import JSONAPI

pytestmark = pytest.mark.anyio


def names(document: dict[str, Any]) -> list[str]:
    return [item["attributes"]["name"] for item in document["data"]]


def query_of(link: str) -> dict[str, str]:
    return dict(parse_qsl(urlsplit(link).query))


async def test_simple_filter(client: httpx.AsyncClient) -> None:
    response = await client.get("/people", params={"filter[name]": "Ada"})
    assert response.status_code == 200
    assert names(response.json()) == ["Ada"]


async def test_json_filter(client: httpx.AsyncClient) -> None:
    conditions = [{"name": "age", "op": "gt", "val": 25}]
    response = await client.get("/people", params={"filter": json.dumps(conditions)})
    assert names(response.json()) == ["Ada"]


async def test_sort(client: httpx.AsyncClient) -> None:
    response = await client.get("/people", params={"sort": "-name"})
    assert names(response.json()) == ["Cy", "Bob", "Ada"]


async def test_sort_on_a_relationship_field(client: httpx.AsyncClient) -> None:
    response = await client.get("/computers", params={"sort": "owner.name,serial"})
    serials = [item["attributes"]["serial"] for item in response.json()["data"]]
    assert serials == ["X1", "X2", "Y1"]


async def test_include_on_detail(client: httpx.AsyncClient) -> None:
    response = await client.get("/people/1", params={"include": "computers"})
    document = response.json()
    assert document["data"]["relationships"]["computers"]["data"] == [
        {"id": "1", "type": "computer"},
        {"id": "2", "type": "computer"},
    ]
    assert sorted(item["attributes"]["serial"] for item in document["included"]) == ["X1", "X2"]
    assert "meta" not in document


async def test_include_on_list(client: httpx.AsyncClient) -> None:
    response = await client.get("/computers", params={"include": "owner", "sort": "serial"})
    document = response.json()
    owners = [item["relationships"]["owner"]["data"]["id"] for item in document["data"]]
    assert owners == ["1", "1", "2"]
    assert sorted(item["id"] for item in document["included"]) == ["1", "2"]


async def test_sparse_fieldset(client: httpx.AsyncClient) -> None:
    response = await client.get("/people/1", params={"fields[person]": "name"})
    assert response.json()["data"]["attributes"] == {"name": "Ada"}


async def test_sparse_fieldset_can_name_a_relationship(client: httpx.AsyncClient) -> None:
    response = await client.get(
        "/people",
        params={
            "fields[person]": "name,computers",
            "fields[computer]": "serial",
            "include": "computers",
            "filter[name]": "Ada",
        },
    )
    assert response.status_code == 200
    document = response.json()
    assert document["data"][0]["attributes"] == {"name": "Ada"}
    assert len(document["data"][0]["relationships"]["computers"]["data"]) == 2


async def test_sparse_fieldset_of_only_relationships_has_no_attributes(
    client: httpx.AsyncClient,
) -> None:
    response = await client.get("/people/1", params={"fields[person]": "computers"})
    assert response.status_code == 200
    assert response.json()["data"]["attributes"] == {}


async def test_page_has_links_and_the_real_count(client: httpx.AsyncClient) -> None:
    response = await client.get(
        "/people", params={"sort": "name", "page[size]": "2", "page[number]": "1"}
    )
    document = response.json()
    assert names(document) == ["Ada", "Bob"]
    assert document["meta"] == {"count": 3, "totalPages": 2, "total": 3}
    links = document["links"]
    assert links["prev"] is None
    assert query_of(links["next"]) == {"sort": "name", "page[size]": "2", "page[number]": "2"}
    assert query_of(links["first"])["page[number]"] == "1"
    assert query_of(links["last"])["page[number]"] == "2"
    assert query_of(links["self"]) == {"sort": "name", "page[size]": "2", "page[number]": "1"}

    second = (await client.get(links["next"])).json()
    assert names(second) == ["Cy"]
    assert second["meta"]["total"] == 3
    assert second["links"]["next"] is None
    assert query_of(second["links"]["prev"])["page[number]"] == "1"


async def test_links_keep_the_other_query_parameters(client: httpx.AsyncClient) -> None:
    params = {
        "filter[name]": "Ada",
        "include": "computers",
        "fields[person]": "name",
        "page[size]": "1",
    }
    response = await client.get("/people", params=params)
    document = response.json()
    assert document["meta"]["total"] == 1
    assert document["links"]["next"] is None
    assert query_of(document["links"]["first"]) == {**params, "page[number]": "1"}


async def test_count_is_of_the_filtered_collection(client: httpx.AsyncClient) -> None:
    conditions = [{"name": "age", "op": "is_not", "val": None}]
    response = await client.get(
        "/people", params={"filter": json.dumps(conditions), "page[size]": "1"}
    )
    document = response.json()
    assert len(document["data"]) == 1
    assert document["meta"] == {"count": 2, "totalPages": 2, "total": 2}


async def test_a_page_after_the_last_page(client: httpx.AsyncClient) -> None:
    response = await client.get("/people", params={"page[size]": "2", "page[number]": "5"})
    document = response.json()
    assert document["data"] == []
    assert document["meta"]["total"] == 3
    assert document["links"]["next"] is None
    assert query_of(document["links"]["prev"])["page[number]"] == "4"


async def test_an_empty_collection(client: httpx.AsyncClient) -> None:
    response = await client.get("/people", params={"filter[name]": "Nobody", "page[size]": "2"})
    document = response.json()
    assert document["meta"] == {"count": 0, "totalPages": 0, "total": 0}
    assert document["links"]["next"] is None
    assert query_of(document["links"]["last"])["page[number]"] == "1"


async def test_no_page_size_means_one_page(client: httpx.AsyncClient) -> None:
    response = await client.get("/people")
    document = response.json()
    assert len(document["data"]) == 3
    assert document["meta"]["total"] == 3
    assert set(document["links"]) == {"self"}


async def test_relationship_list_has_the_real_count(client: httpx.AsyncClient) -> None:
    response = await client.get("/people/1/relationships/computers", params={"page[size]": "1"})
    document = response.json()
    assert response.status_code == 200
    assert len(document["data"]) == 1
    assert document["meta"]["total"] == 2


async def test_the_media_type_is_json_api(client: httpx.AsyncClient) -> None:
    for url in ("/people", "/people/1", "/people/99", "/people?sort=nope"):
        response = await client.get(url)
        assert response.headers["content-type"] == JSONAPI, url
