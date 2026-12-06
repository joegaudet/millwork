"""The route class of the JSON:API routes.

``ApplicationBuilder`` adds each of its routes with this class. A host can use it for its own
JSON:API routes too: ``APIRouter(route_class=JsonApiRoute)``. The other routes of the app do not
change.
"""

from __future__ import annotations

from collections.abc import Callable, Coroutine
from typing import Any

from fastapi import Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from fastapi_jsonapi.exceptions import HTTPException as JsonApiHTTPException
from starlette.exceptions import HTTPException as StarletteHTTPException

from millwork_fastapi.errors import (
    JSONAPI_MEDIA_TYPE,
    error_response,
    http_errors,
    validation_errors,
)

Handler = Callable[[Request], Coroutine[Any, Any, Response]]


class JsonApiRoute(APIRoute):
    """A route that speaks JSON:API.

    - The response has the ``application/vnd.api+json`` media type.
    - A validation error is a 422 JSON:API error document with ``source.pointer`` or
      ``source.parameter``, not the ``{"detail": [...]}`` of FastAPI.
    - An ``HTTPException`` of FastAPI or Starlette is a JSON:API error document too. The
      exceptions of fastapi-jsonapi go to the handler of the app (see ``setup_errors``).
    """

    def get_route_handler(self) -> Handler:
        handler = super().get_route_handler()

        async def jsonapi_route_handler(request: Request) -> Response:
            try:
                response = await handler(request)
            except RequestValidationError as exc:
                status, errors = validation_errors(exc)
                return error_response(status, errors)
            except JsonApiHTTPException:
                raise
            except StarletteHTTPException as exc:
                return error_response(exc.status_code, http_errors(exc), exc.headers)
            set_jsonapi_media_type(response)
            return response

        return jsonapi_route_handler


def set_jsonapi_media_type(response: Response) -> None:
    """Change ``application/json`` to the JSON:API media type. A 204 has no content type."""
    if response.status_code == 204:
        if "content-type" in response.headers:
            del response.headers["content-type"]
        return
    content_type = response.headers.get("content-type", "")
    if content_type.split(";")[0].strip() == "application/json":
        response.headers["content-type"] = JSONAPI_MEDIA_TYPE
