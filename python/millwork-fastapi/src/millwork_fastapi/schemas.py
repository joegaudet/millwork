"""The schema for partial PATCH requests."""

from __future__ import annotations

from typing import Any, TypeVar

from pydantic import BaseModel, create_model
from pydantic.fields import FieldInfo

Schema = TypeVar("Schema", bound=BaseModel)

_PATCH_SCHEMAS: dict[type[BaseModel], type[BaseModel]] = {}


def patch_schema(schema: type[Schema]) -> type[Schema]:
    """A copy of ``schema`` in which no field is required.

    WarpDrive's ``updateRecord`` sends only the attributes that changed. fastapi-jsonapi reads
    the PATCH body with ``exclude_unset=True``, so a field that the client did not send does not
    change, and does not become ``null``.

    Each field keeps its type: the client can leave out ``name: str``, but it cannot send
    ``"name": null``. The default of a field that the client leaves out is ``None``, and
    Pydantic does not validate it.

    The copy is a subclass of ``schema``, so it keeps the validators, the config and the
    ``RelationshipInfo`` of each relationship. The same schema gives the same copy each time.
    A model validator runs on the patch too, and a field that the client did not send is
    ``None`` there.
    """
    cached = _PATCH_SCHEMAS.get(schema)
    if cached is not None:
        return cached  # type: ignore[return-value]
    fields: dict[str, Any] = {}
    for name, field in schema.model_fields.items():
        if name == "id":
            # The id of the resource is in /data/id, and fastapi-jsonapi reads it from there.
            continue
        optional = FieldInfo.merge_field_infos(
            field, default=None, default_factory=None, validate_default=False
        )
        fields[name] = (field.annotation, optional)
    name = schema.__name__.removesuffix("Schema") + "PatchSchema"
    patched = create_model(name, __base__=schema, __module__=schema.__module__, **fields)
    _PATCH_SCHEMAS[schema] = patched
    return patched
