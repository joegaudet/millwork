"""Two shims that fastapi-jsonapi 3.0 needs on new versions of Pydantic and Python.

1. fastapi-jsonapi 3.0 imports ``is_none_type`` from ``pydantic._internal._typing_extra``.
   Pydantic 2.11 removed that name, so the import of ``fastapi_jsonapi`` fails. This module puts
   the function back, only when it is missing.
2. fastapi-jsonapi 3.0 calls ``Annotated.__class_getitem__`` for a schema field that has a
   Pydantic validator (``AfterValidator`` and the others). Python 3.13 removed that method, so
   the build of such a schema fails. This module replaces the method of fastapi-jsonapi that
   makes the call, only when ``Annotated`` has no ``__class_getitem__``.

``millwork_fastapi/__init__.py`` imports this module first, before anything else imports
``fastapi_jsonapi``.
"""

from typing import Annotated, Any, Literal

import pydantic._internal._typing_extra as _typing_extra
import typing_extensions
from pydantic import AfterValidator, BeforeValidator, PlainValidator, WrapValidator
from pydantic.fields import FieldInfo

#: The values that mean "None" in a type, the same as in Pydantic 2.10.
NONE_TYPES: tuple[Any, ...] = (None, type(None), Literal[None], typing_extensions.Literal[None])


def is_none_type(tp: Any) -> bool:
    """True when ``tp`` is ``None``, ``NoneType`` or ``Literal[None]``."""
    return tp in NONE_TYPES


#: True when this module added ``is_none_type``. False on Pydantic 2.10 and older.
PATCHED = not hasattr(_typing_extra, "is_none_type")

if PATCHED:
    _typing_extra.is_none_type = is_none_type  # type: ignore[attr-defined]

# isort: split

from fastapi_jsonapi.schema_builder import SchemaBuilder  # noqa: E402  # after the patch above

_VALIDATORS = (AfterValidator, BeforeValidator, WrapValidator, PlainValidator)

#: The method of fastapi-jsonapi, before this module replaces it.
ORIGINAL_ANNOTATION_WITH_VALIDATORS: Any = vars(SchemaBuilder)["_annotation_with_validators"]


def annotation_with_validators(cls: type[SchemaBuilder], field: FieldInfo) -> Any:
    """The annotation of ``field`` with its Pydantic validators, as fastapi-jsonapi 3.0 makes it,
    but with ``Annotated[...]``."""
    validators = [value for value in field.metadata if isinstance(value, _VALIDATORS)]
    if not validators:
        return field.annotation
    return Annotated[(field.annotation, *validators)]


#: True when this module replaced the method. True on Python 3.13 and newer.
ANNOTATED_PATCHED = not hasattr(Annotated, "__class_getitem__")

if ANNOTATED_PATCHED:
    SchemaBuilder._annotation_with_validators = classmethod(annotation_with_validators)  # type: ignore[method-assign, assignment]
