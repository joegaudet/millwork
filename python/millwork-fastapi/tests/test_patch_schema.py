"""patch_schema: a PATCH schema in which no field is required."""

from __future__ import annotations

from typing import Annotated

from millwork_fastapi import BaseModel, ClientCanSetId, RelationshipInfo, patch_schema

# isort: split

import pytest
from fastapi_jsonapi.common import get_relationship_info_from_field_metadata
from pydantic import Field, ValidationError

from example.app import PersonSchema


def test_no_field_is_required() -> None:
    patched = patch_schema(PersonSchema)
    assert not any(field.is_required() for field in patched.model_fields.values())
    assert patched.model_validate({}).model_dump(exclude_unset=True) == {}
    assert patched.model_validate({"age": 3}).model_dump(exclude_unset=True) == {"age": 3}


def test_each_field_keeps_its_type_and_its_validators() -> None:
    patched = patch_schema(PersonSchema)
    with pytest.raises(ValidationError, match="valid string"):
        patched.model_validate({"name": None})
    with pytest.raises(ValidationError, match="must not be blank"):
        patched.model_validate({"name": " "})
    assert patched.model_validate({"age": None}).model_dump(exclude_unset=True) == {"age": None}


def test_relationships_keep_their_info() -> None:
    field = patch_schema(PersonSchema).model_fields["computers"]
    info = get_relationship_info_from_field_metadata(field)
    assert info is not None
    assert info.resource_type == "computer"
    assert info.many


def test_the_copy_is_a_subclass_and_is_made_once() -> None:
    patched = patch_schema(PersonSchema)
    assert issubclass(patched, PersonSchema)
    assert patched.__name__ == "PersonPatchSchema"
    assert patch_schema(PersonSchema) is patched


class NoteSchema(BaseModel):
    id: Annotated[str, ClientCanSetId()]
    tags: list[str] = Field(default_factory=list, max_length=2)
    owner: Annotated[NoteOwnerSchema, RelationshipInfo(resource_type="note_owner")]


class NoteOwnerSchema(BaseModel):
    name: str


def test_a_default_factory_and_a_required_relationship() -> None:
    patched = patch_schema(NoteSchema)
    assert patched.model_validate({"id": "n"}).model_dump(exclude_unset=True) == {"id": "n"}
    assert not patched.model_fields["owner"].is_required()
    with pytest.raises(ValidationError):
        patched.model_validate({"id": "n", "tags": ["a", "b", "c"]})


def test_the_id_field_stays() -> None:
    """fastapi-jsonapi reads the id from /data/id, and ClientCanSetId from this field."""
    field = patch_schema(NoteSchema).model_fields["id"]
    assert field.is_required()
    assert field.metadata == [ClientCanSetId()]
