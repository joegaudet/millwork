"""The example app for uvicorn: ``uvicorn example.main:app``.

``MILLWORK_EXAMPLE_DATABASE_URL`` gives the database. The default is ``example.db`` in the
current folder.
"""

import os

from sqlalchemy.ext.asyncio import create_async_engine

from example.app import create_app

DATABASE_URL = os.environ.get("MILLWORK_EXAMPLE_DATABASE_URL", "sqlite+aiosqlite:///example.db")

app = create_app(create_async_engine(DATABASE_URL))
