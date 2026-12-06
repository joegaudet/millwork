"""A guard on fastapi-jsonapi: this package changes parts of it that are not public.

Each entry is a function of fastapi-jsonapi 3.0.0 that a hook of millwork_fastapi depends on,
and a hash of its source. When a new fastapi-jsonapi changes one of them, this test fails.
Then read the change, fix the hook (the comment says which), run the tests, and write the new
hash here.
"""

from __future__ import annotations

import hashlib
import inspect
from collections.abc import Callable
from typing import Any

from millwork_fastapi import _compat

# isort: split

import fastapi_jsonapi
import pytest
from fastapi_jsonapi.api.application_builder import ApplicationBuilder
from fastapi_jsonapi.api.endpoint_builder import EndpointsBuilder
from fastapi_jsonapi.data_layers.sqla.base_model import BaseSQLA
from fastapi_jsonapi.data_layers.sqla.orm import SqlalchemyDataLayer
from fastapi_jsonapi.exceptions.json_api import HTTPException, ObjectNotFound
from fastapi_jsonapi.querystring import QueryStringManager
from fastapi_jsonapi.schema_builder import SchemaBuilder
from fastapi_jsonapi.views.view_base import ViewBase

# (function, hash of its source, the hook that depends on it)
UPSTREAM: dict[str, tuple[Callable[..., Any], str, str]] = {
    "ApplicationBuilder.__init__": (
        ApplicationBuilder.__init__,
        "8d1cecc5abd0e571",
        "builder.ApplicationBuilder: exception_handler, _base_router, _routers",
    ),
    "ApplicationBuilder.add_resource": (
        ApplicationBuilder.add_resource,
        "9eeb4149013e425c",
        "builder.ApplicationBuilder.add_resource: schema_in_patch, ending_slash, _resource_data",
    ),
    "ApplicationBuilder.initialize": (
        ApplicationBuilder.initialize,
        "403ec545d154541f",
        "builder.ApplicationBuilder.initialize: routes come from router.add_api_route",
    ),
    "EndpointsBuilder.create_post_fastapi_endpoint": (
        EndpointsBuilder.create_post_fastapi_endpoint,
        "001b70eaf5482384",
        "builder.warp_drive_body: the POST body is ResourceData.schema_in_post_data",
    ),
    "EndpointsBuilder.create_update_fastapi_endpoint": (
        EndpointsBuilder.create_update_fastapi_endpoint,
        "d88308fc61dcdc2e",
        "builder.warp_drive_body: the PATCH body is ResourceData.schema_in_patch_data",
    ),
    "BaseSQLA.count": (
        BaseSQLA.count,
        "2967f97873465864",
        "data_layer._CollectionSQLA.count",
    ),
    "SqlalchemyDataLayer.__init__": (
        SqlalchemyDataLayer.__init__,
        "241dc9a5c9a9b86c",
        "data_layer.DataLayer.__init__: self._base_sql",
    ),
    "SqlalchemyDataLayer.get_collection": (
        SqlalchemyDataLayer.get_collection,
        "f937978cdb1a2260",
        "data_layer: count() gets the page; before_get_collection runs first",
    ),
    "SqlalchemyDataLayer.apply_relationships": (
        SqlalchemyDataLayer.apply_relationships,
        "a97f27649b95c458",
        "data_layer.DataLayer.apply_relationships",
    ),
    "SqlalchemyDataLayer.update_object": (
        SqlalchemyDataLayer.update_object,
        "1b7688e940d2c804",
        "schemas.patch_schema: the PATCH attributes are read with exclude_unset=True",
    ),
    "HTTPException.__init__": (
        HTTPException.__init__,
        "562dde8cb3a58e17",
        "errors.library_errors: detail is {'errors': [...]}",
    ),
    "HTTPException.as_dict": (
        vars(HTTPException)["as_dict"].fget,
        "7e62b665362a4ec4",
        "errors._from_library_dict",
    ),
    "ObjectNotFound.as_dict": (
        vars(ObjectNotFound)["as_dict"].fget,
        "f6851dcf93b01435",
        "errors._from_library_dict: the source is in meta",
    ),
    "QueryStringManager.fields": (
        vars(QueryStringManager)["fields"].fget,
        "aead991cdc04688e",
        "view.QueryString.fields",
    ),
    "QueryStringManager.pagination": (
        vars(QueryStringManager)["pagination"].func,
        "48f7fab4a54ce917",
        "view.View.pagination_links: page[number] and page[size]",
    ),
    "SchemaBuilder.get_info_from_schema_for_building": (
        SchemaBuilder.get_info_from_schema_for_building,
        "c0b74004c299468f",
        "schemas.patch_schema: attributes take the annotation and the default of each field",
    ),
    "SchemaBuilder._annotation_with_validators": (
        _compat.ORIGINAL_ANNOTATION_WITH_VALIDATORS.__func__,
        "4920ce08b1974e30",
        "_compat.annotation_with_validators",
    ),
    "ViewBase.__init__": (
        ViewBase.__init__,
        "ea42f3337ff6fa74",
        "view.View.__init__: self.query_params",
    ),
    "ViewBase._build_detail_response": (
        ViewBase._build_detail_response,
        "1e010d20ccbe8212",
        "view.View._build_detail_response",
    ),
    "ViewBase._build_list_response": (
        ViewBase._build_list_response,
        "f6853b988121a68b",
        "view.View._build_list_response",
    ),
    "ViewBase._prepare_item_data": (
        vars(ViewBase)["_prepare_item_data"].__func__,
        "cd48bf28adfb7fd7",
        "view.View._prepare_item_data: copies the first branch with mode='json'",
    ),
}


def test_the_version_is_in_the_supported_range() -> None:
    assert fastapi_jsonapi.__version__.startswith("3.0.")


@pytest.mark.parametrize("name", sorted(UPSTREAM))
def test_the_upstream_code_did_not_change(name: str) -> None:
    function, expected, hook = UPSTREAM[name]
    found = hashlib.sha256(inspect.getsource(function).encode()).hexdigest()[:16]
    assert found == expected, (
        f"fastapi-jsonapi {fastapi_jsonapi.__version__} changed {name}. "
        f"Check the hook in millwork_fastapi ({hook}), then write the new hash {found!r} here."
    )
