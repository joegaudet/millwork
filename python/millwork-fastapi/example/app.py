"""An example JSON:API app: people, their computers and their invoices.

An invoice has a value of each Millwork wire form: money, a decimal, a date, a datetime, a time,
a UUID, a point and a URL.

``create_app(engine)`` gives the app on an async SQLAlchemy engine. ``example.main`` is the app
for uvicorn.
"""

from __future__ import annotations

import datetime as dt
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from decimal import Decimal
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
from millwork_fastapi.types import DecimalString, LatLng, Money, UrlString, UtcDateTime

# isort: split

from fastapi import Depends, FastAPI
from pydantic import AfterValidator, ConfigDict
from sqlalchemy import JSON, DateTime, Dialect, ForeignKey, Numeric, String, TypeDecorator
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class DecimalText(TypeDecorator[Decimal]):
    """An exact ``Decimal`` on SQLite, kept as text. SQLite has no decimal type: SQLAlchemy's
    ``Numeric`` is a float there, and loses digits. The order of the text is not the order of
    the numbers."""

    impl = String
    cache_ok = True

    def process_bind_param(self, value: Decimal | None, dialect: Dialect) -> str | None:
        return None if value is None else format(value, "f")

    def process_result_value(self, value: str | None, dialect: Dialect) -> Decimal | None:
        return None if value is None else Decimal(value)


#: ``NUMERIC`` with no precision on PostgreSQL: it keeps each digit and the scale.
EXACT_DECIMAL = Numeric().with_variant(DecimalText(), "sqlite")


class Person(Base):
    __tablename__ = "people"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    age: Mapped[int | None]
    computers: Mapped[list[Computer]] = relationship(back_populates="owner")
    invoices: Mapped[list[Invoice]] = relationship(back_populates="customer")


class Computer(Base):
    __tablename__ = "computers"
    id: Mapped[int] = mapped_column(primary_key=True)
    serial: Mapped[str]
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("people.id"))
    owner: Mapped[Person | None] = relationship(back_populates="computers")


class Invoice(Base):
    __tablename__ = "invoices"
    id: Mapped[int] = mapped_column(primary_key=True)
    number: Mapped[str]
    total: Mapped[dict[str, Any]] = mapped_column(JSON)
    rate: Mapped[Decimal] = mapped_column(EXACT_DECIMAL)
    due: Mapped[dt.date]
    issued: Mapped[dt.datetime] = mapped_column(DateTime(timezone=True))
    cutoff: Mapped[dt.time | None]
    reference: Mapped[uuid.UUID]
    origin: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    link: Mapped[str | None]
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("people.id"))
    customer: Mapped[Person | None] = relationship(back_populates="invoices")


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
    invoices: Annotated[
        list[InvoiceSchema] | None,
        RelationshipInfo(resource_type="invoice", many=True),
    ] = None


class ComputerSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    serial: Annotated[str, AfterValidator(_not_blank)]
    owner: Annotated[PersonSchema | None, RelationshipInfo(resource_type="person")] = None


class InvoiceSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    number: Annotated[str, AfterValidator(_not_blank)]
    total: Money
    rate: DecimalString
    due: dt.date
    issued: UtcDateTime
    cutoff: dt.time | None = None
    reference: uuid.UUID
    origin: LatLng | None = None
    link: UrlString | None = None
    customer: Annotated[PersonSchema | None, RelationshipInfo(resource_type="person")] = None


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
    builder.add_resource(
        path="/invoices",
        tags=["invoices"],
        resource_type="invoice",
        view=ExampleView,
        model=Invoice,
        schema=InvoiceSchema,
    )
    builder.initialize()
    return app


async def create_tables(engine: AsyncEngine) -> None:
    """Make the tables of the example, when they are not there."""
    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)
