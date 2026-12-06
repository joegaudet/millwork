"""JSON:API for WarpDrive from FastAPI.

A thin layer on fastapi-jsonapi 3.0. Import ``millwork_fastapi`` before ``fastapi_jsonapi``:
the first import puts back a Pydantic function that fastapi-jsonapi needs (see ``_compat``).
"""

from millwork_fastapi import _compat  # noqa: F401  # first: before anything imports fastapi_jsonapi

# isort: split

from fastapi_jsonapi.exceptions import BadRequest, Forbidden, HTTPException
from fastapi_jsonapi.schema_base import BaseModel
from fastapi_jsonapi.types_metadata import ClientCanSetId, RelationshipInfo
from fastapi_jsonapi.views import Operation, OperationConfig

from millwork_fastapi.builder import ApplicationBuilder
from millwork_fastapi.data_layer import DataLayer
from millwork_fastapi.errors import JSONAPI_MEDIA_TYPE, setup_errors
from millwork_fastapi.routing import JsonApiRoute
from millwork_fastapi.schemas import patch_schema
from millwork_fastapi.view import View

__all__ = [
    "JSONAPI_MEDIA_TYPE",
    "ApplicationBuilder",
    "BadRequest",
    "BaseModel",
    "ClientCanSetId",
    "DataLayer",
    "Forbidden",
    "HTTPException",
    "JsonApiRoute",
    "Operation",
    "OperationConfig",
    "RelationshipInfo",
    "View",
    "patch_schema",
    "setup_errors",
]
