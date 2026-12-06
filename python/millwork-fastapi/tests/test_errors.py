"""The error documents: one JSON:API shape for each error of a JSON:API route."""

from __future__ import annotations

from typing import Any

from millwork_fastapi import OperationConfig

# isort: split

import httpx
import pytest
from fastapi import Depends, FastAPI, HTTPException
from pydantic import BaseModel as PydanticModel
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import JSONAPI, seed
from tests.support import build_app, session_dependency, view_with

pytestmark = pytest.mark.anyio


def only_error(response: httpx.Response) -> dict[str, Any]:
    document = response.json()
    assert response.headers["content-type"] == JSONAPI
    assert document["jsonapi"] == {"version": "1.0"}
    [error] = document["errors"]
    assert error["status"] == str(response.status_code)
    assert isinstance(error["code"], str) and error["code"]
    assert isinstance(error["title"], str) and error["title"]
    return dict(error)


async def post(client: httpx.AsyncClient, url: str, body: object) -> httpx.Response:
    return await client.post(url, json=body, headers={"content-type": JSONAPI})


async def patch(client: httpx.AsyncClient, url: str, body: object) -> httpx.Response:
    return await client.patch(url, json=body, headers={"content-type": JSONAPI})


@pytest.mark.parametrize(
    ("sort", "detail"),
    [
        ("nope", "Unknown sort field 'nope'."),
        ("-nope", "Unknown sort field 'nope'."),
        ("computers", "Unknown sort field 'computers'."),
        ("owner.name", "Unknown sort field 'owner.name': no relationship 'owner'."),
        ("", "Unknown sort field ''."),
    ],
)
async def test_unknown_sort_field_is_a_400(
    client: httpx.AsyncClient, sort: str, detail: str
) -> None:
    response = await client.get("/people", params={"sort": sort})
    assert response.status_code == 400
    error = only_error(response)
    assert error["code"] == "invalid_sort"
    assert error["source"] == {"parameter": "sort"}
    assert error["detail"] == detail


async def test_unknown_sort_field_of_a_relationship_is_a_400(client: httpx.AsyncClient) -> None:
    response = await client.get("/computers", params={"sort": "owner.nope"})
    assert response.status_code == 400
    assert only_error(response)["source"] == {"parameter": "sort"}


@pytest.mark.parametrize("url", ["/people", "/people/1"])
async def test_unknown_include_is_a_400(client: httpx.AsyncClient, url: str) -> None:
    response = await client.get(url, params={"include": "nope"})
    assert response.status_code == 400
    error = only_error(response)
    assert error["code"] == "invalid_include"
    assert error["source"] == {"parameter": "include"}


async def test_unknown_fields_type_is_a_400(client: httpx.AsyncClient) -> None:
    response = await client.get("/people", params={"fields[nope]": "name"})
    assert response.status_code == 400
    assert only_error(response)["source"] == {"parameter": "fields[nope]"}


async def test_unknown_field_is_a_400(client: httpx.AsyncClient) -> None:
    response = await client.get("/people/1", params={"fields[person]": "name,nope"})
    assert response.status_code == 400
    error = only_error(response)
    assert error["code"] == "invalid_field"
    assert error["source"] == {"parameter": "fields[person]"}


async def test_unknown_filter_field_is_a_400(client: httpx.AsyncClient) -> None:
    response = await client.get("/people", params={"filter[nope]": "1"})
    assert response.status_code == 400
    error = only_error(response)
    assert error["code"] == "invalid_filters"
    assert error["source"] == {"parameter": "filter"}


async def test_bad_query_value_has_its_parameter(client: httpx.AsyncClient) -> None:
    response = await client.get("/people", params={"page[size]": "many"})
    assert response.status_code == 422
    error = only_error(response)
    assert error["code"] == "int_parsing"
    assert error["source"] == {"parameter": "page[size]"}


async def test_not_found(client: httpx.AsyncClient) -> None:
    response = await client.get("/people/99")
    assert response.status_code == 404
    error = only_error(response)
    assert error == {
        "status": "404",
        "code": "object_not_found",
        "title": "Resource not found.",
        "detail": error["detail"],
    }
    assert "status_code" not in error
    assert "meta" not in error


async def test_attribute_errors_point_at_the_attributes(client: httpx.AsyncClient) -> None:
    body = {"data": {"type": "person", "attributes": {"name": " ", "age": "old"}}}
    response = await post(client, "/people", body)
    assert response.status_code == 422
    assert response.headers["content-type"] == JSONAPI
    errors = response.json()["errors"]
    assert {error["source"]["pointer"]: error["code"] for error in errors} == {
        "/data/attributes/name": "value_error",
        "/data/attributes/age": "int_parsing",
    }
    for error in errors:
        assert error["status"] == "422"
        assert error["title"] == "Invalid attribute"
        assert error["detail"]


async def test_missing_attribute(client: httpx.AsyncClient) -> None:
    response = await post(client, "/people", {"data": {"type": "person", "attributes": {}}})
    error = only_error(response)
    assert error["code"] == "missing"
    assert error["source"] == {"pointer": "/data/attributes/name"}


async def test_relationship_errors_point_at_the_relationship(client: httpx.AsyncClient) -> None:
    body = {
        "data": {
            "type": "computer",
            "attributes": {"serial": "Z1"},
            "relationships": {"owner": {"data": {"type": "person"}}},
        }
    }
    response = await post(client, "/computers", body)
    assert response.status_code == 422
    error = only_error(response)
    assert error["source"] == {"pointer": "/data/relationships/owner"}
    assert error["title"] == "Invalid relationship"


async def test_id_and_type_errors_keep_their_own_paths(client: httpx.AsyncClient) -> None:
    body = {"data": {"type": ["person"], "id": {"no": 1}, "attributes": {"name": "Dee"}}}
    response = await patch(client, "/people/1", body)
    assert response.status_code == 422
    pointers = {error["source"]["pointer"] for error in response.json()["errors"]}
    assert pointers == {"/data/id", "/data/type"}


async def test_missing_data(client: httpx.AsyncClient) -> None:
    response = await post(client, "/people", {"nope": {}})
    error = only_error(response)
    assert error["source"] == {"pointer": "/data"}


async def test_a_body_that_is_not_json_is_a_400(client: httpx.AsyncClient) -> None:
    response = await client.post("/people", content=b'{"data": ', headers={"content-type": JSONAPI})
    assert response.status_code == 400
    assert only_error(response)["code"] == "invalid_json"


async def test_the_id_in_the_body_must_be_the_id_in_the_url(client: httpx.AsyncClient) -> None:
    body = {"data": {"type": "person", "id": "2", "attributes": {"age": 1}}}
    response = await patch(client, "/people/1", body)
    assert response.status_code == 400
    error = only_error(response)
    assert error["source"] == {"pointer": "/data/id"}


async def test_unknown_related_resource_is_a_404(client: httpx.AsyncClient) -> None:
    body = {
        "data": {
            "type": "computer",
            "attributes": {"serial": "Z1"},
            "relationships": {"owner": {"data": {"type": "person", "id": "99"}}},
        }
    }
    response = await post(client, "/computers", body)
    assert response.status_code == 404
    assert only_error(response)["code"] == "related_object_not_found"


async def test_http_exception_in_a_dependency_is_a_json_api_error(engine: AsyncEngine) -> None:
    """A host dependency on a JSON:API route, such as an authorization check, that raises the
    HTTPException of FastAPI."""
    await seed(engine)

    def deny() -> None:
        raise HTTPException(status_code=403, detail="You cannot list people.")

    class Deny(PydanticModel):
        denied: None = Depends(deny)

    session = session_dependency(engine)
    view = view_with(
        session,
        lambda view, dto: {"session": dto.session},
        GET_LIST=OperationConfig(dependencies=Deny),
    )
    app = build_app(view)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        denied = await http.get("/people")
        allowed = await http.get("/people/1")
    assert denied.status_code == 403
    error = only_error(denied)
    assert error["code"] == "forbidden"
    assert error["detail"] == "You cannot list people."
    assert allowed.status_code == 200


class Item(PydanticModel):
    size: int


async def test_other_routes_keep_the_errors_of_fastapi(app: FastAPI) -> None:
    @app.post("/plain")
    async def plain(item: Item) -> dict[str, int]:
        return {"size": item.size}

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        bad = await http.post("/plain", json={"size": "big"})
        good = await http.post("/plain", json={"size": 2})
    assert bad.status_code == 422
    assert bad.headers["content-type"] == "application/json"
    assert bad.json()["detail"][0]["loc"] == ["body", "size"]
    assert good.headers["content-type"] == "application/json"
