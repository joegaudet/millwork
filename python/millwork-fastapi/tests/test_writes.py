"""The writes, with the bodies that WarpDrive sends."""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Annotated, Any, ClassVar

from millwork_fastapi import (
    ApplicationBuilder,
    BaseModel,
    ClientCanSetId,
    Operation,
    OperationConfig,
    View,
)

# isort: split

import httpx
import pytest
from fastapi import Depends, FastAPI
from pydantic import ConfigDict
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from tests.conftest import JSONAPI

pytestmark = pytest.mark.anyio


async def send(client: httpx.AsyncClient, method: str, url: str, body: object) -> httpx.Response:
    return await client.request(method, url, json=body, headers={"content-type": JSONAPI})


async def person(client: httpx.AsyncClient, id_: str) -> dict[str, Any]:
    response = await client.get(f"/people/{id_}", params={"include": "computers"})
    data: dict[str, Any] = response.json()["data"]
    return data


async def test_create_with_the_body_of_warp_drive(client: httpx.AsyncClient) -> None:
    """``serializeResources`` sends ``"id": null``, ``lid`` and every attribute."""
    body: dict[str, Any] = {
        "data": {
            "type": "person",
            "id": None,
            "lid": "@lid:person-1",
            "attributes": {"name": "Dee", "age": None},
            "relationships": {"computers": {"data": []}},
        }
    }
    response = await send(client, "POST", "/people", body)
    assert response.status_code == 201
    assert response.headers["content-type"] == JSONAPI
    data = response.json()["data"]
    assert data["id"] == "4"
    assert data["type"] == "person"
    assert data["attributes"] == {"name": "Dee", "age": None}
    assert (await person(client, "4"))["attributes"] == {"name": "Dee", "age": None}


async def test_create_with_a_relationship(client: httpx.AsyncClient) -> None:
    body = {
        "data": {
            "type": "computer",
            "attributes": {"serial": "Z1"},
            "relationships": {"owner": {"data": {"type": "person", "id": "3"}}},
        }
    }
    response = await send(client, "POST", "/computers", body)
    assert response.status_code == 201
    computers = (await person(client, "3"))["relationships"]["computers"]["data"]
    assert computers == [{"id": response.json()["data"]["id"], "type": "computer"}]


async def test_patch_changes_only_the_attributes_in_the_body(client: httpx.AsyncClient) -> None:
    body = {"data": {"type": "person", "id": "1", "attributes": {"age": 37}}}
    response = await send(client, "PATCH", "/people/1", body)
    assert response.status_code == 200
    assert response.headers["content-type"] == JSONAPI
    assert response.json()["data"]["attributes"] == {"name": "Ada", "age": 37}
    assert (await person(client, "1"))["attributes"] == {"name": "Ada", "age": 37}


async def test_patch_can_set_a_nullable_attribute_to_null(client: httpx.AsyncClient) -> None:
    body = {"data": {"type": "person", "id": "1", "attributes": {"age": None}}}
    response = await send(client, "PATCH", "/people/1", body)
    assert response.status_code == 200
    assert (await person(client, "1"))["attributes"] == {"name": "Ada", "age": None}


async def test_patch_cannot_set_a_required_attribute_to_null(client: httpx.AsyncClient) -> None:
    body = {"data": {"type": "person", "id": "1", "attributes": {"name": None}}}
    response = await send(client, "PATCH", "/people/1", body)
    assert response.status_code == 422
    [error] = response.json()["errors"]
    assert error["source"] == {"pointer": "/data/attributes/name"}
    assert (await person(client, "1"))["attributes"]["name"] == "Ada"


async def test_patch_runs_the_validators(client: httpx.AsyncClient) -> None:
    body = {"data": {"type": "person", "id": "1", "attributes": {"age": -1}}}
    response = await send(client, "PATCH", "/people/1", body)
    assert response.status_code == 422
    [error] = response.json()["errors"]
    assert error["source"] == {"pointer": "/data/attributes/age"}


async def test_patch_of_a_to_one_relationship(client: httpx.AsyncClient) -> None:
    """``serializePatch`` sends no ``attributes`` when only a relationship changed."""
    body: dict[str, Any] = {
        "data": {
            "type": "computer",
            "id": "3",
            "relationships": {"owner": {"data": {"type": "person", "id": "3"}}},
        }
    }
    response = await send(client, "PATCH", "/computers/3", body)
    assert response.status_code == 200
    assert response.json()["data"]["attributes"] == {"serial": "Y1"}
    assert (await person(client, "3"))["relationships"]["computers"]["data"] == [
        {"id": "3", "type": "computer"}
    ]

    body["data"]["relationships"] = {"owner": {"data": None}}
    response = await send(client, "PATCH", "/computers/3", body)
    assert response.status_code == 200
    assert (await person(client, "3"))["relationships"]["computers"]["data"] == []


async def test_patch_of_a_to_many_relationship(client: httpx.AsyncClient) -> None:
    body = {
        "data": {
            "type": "person",
            "id": "2",
            "relationships": {"computers": {"data": [{"type": "computer", "id": "1"}]}},
        }
    }
    response = await send(client, "PATCH", "/people/2", body)
    assert response.status_code == 200
    assert (await person(client, "2"))["relationships"]["computers"]["data"] == [
        {"id": "1", "type": "computer"}
    ]
    assert (await person(client, "1"))["relationships"]["computers"]["data"] == [
        {"id": "2", "type": "computer"}
    ]


async def test_delete(client: httpx.AsyncClient) -> None:
    response = await client.delete("/computers/2")
    assert response.status_code == 204
    assert response.content == b""
    assert "content-type" not in response.headers
    assert (await client.get("/computers/2")).status_code == 404


class TagBase(DeclarativeBase):
    pass


class Tag(TagBase):
    __tablename__ = "tags"
    id: Mapped[str] = mapped_column(primary_key=True)
    label: Mapped[str]


class TagSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: Annotated[str, ClientCanSetId()]
    label: str


@pytest.fixture
async def tags(engine: AsyncEngine) -> AsyncIterator[httpx.AsyncClient]:
    """An app with a resource whose ids the client makes."""
    async with engine.begin() as connection:
        await connection.run_sync(TagBase.metadata.create_all)
    sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def get_session() -> AsyncIterator[AsyncSession]:
        async with sessions() as db:
            yield db

    class SessionDependency(BaseModel):
        model_config = ConfigDict(arbitrary_types_allowed=True)

        session: AsyncSession = Depends(get_session)

    class TagView(View):
        operation_dependencies: ClassVar[dict[Operation, OperationConfig]] = {
            Operation.ALL: OperationConfig(
                dependencies=SessionDependency,
                prepare_data_layer_kwargs=lambda view, dto: {"session": dto.session},
            )
        }

    app = FastAPI()
    builder = ApplicationBuilder(app)
    builder.add_resource(
        path="/tags", tags=["tags"], resource_type="tag", view=TagView, model=Tag, schema=TagSchema
    )
    builder.initialize()
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        yield http


async def test_create_with_a_client_id(tags: httpx.AsyncClient) -> None:
    body = {"data": {"type": "tag", "id": "red", "attributes": {"label": "Red"}}}
    response = await send(tags, "POST", "/tags", body)
    assert response.status_code == 201
    assert response.json()["data"]["id"] == "red"
    assert (await tags.get("/tags/red")).json()["data"]["attributes"] == {"label": "Red"}


async def test_patch_of_a_resource_with_client_ids(tags: httpx.AsyncClient) -> None:
    await send(
        tags, "POST", "/tags", {"data": {"type": "tag", "id": "a", "attributes": {"label": "A"}}}
    )
    body = {"data": {"type": "tag", "id": "a", "attributes": {"label": "B"}}}
    response = await send(tags, "PATCH", "/tags/a", body)
    assert response.status_code == 200
    assert response.json()["data"]["attributes"] == {"label": "B"}
