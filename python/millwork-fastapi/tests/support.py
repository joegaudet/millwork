"""Apps for the tests that need their own view: the example models, with another view."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable
from typing import Any, ClassVar

from millwork_fastapi import ApplicationBuilder, Operation, OperationConfig, View

# isort: split

from fastapi import Depends, FastAPI
from pydantic import BaseModel, ConfigDict
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from example.app import Computer, ComputerSchema, Person, PersonSchema


def session_dependency(engine: AsyncEngine) -> type[BaseModel]:
    """The dependency model that gives a session of ``engine``."""
    sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def get_session() -> AsyncIterator[AsyncSession]:
        async with sessions() as db:
            yield db

    class SessionDependency(BaseModel):
        model_config = ConfigDict(arbitrary_types_allowed=True)

        session: AsyncSession = Depends(get_session)

    return SessionDependency


def view_with(
    dependencies: type[BaseModel],
    data_layer_kwargs: Callable[[View, Any], dict[str, Any]],
    **operations: OperationConfig,
) -> type[View]:
    """A view whose data layer gets ``data_layer_kwargs(view, dependencies)``."""

    class TestView(View):
        operation_dependencies: ClassVar[dict[Operation, OperationConfig]] = {
            Operation.ALL: OperationConfig(
                dependencies=dependencies, prepare_data_layer_kwargs=data_layer_kwargs
            ),
            **{Operation[name]: config for name, config in operations.items()},
        }

    return TestView


def build_app(view: type[View], app: FastAPI | None = None, **builder_kwargs: Any) -> FastAPI:
    """The people and the computers of the example, with ``view``."""
    app = app or FastAPI()
    builder = ApplicationBuilder(app, **builder_kwargs)
    builder.add_resource(
        path="/people",
        tags=["people"],
        resource_type="person",
        view=view,
        model=Person,
        schema=PersonSchema,
    )
    builder.add_resource(
        path="/computers",
        tags=["computers"],
        resource_type="computer",
        view=view,
        model=Computer,
        schema=ComputerSchema,
    )
    builder.initialize()
    return app
