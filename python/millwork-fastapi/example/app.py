"""An example JSON:API app: people and their computers.

``create_app(engine)`` gives the app on an async SQLAlchemy engine. ``example.main`` is the app
for uvicorn.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Any, ClassVar

# millwork_fastapi first: it must run before fastapi_jsonapi is imported.
from millwork_fastapi import (
    ApplicationBuilder,
    BaseModel,
    Operation,
    OperationConfig,
    RelationshipInfo,
    View,
)

# isort: split

from fastapi import Depends, FastAPI
from pydantic import AfterValidator, ConfigDict
from sqlalchemy import ForeignKey
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Person(Base):
    __tablename__ = "people"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    age: Mapped[int | None]
    computers: Mapped[list[Computer]] = relationship(back_populates="owner")


class Computer(Base):
    __tablename__ = "computers"
    id: Mapped[int] = mapped_column(primary_key=True)
    serial: Mapped[str]
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("people.id"))
    owner: Mapped[Person | None] = relationship(back_populates="computers")


def _not_blank(value: str) -> str:
    if not value.strip():
        raise ValueError("must not be blank")
    return value


def _not_negative(value: int | None) -> int | None:
    if value is not None and value < 0:
        raise ValueError("must not be negative")
    return value


class PersonSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: Annotated[str, AfterValidator(_not_blank)]
    age: Annotated[int | None, AfterValidator(_not_negative)] = None
    computers: Annotated[
        list[ComputerSchema] | None,
        RelationshipInfo(resource_type="computer", many=True),
    ] = None


class ComputerSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    serial: Annotated[str, AfterValidator(_not_blank)]
    owner: Annotated[PersonSchema | None, RelationshipInfo(resource_type="person")] = None


def create_app(engine: AsyncEngine) -> FastAPI:
    """The app on ``engine``. It makes the tables at start."""
    sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def get_session() -> AsyncIterator[AsyncSession]:
        async with sessions() as db:
            yield db

    class SessionDependency(BaseModel):
        model_config = ConfigDict(arbitrary_types_allowed=True)

        session: AsyncSession = Depends(get_session)

    def data_layer_kwargs(view: View, dto: SessionDependency) -> dict[str, Any]:
        return {"session": dto.session}

    class ExampleView(View):
        operation_dependencies: ClassVar[dict[Operation, OperationConfig]] = {
            Operation.ALL: OperationConfig(
                dependencies=SessionDependency,
                prepare_data_layer_kwargs=data_layer_kwargs,
            ),
        }

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        await create_tables(engine)
        yield
        await engine.dispose()

    app = FastAPI(title="millwork-fastapi example", lifespan=lifespan)
    builder = ApplicationBuilder(app)
    builder.add_resource(
        path="/people",
        tags=["people"],
        resource_type="person",
        view=ExampleView,
        model=Person,
        schema=PersonSchema,
    )
    builder.add_resource(
        path="/computers",
        tags=["computers"],
        resource_type="computer",
        view=ExampleView,
        model=Computer,
        schema=ComputerSchema,
    )
    builder.initialize()
    return app


async def create_tables(engine: AsyncEngine) -> None:
    """Make the tables of the example, when they are not there."""
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
