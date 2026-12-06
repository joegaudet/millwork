"""The application builder: fastapi-jsonapi's builder, set up for WarpDrive."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from typing import Any

from fastapi import APIRouter, FastAPI
from fastapi.routing import APIRoute
from fastapi_jsonapi.api.application_builder import ApplicationBuilder as _LibraryBuilder
from fastapi_jsonapi.views import ViewBase
from pydantic import BaseModel, create_model, model_validator

from millwork_fastapi.errors import jsonapi_exception_handler
from millwork_fastapi.routing import JsonApiRoute
from millwork_fastapi.schemas import patch_schema


class ApplicationBuilder(_LibraryBuilder):
    """The ``ApplicationBuilder`` of fastapi-jsonapi, with the changes that WarpDrive needs.

    - The errors of fastapi-jsonapi are JSON:API error documents (``setup_errors``).
    - Each route that it adds is a ``JsonApiRoute``: the media type is
      ``application/vnd.api+json``, and a validation error is a 422 JSON:API error document.
      The other routes of the app do not change.
    - ``add_resource`` gives an all-optional PATCH schema (``patch_schema``) when you do not
      give ``schema_in_patch``.
    - The paths have no ending slash by default, the same as the URLs of the WarpDrive request
      builders (``/people/1``, not ``/people/1/``).
    """

    def __init__(
        self,
        app: FastAPI,
        base_router: APIRouter | None = None,
        exception_handler: Callable[..., Any] | None = None,
        **base_router_include_kwargs: Any,
    ) -> None:
        super().__init__(
            app,
            base_router=base_router,
            exception_handler=exception_handler or jsonapi_exception_handler,
            **base_router_include_kwargs,
        )

    def add_resource(
        self,
        path: str,
        tags: Iterable[str],
        resource_type: str,
        view: type[ViewBase],
        model: type[Any],
        schema: type[BaseModel],
        router: APIRouter | None = None,
        schema_in_post: type[BaseModel] | None = None,
        schema_in_patch: type[BaseModel] | None = None,
        pagination_default_size: int | None = 25,
        pagination_default_number: int | None = 1,
        pagination_default_offset: int | None = None,
        pagination_default_limit: int | None = None,
        operations: Iterable[str] = (),
        ending_slash: bool = False,
        model_id_field_name: str = "id",
        include_router_kwargs: dict[str, Any] | None = None,
    ) -> None:
        """Add a resource. The arguments are those of fastapi-jsonapi's ``add_resource``, with
        two other defaults: ``schema_in_patch`` is ``patch_schema(schema)``, and
        ``ending_slash`` is ``False``."""
        super().add_resource(
            path=path,
            tags=tags,
            resource_type=resource_type,
            view=view,
            model=model,
            schema=schema,
            router=router,
            schema_in_post=schema_in_post,
            schema_in_patch=schema_in_patch or patch_schema(schema),
            pagination_default_size=pagination_default_size,
            pagination_default_number=pagination_default_number,
            pagination_default_offset=pagination_default_offset,
            pagination_default_limit=pagination_default_limit,
            operations=operations,
            ending_slash=ending_slash,
            model_id_field_name=model_id_field_name,
            include_router_kwargs=include_router_kwargs,
        )
        data = self._resource_data[resource_type]
        data.schema_in_post_data = warp_drive_body(data.schema_in_post_data)
        data.schema_in_patch_data = warp_drive_body(data.schema_in_patch_data)

    def initialize(self) -> FastAPI:
        """Add the routes to the app, each one as a ``JsonApiRoute``."""
        routers: dict[int, APIRouter] = {id(self._base_router): self._base_router}
        for router in self._routers.values():
            routers[id(router)] = router
        before = {key: router.route_class for key, router in routers.items()}
        for key, router in routers.items():
            router.route_class = _jsonapi_route_class(before[key])
        try:
            app: FastAPI = super().initialize()
        finally:
            for key, router in routers.items():
                router.route_class = before[key]
        return app


def warp_drive_body(schema: type[BaseModel]) -> type[BaseModel]:
    """The ``data`` schema of a POST or PATCH body, made to accept what WarpDrive sends.

    - ``serializeResources`` sends ``"id": null`` (and ``lid``) for a new record. fastapi-jsonapi
      refuses a null id, so the null id is taken away. ``lid`` is ignored.
    - ``serializePatch`` sends no ``attributes`` when only relationships changed. fastapi-jsonapi
      needs the member, so it gets ``{}``.
    """

    def _warp_drive_shape(cls: type[BaseModel], data: Any) -> Any:
        if isinstance(data, dict):
            data = dict(data)
            if "id" in data and data["id"] is None:
                del data["id"]
            data.setdefault("attributes", {})
        return data

    validator: Any = model_validator(mode="before")(classmethod(_warp_drive_shape))  # type: ignore[arg-type]
    shaped: type[BaseModel] = create_model(
        schema.__name__,
        __base__=schema,
        __module__=schema.__module__,
        __validators__={"_warp_drive_shape": validator},
    )
    return shaped


def _jsonapi_route_class(route_class: type[APIRoute]) -> type[APIRoute]:
    """``JsonApiRoute``, or a mix of it and the route class that the router has."""
    if issubclass(route_class, JsonApiRoute):
        return route_class
    if route_class is APIRoute:
        return JsonApiRoute
    return type(f"JsonApi{route_class.__name__}", (JsonApiRoute, route_class), {})
