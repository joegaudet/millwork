"""JSON:API error documents.

Every error of a JSON:API route has the same shape:

```json
{"status": "422", "code": "missing", "title": "Invalid attribute",
 "detail": "Field required", "source": {"pointer": "/data/attributes/name"}}
```

``status`` is a string. ``source`` has ``pointer`` (a JSON Pointer into the request document),
``parameter`` (a query parameter) or ``header``.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping, Sequence
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi_jsonapi.exceptions import HTTPException as JsonApiHTTPException
from fastapi_jsonapi.exceptions import InvalidFilters
from starlette.exceptions import HTTPException as StarletteHTTPException

#: The JSON:API media type.
JSONAPI_MEDIA_TYPE = "application/vnd.api+json"

ErrorObject = dict[str, Any]


class JsonApiResponse(JSONResponse):
    """A JSON response with the JSON:API media type."""

    media_type = JSONAPI_MEDIA_TYPE


def error_object(
    status: int,
    *,
    code: str | None = None,
    title: str | None = None,
    detail: str | None = None,
    pointer: str | None = None,
    parameter: str | None = None,
    header: str | None = None,
    meta: Mapping[str, Any] | None = None,
) -> ErrorObject:
    """One JSON:API error object. ``code`` and ``title`` come from ``status`` when not given."""
    phrase = _phrase(status)
    error: ErrorObject = {
        "status": str(status),
        "code": code or _snake(phrase),
        "title": title or phrase,
    }
    if detail:
        error["detail"] = detail
    if pointer is not None:
        error["source"] = {"pointer": pointer}
    elif parameter is not None:
        error["source"] = {"parameter": parameter}
    elif header is not None:
        error["source"] = {"header": header}
    if meta:
        error["meta"] = dict(meta)
    return error


def error_response(
    status: int, errors: Sequence[ErrorObject], headers: Mapping[str, str] | None = None
) -> JsonApiResponse:
    """A JSON:API error document, with the JSON:API media type."""
    return JsonApiResponse(
        {"errors": list(errors), "jsonapi": {"version": "1.0"}},
        status_code=status,
        headers=dict(headers) if headers else None,
    )


async def jsonapi_exception_handler(request: Request, exc: Exception) -> JsonApiResponse:
    """The handler for the ``HTTPException`` of fastapi-jsonapi (``BadRequest`` and the others).

    fastapi-jsonapi writes ``status_code`` (an integer) and, for "not found", puts the source in
    ``meta``. This handler writes ``status`` (a string) and ``source``, as JSON:API needs.
    """
    if not isinstance(exc, JsonApiHTTPException):  # pragma: no cover - the app only routes these
        raise exc
    return error_response(exc.status_code, library_errors(exc), exc.headers)


def setup_errors(app: FastAPI) -> None:
    """Send the errors of fastapi-jsonapi as JSON:API error documents.

    The handler catches only the ``HTTPException`` class of fastapi-jsonapi and its subclasses.
    The other routes of the app keep their own errors. ``ApplicationBuilder`` calls this for you;
    call it yourself when you raise those exceptions (``BadRequest``, ``Forbidden``) from code
    that the builder did not add.
    """
    app.add_exception_handler(JsonApiHTTPException, jsonapi_exception_handler)


def library_errors(exc: JsonApiHTTPException) -> list[ErrorObject]:
    """The error objects of a fastapi-jsonapi exception, in the JSON:API shape."""
    code = _library_code(exc)
    raw_errors = exc.detail.get("errors") if isinstance(exc.detail, dict) else None
    if not isinstance(raw_errors, list) or not raw_errors:
        return [error_object(exc.status_code, code=code, detail=_text(exc.detail))]
    return [_from_library_dict(raw, exc, code) for raw in raw_errors if isinstance(raw, dict)]


def http_errors(exc: StarletteHTTPException) -> list[ErrorObject]:
    """The error object of a Starlette or FastAPI ``HTTPException``."""
    detail: str | None = exc.detail if isinstance(exc.detail, str) else None
    if detail == _phrase(exc.status_code):
        detail = None
    return [error_object(exc.status_code, detail=detail)]


def validation_errors(exc: RequestValidationError) -> tuple[int, list[ErrorObject]]:
    """The status and the error objects of a FastAPI validation error.

    A body error gets ``source.pointer``: ``/data/attributes/<name>``,
    ``/data/relationships/<name>``, ``/data/id`` or ``/data/type``. A query error gets
    ``source.parameter``. A body that is not JSON gives one 400 error.
    """
    raw_errors: Iterable[Mapping[str, Any]] = exc.errors()
    errors: list[ErrorObject] = []
    for raw in raw_errors:
        kind = str(raw.get("type", "invalid"))
        message = str(raw.get("msg", "")) or None
        loc = [part for part in raw.get("loc", ()) if isinstance(part, str | int)]
        if kind == "json_invalid":
            return 400, [
                error_object(400, code="invalid_json", title="Invalid JSON", detail=message)
            ]
        where, path = (loc[0], loc[1:]) if loc else ("body", [])
        if where == "body":
            pointer, title = _body_pointer(path)
            errors.append(
                error_object(422, code=kind, title=title, detail=message, pointer=pointer)
            )
        elif where == "query" and path:
            errors.append(
                error_object(
                    422,
                    code=kind,
                    title="Invalid query parameter",
                    detail=message,
                    parameter=str(path[0]),
                )
            )
        elif where == "header" and path:
            errors.append(
                error_object(
                    422, code=kind, title="Invalid header", detail=message, header=str(path[0])
                )
            )
        else:
            name = ".".join(str(part) for part in loc)
            errors.append(
                error_object(422, code=kind, title="Invalid request", detail=f"{name}: {message}")
            )
    return 422, errors


def _body_pointer(path: Sequence[str | int]) -> tuple[str, str]:
    """The JSON Pointer of a body error, and its title."""
    if len(path) >= 3 and path[0] == "data" and path[1] == "relationships":
        # WarpDrive keys the error by the name after /data/relationships/.
        return f"/data/relationships/{_escape(path[2])}", "Invalid relationship"
    if len(path) >= 2 and path[0] == "data" and path[1] == "attributes":
        title = "Invalid attribute" if len(path) > 2 else "Invalid attributes"
        return _pointer(path), title
    if len(path) >= 2 and path[0] == "data" and path[1] in ("id", "type"):
        return _pointer(path[:2]), f"Invalid {path[1]}"
    return _pointer(path), "Invalid document"


def _pointer(path: Sequence[str | int]) -> str:
    return "".join(f"/{_escape(part)}" for part in path)


def _escape(part: str | int) -> str:
    """One token of a JSON Pointer (RFC 6901)."""
    return str(part).replace("~", "~0").replace("/", "~1")


def _from_library_dict(raw: Mapping[str, Any], exc: JsonApiHTTPException, code: str) -> ErrorObject:
    status = _int(raw.get("status_code"), exc.status_code)
    source = raw.get("source")
    meta = raw.get("meta")
    # ObjectNotFound writes its source in "meta".
    if source is None and isinstance(meta, dict) and set(meta) <= {"pointer", "parameter"}:
        source, meta = meta, None
    detail = raw.get("detail")
    extra: dict[str, Any] = dict(meta) if isinstance(meta, dict) else {}
    if detail and not isinstance(detail, str):
        extra["detail"] = detail
    pointer = parameter = None
    if isinstance(source, dict):
        pointer = source.get("pointer") or None
        parameter = source.get("parameter") or None
    if parameter == InvalidFilters.parameter:
        parameter = "filter"
    return error_object(
        status,
        code=code,
        title=_text(raw.get("title")),
        detail=detail if isinstance(detail, str) else None,
        pointer=pointer,
        parameter=parameter,
        meta=extra,
    )


def _library_code(exc: JsonApiHTTPException) -> str:
    name = type(exc).__name__
    if type(exc) is JsonApiHTTPException:
        return _snake(_phrase(exc.status_code))
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", name).lower()


def _phrase(status: int) -> str:
    try:
        return HTTPStatus(status).phrase
    except ValueError:
        return "Error"


def _snake(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def _text(value: object) -> str | None:
    return value if isinstance(value, str) and value else None


def _int(value: object, default: int) -> int:
    return value if isinstance(value, int) else default
