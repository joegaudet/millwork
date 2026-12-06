"""The two shims: fastapi-jsonapi 3.0 uses a function that Pydantic 2.11 removed, and a method
that Python 3.13 removed."""

from __future__ import annotations

import subprocess
import sys
from typing import Annotated, Literal, Optional, get_args

import pydantic
import pydantic._internal._typing_extra as typing_extra
from pydantic import AfterValidator, BaseModel, Field

from millwork_fastapi import _compat

# isort: split

from fastapi_jsonapi.schema_builder import SchemaBuilder

NEW_PYDANTIC = tuple(int(part) for part in pydantic.VERSION.split(".")[:2]) >= (2, 11)
NEW_PYTHON = sys.version_info >= (3, 13)


def run(code: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, check=False)


def test_the_shim_runs_only_when_the_function_is_missing() -> None:
    assert _compat.PATCHED is NEW_PYDANTIC
    found = getattr(typing_extra, "is_none_type")  # noqa: B009
    if NEW_PYDANTIC:
        assert found is _compat.is_none_type
    else:
        assert found is not _compat.is_none_type


def test_is_none_type() -> None:
    assert _compat.is_none_type(None)
    assert _compat.is_none_type(type(None))
    assert _compat.is_none_type(Literal[None])
    assert not _compat.is_none_type(int)
    assert not _compat.is_none_type(Optional[int])  # noqa: UP045
    assert not _compat.is_none_type(Literal["a"])


def test_millwork_fastapi_first_makes_fastapi_jsonapi_import() -> None:
    result = run("import millwork_fastapi, fastapi_jsonapi; print(fastapi_jsonapi.__version__)")
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip().startswith("3.0.")


def test_fastapi_jsonapi_alone_needs_the_shim_on_new_pydantic() -> None:
    """When this fails, fastapi-jsonapi works on the newest Pydantic by itself: the shim can go."""
    result = run("import fastapi_jsonapi")
    if NEW_PYDANTIC:
        assert result.returncode != 0
        assert "is_none_type" in result.stderr
    else:
        assert result.returncode == 0, result.stderr


def _upper(value: str) -> str:
    return value.upper()


class Shout(BaseModel):
    text: Annotated[str, AfterValidator(_upper), Field(min_length=1)]
    plain: int


def test_the_annotated_shim_runs_only_on_python_3_13_and_newer() -> None:
    assert _compat.ANNOTATED_PATCHED is NEW_PYTHON
    found = vars(SchemaBuilder)["_annotation_with_validators"]
    if NEW_PYTHON:
        assert found.__func__ is _compat.annotation_with_validators
    else:
        assert found is _compat.ORIGINAL_ANNOTATION_WITH_VALIDATORS


def test_the_annotation_keeps_the_validators() -> None:
    method = SchemaBuilder._annotation_with_validators
    base, *metadata = get_args(method(Shout.model_fields["text"]))
    assert base is str
    assert [type(item) for item in metadata] == [AfterValidator]
    assert method(Shout.model_fields["plain"]) is int


def test_the_shim_makes_the_same_annotation_as_fastapi_jsonapi() -> None:
    if NEW_PYTHON:
        return  # the method of fastapi-jsonapi fails here: that is why the shim is there
    original = _compat.ORIGINAL_ANNOTATION_WITH_VALIDATORS.__get__(None, SchemaBuilder)
    for name in ("text", "plain"):
        field = Shout.model_fields[name]
        assert _compat.annotation_with_validators(SchemaBuilder, field) == original(field)


def test_fastapi_jsonapi_alone_fails_on_new_python() -> None:
    """When this fails, fastapi-jsonapi works on the newest Python by itself: the shim can go."""
    if not NEW_PYTHON:
        return
    original = _compat.ORIGINAL_ANNOTATION_WITH_VALIDATORS.__get__(None, SchemaBuilder)
    try:
        original(Shout.model_fields["text"])
    except AttributeError as error:
        assert "__class_getitem__" in str(error)
    else:
        raise AssertionError("fastapi-jsonapi now works on this Python: remove the shim")
