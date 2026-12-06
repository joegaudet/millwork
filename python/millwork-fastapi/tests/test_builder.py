"""The builder: JSON:API routes, the error handler, paths and OpenAPI."""

from __future__ import annotations

from typing import Any

from millwork_fastapi import JsonApiRoute

# isort: split

import httpx
import pytest
from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.routing import APIRoute
from sqlalchemy.ext.asyncio import AsyncEngine

from example.app import create_app
from tests.conftest import seed
from tests.support import build_app, session_dependency, view_with

pytestmark = pytest.mark.anyio


def all_routes(routes: list[Any]) -> list[Any]:
    """The routes, and the routes of each included router (FastAPI 0.120 and later keep the
    router; older versions copy its routes)."""
    found: list[Any] = []
    for route in routes:
        original = getattr(route, "original_router", None)
        found.extend(all_routes(original.routes) if original is not None else [route])
    return found


def builder_routes(app: FastAPI) -> list[APIRoute]:
    return [
        route
        for route in all_routes(app.routes)
        if isinstance(route, APIRoute) and route.path.startswith(("/people", "/computers"))
    ]


async def test_each_route_of_the_builder_is_a_json_api_route(engine: AsyncEngine) -> None:
    routes = builder_routes(create_app(engine))
    assert len(routes) >= 12
    assert all(isinstance(route, JsonApiRoute) for route in routes)


async def test_paths_have_no_ending_slash(engine: AsyncEngine) -> None:
    paths = {route.path for route in builder_routes(create_app(engine))}
    assert {"/people", "/people/{obj_id}", "/people/{obj_id}/relationships/computers"} <= paths


class TaggedRoute(APIRoute):
    """A host route class that adds a header."""

    def get_route_handler(self) -> Any:
        handler = super().get_route_handler()

        async def tagged(request: Request) -> Response:
            response: Response = await handler(request)
            response.headers["x-tagged"] = "yes"
            return response

        return tagged


async def test_a_router_keeps_its_own_route_class(engine: AsyncEngine) -> None:
    await seed(engine)
    router = APIRouter(route_class=TaggedRoute)
    view = view_with(session_dependency(engine), lambda view, dto: {"session": dto.session})
    app = build_app(view, base_router=router)
    assert router.route_class is TaggedRoute
    routes = builder_routes(app)
    assert all(
        isinstance(route, JsonApiRoute) and isinstance(route, TaggedRoute) for route in routes
    )

    @router.get("/later")
    async def later() -> dict[str, str]:
        return {}

    assert not isinstance(router.routes[-1], JsonApiRoute)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        response = await http.get("/people/1")
    assert response.headers["x-tagged"] == "yes"
    assert response.headers["content-type"] == "application/vnd.api+json"


async def test_a_custom_exception_handler(engine: AsyncEngine) -> None:
    await seed(engine)

    async def teapot(request: Request, exc: Exception) -> Response:
        return Response(status_code=418)

    view = view_with(session_dependency(engine), lambda view, dto: {"session": dto.session})
    app = build_app(view, exception_handler=teapot)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        response = await http.get("/people/99")
    assert response.status_code == 418


async def test_openapi(engine: AsyncEngine) -> None:
    document = create_app(engine).openapi()
    assert "/people" in document["paths"]
    assert "/people/{obj_id}" in document["paths"]
