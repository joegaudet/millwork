"""The base view: pagination links, ``meta.total`` and checked sparse fieldsets."""

from __future__ import annotations

from collections.abc import Container
from typing import Any

from fastapi import Request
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

    It uses ``DataLayer``. A list response also has:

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
