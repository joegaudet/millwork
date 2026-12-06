"""The shared fixtures: the example app on SQLite, and on PostgreSQL when
``MILLWORK_TEST_POSTGRES_URL`` is set."""

from __future__ import annotations

import os
import uuid
from collections.abc import AsyncIterator
from pathlib import Path

# millwork_fastapi first: it must run before fastapi_jsonapi is imported.
import millwork_fastapi  # noqa: F401

# isort: split

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import make_url, text
from sqlalchemy.ext.asyncio import AsyncEngine, async_sessionmaker, create_async_engine

from example.app import Computer, Person, create_app, create_tables

POSTGRES_URL = os.environ.get("MILLWORK_TEST_POSTGRES_URL")
JSONAPI = "application/vnd.api+json"

DATABASES = [
    "sqlite",
    pytest.param(
        "postgresql",
        marks=pytest.mark.skipif(not POSTGRES_URL, reason="MILLWORK_TEST_POSTGRES_URL is not set"),
    ),
]


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture(params=DATABASES)
async def engine(request: pytest.FixtureRequest, tmp_path: Path) -> AsyncIterator[AsyncEngine]:
    """An engine on an empty database. On PostgreSQL each test has a schema of its own."""
    if request.param == "sqlite":
        sqlite = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'test.db'}")
        yield sqlite
        await sqlite.dispose()
        return
    assert POSTGRES_URL
    url = make_url(POSTGRES_URL).set(drivername="postgresql+asyncpg")
    schema = f"millwork_fastapi_{uuid.uuid4().hex[:12]}"
    admin = create_async_engine(url)
    async with admin.begin() as connection:
        await connection.execute(text(f"CREATE SCHEMA {schema}"))
    postgres = create_async_engine(url, connect_args={"server_settings": {"search_path": schema}})
    try:
        yield postgres
    finally:
        await postgres.dispose()
        async with admin.begin() as connection:
            await connection.execute(text(f"DROP SCHEMA {schema} CASCADE"))
        await admin.dispose()


async def seed(engine: AsyncEngine) -> None:
    """Three people and three computers. Ada (1) has X1 (1) and X2 (2), Bob (2) has Y1 (3)."""
    await create_tables(engine)
    async with async_sessionmaker(engine)() as session:
        ada = Person(name="Ada", age=36)
        bob = Person(name="Bob", age=None)
        cy = Person(name="Cy", age=20)
        session.add_all([ada, bob, cy])
        await session.flush()
        session.add_all(
            [
                Computer(serial="X1", owner=ada),
                Computer(serial="X2", owner=ada),
                Computer(serial="Y1", owner=bob),
            ]
        )
        await session.commit()


@pytest.fixture
async def app(engine: AsyncEngine) -> FastAPI:
    """The example app, with the seed data."""
    await seed(engine)
    return create_app(engine)


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    """An HTTP client of the app that asks for JSON:API."""
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://test", headers={"accept": JSONAPI}
    ) as http:
        yield http
