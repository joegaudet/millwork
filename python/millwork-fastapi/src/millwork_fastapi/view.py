"""The base view: attributes in JSON mode, pagination links, ``meta.total`` and checked sparse
fieldsets."""

from __future__ import annotations

from collections.abc import Container
from typing import Any

from fastapi import Request
from fastapi_jsonapi.data_typing import TypeSchema
from fastapi_jsonapi.exceptions import BadRequest, InvalidField
from fastapi_jsonapi.misc.sqla.generics.base import ViewBaseGeneric
from fastapi_jsonapi.querystring import QueryStringManager
from fastapi_jsonapi.storages.schemas_storage import schemas_storage

from millwork_fastapi.data_layer import DataLayer


class QueryString(QueryStringManager):
    """The query string of fastapi-jsonapi, with sparse fieldsets that follow JSON:API.

    - ``fields[TYPE]`` can name relationships. fastapi-jsonapi reads only attributes, so a
      relationship name is accepted and left out of the attribute list.
    - An unknown type or field is a 400 error with ``source.parameter: "fields[TYPE]"``.
    """

    @property
    def fields(self) -> dict[str, set[str]]:
        result: dict[str, set[str]] = {}
        for resource_type, names in self._get_multiple_key_values("fields").items():
            parameter = f"fields[{resource_type}]"
            if not schemas_storage.has_resource(resource_type):
                raise BadRequest(
                    detail=f"Unknown resource type {resource_type!r}.",
                    parameter=parameter,
                    title="Invalid fields querystring parameter.",
                )
            schema = schemas_storage.get_attrs_schema(resource_type, "get")
            attributes: Container[str] = schema.model_fields if schema is not None else ()
            relationships = schemas_storage.get_relationships_info(resource_type, "get")
            wanted: set[str] = set()
            for name in names:
                if name == "" or name in relationships:
                    continue
                if name not in attributes:
                    raise InvalidField(
                        detail=f"Resource type {resource_type!r} has no field {name!r}.",
                        parameter=parameter,
                    )
                wanted.add(name)
            # An empty string means "no attributes" to fastapi-jsonapi.
            result[resource_type] = wanted or {""}
        return result


class View(ViewBaseGeneric):
    """The base view for a JSON:API resource. Subclass it, and give the data layer its
    arguments with ``operation_dependencies``.

    It uses ``DataLayer``. Each attribute is in the JSON mode of Pydantic: a ``Decimal`` is a
    string, not a float (see ``_prepare_item_data``). A list response also has:

    - ``links``: ``self``, ``first``, ``prev``, ``next`` and ``last``. Each link keeps the other
      query parameters of the request. ``prev`` and ``next`` are ``null`` at the ends.
    - ``meta.total``: the number of resources in the whole filtered collection. ``meta.count``
      is the same number, and ``meta.totalPages`` is the number of pages.

    A detail response has no ``"meta": null``.
    """

    data_layer_cls = DataLayer

    def __init__(self, *, request: Request, **kwargs: Any) -> None:
        super().__init__(request=request, **kwargs)
        self.query_params = QueryString(request=request)

    @classmethod
    def _prepare_item_data(
        cls,
        db_item: Any,
        resource_type: str,
        include_fields: dict[str, dict[str, type[TypeSchema]]] | None = None,
    ) -> dict[str, Any]:
        """The resource object of ``db_item``, with each attribute in the JSON mode of Pydantic.

        fastapi-jsonapi dumps the attributes in Python mode, and FastAPI's ``jsonable_encoder``
        then writes a ``Decimal`` as a float: ``Decimal("0.10")`` became ``0.1``, and a long
        decimal lost digits. In JSON mode Pydantic writes it as the string ``"0.10"``, and the
        serializer of a field (such as ``DecimalString``) runs. The detail, the list, the
        included resources and the sparse fieldsets all come here.
        """
        field_schemas = (include_fields or {}).get(resource_type)
        if not field_schemas:
            # The same as fastapi-jsonapi, with mode="json".
            attributes: Any = schemas_storage.get_attrs_schema(resource_type, operation_type="get")
            data_schema: Any = schemas_storage.get_data_schema(resource_type, operation_type="get")
            data = data_schema(id=f"{db_item.id}", attributes=attributes.model_validate(db_item))
            item: dict[str, Any] = data.model_dump(mode="json")
            return item
        # Sparse fieldsets: fastapi-jsonapi gives the validated Python value of each field.
        item = super()._prepare_item_data(db_item, resource_type, include_fields)
        item["attributes"] = {
            name: field_schemas[name].model_construct(**{name: value}).model_dump(mode="json")[name]
            for name, value in item["attributes"].items()
        }
        return item

    def _build_detail_response(self, db_item: Any) -> dict[str, Any]:
        response: dict[str, Any] = super()._build_detail_response(db_item)
        if response.get("meta") is None:
            response.pop("meta", None)
        return response

    def _build_list_response(
        self, items_from_db: list[Any], count: int, total_pages: int
    ) -> dict[str, Any]:
        response: dict[str, Any] = super()._build_list_response(items_from_db, count, total_pages)
        meta = response.get("meta")
        if not isinstance(meta, dict):
            meta = response["meta"] = {}
        if count >= 0:
            meta["total"] = count
        response["links"] = self.pagination_links(len(items_from_db), count, total_pages)
        return response

    def pagination_links(self, page_length: int, count: int, total_pages: int) -> dict[str, Any]:
        """The ``links`` of a list response. ``count`` is -1 when the count is off."""
        url = self.request.url
        links: dict[str, Any] = {"self": str(url)}
        pagination = self.query_params.pagination
        size = pagination.size
        if not size:
            return links
        number = max(pagination.number, 1)

        def page(n: int) -> str:
            return str(url.include_query_params(**{"page[number]": n, "page[size]": size}))

        links["first"] = page(1)
        if count >= 0:
            last = max(total_pages, 1)
            links["last"] = page(last)
            links["next"] = page(number + 1) if number < last else None
        else:
            # With no count, a full page may have a next page.
            links["next"] = page(number + 1) if page_length >= size else None
        links["prev"] = page(number - 1) if number > 1 else None
        return links
