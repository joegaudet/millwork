"""The SQLAlchemy data layer, with the count of the whole collection and checked sort fields."""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any, Literal

from fastapi_jsonapi.data_layers.sqla.base_model import BaseSQLA
from fastapi_jsonapi.data_layers.sqla.orm import SqlalchemyDataLayer
from fastapi_jsonapi.exceptions import InvalidSort
from fastapi_jsonapi.querystring import QueryStringManager
from fastapi_jsonapi.schema import (
    BaseJSONAPIItemInSchema,
    get_relationship_fields_names,
    get_schema_from_field_annotation,
)
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.inspection import inspect
from sqlalchemy.sql import Select


class _CollectionSQLA(BaseSQLA):
    """``BaseSQLA`` that counts the whole filtered collection.

    ``SqlalchemyDataLayer.get_collection`` gives the statement of the page to ``count``. So
    ``meta.count`` and ``totalPages`` described the page, not the collection. This ``count``
    takes away the limit, the offset and the order first. The filters and the base query stay.
    """

    @classmethod
    async def count(cls, session: AsyncSession, stmt: Select[Any]) -> int:
        whole = stmt.limit(None).offset(None).order_by(None)
        return await super().count(session=session, stmt=whole)


class DataLayer(SqlalchemyDataLayer):
    """The SQLAlchemy data layer of fastapi-jsonapi, with three fixes.

    - ``get_collection`` counts the whole filtered collection, not the page.
    - An unknown ``sort`` field is a 400 error with ``source.parameter: "sort"``, not a 500.
    - A PATCH can change a relationship without ``?include=<name>``.

    It takes the same arguments as ``SqlalchemyDataLayer``. Give them from the
    ``prepare_data_layer_kwargs`` handler of an ``OperationConfig``: ``session`` (required),
    and ``query``, a ``Select`` that each request starts from (for example, one that an
    authorization filter limits).
    """

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._base_sql = _CollectionSQLA()

    async def apply_relationships(
        self,
        obj: Any,
        data_create: BaseJSONAPIItemInSchema,
        action_trigger: Literal["create", "update"],
    ) -> tuple[dict[str, Any], dict[str, list[Any]]]:
        """Load each relationship of the body first, then set it.

        fastapi-jsonapi reads the relationship of the stored object. With an async session that
        lazy load fails, so a PATCH of ``relationships.owner.data`` needed ``?include=owner``.
        WarpDrive does not send that.
        """
        relationships: Iterable[tuple[str, Any]] = data_create.relationships or ()
        names = [name for name, value in relationships if value is not None]
        state = inspect(obj)
        unloaded = [name for name in names if name in state.unloaded]
        if unloaded and state.persistent:
            await self.session.refresh(obj, attribute_names=unloaded)
        return await super().apply_relationships(obj, data_create, action_trigger)

    async def before_get_collection(
        self, qs: QueryStringManager, view_kwargs: dict[str, Any]
    ) -> None:
        check_sort(qs, self.schema, self.model)
        await super().before_get_collection(qs, view_kwargs)


def check_sort(qs: QueryStringManager, schema: type[BaseModel], model: type[Any]) -> None:
    """Raise ``InvalidSort`` (400) for a ``sort`` field that the resource does not have.

    A field is an attribute of the schema and of the model. A dotted field (``owner.name``)
    follows the relationships of the schemas first.
    """
    for item in qs.sorts:
        field: str = item["field"]
        *path, name = field.split(".")
        current_schema, current_model = schema, model
        for step in path:
            if step not in get_relationship_fields_names(current_schema):
                raise InvalidSort(detail=f"Unknown sort field {field!r}: no relationship {step!r}.")
            info = current_schema.model_fields[step]
            related: type[BaseModel] | None = get_schema_from_field_annotation(info)
            relationship = inspect(current_model).relationships.get(step)
            if related is None or relationship is None:
                raise InvalidSort(detail=f"Unknown sort field {field!r}: no relationship {step!r}.")
            current_schema, current_model = related, relationship.mapper.class_
        if (
            name not in current_schema.model_fields
            or name in get_relationship_fields_names(current_schema)
            or name not in inspect(current_model).all_orm_descriptors
        ):
            raise InvalidSort(detail=f"Unknown sort field {field!r}.")
