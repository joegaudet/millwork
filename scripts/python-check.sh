#!/bin/sh
# The checks of python/millwork-fastapi, then the WarpDrive integration test against its example
# app (pnpm test:fastapi). It needs uv, and pnpm install done.
#
#   sh scripts/python-check.sh [locked|lowest|newest]
#
#   locked  (the default) The versions in uv.lock, on the Python of .python-version:
#           ruff check, ruff format --check, mypy and pytest.
#   lowest  The lowest versions that pyproject.toml permits, on the lowest Python: pytest.
#   newest  The newest versions, on the newest Python: pytest.
#
# lowest and newest use a virtual environment of their own (.venv-lowest, .venv-newest). They
# change uv.lock for the run, and put it back at the end.
#
# Set MILLWORK_TEST_POSTGRES_URL to run each Python test on PostgreSQL too.
set -eu

lane=${1:-locked}
root=$(cd "$(dirname "$0")/.." && pwd)
project="$root/python/millwork-fastapi"
lowest_python=3.11
newest_python=3.14
versions='import sys
from importlib.metadata import version
names = ("fastapi", "fastapi-jsonapi", "pydantic", "sqlalchemy", "starlette")
print("Python", sys.version.split()[0], *(f"{name} {version(name)}" for name in names))'

cd "$project"

restore_lock() {
  if [ -f "$project/uv.lock.saved" ]; then
    mv "$project/uv.lock.saved" "$project/uv.lock"
  fi
}

case "$lane" in
  locked)
    uv sync --locked
    uv run --locked ruff check
    uv run --locked ruff format --check
    uv run --locked mypy
    uv run --locked pytest
    ;;
  lowest | newest)
    cp uv.lock uv.lock.saved
    trap restore_lock EXIT INT TERM
    # Exported, so that the uv of pnpm test:fastapi uses the same environment.
    UV_PROJECT_ENVIRONMENT="$project/.venv-$lane"
    if [ "$lane" = lowest ]; then UV_PYTHON=$lowest_python; else UV_PYTHON=$newest_python; fi
    export UV_PROJECT_ENVIRONMENT UV_PYTHON
    if [ "$lane" = lowest ]; then
      uv sync --resolution lowest-direct
    else
      uv sync --upgrade
    fi
    uv run --no-sync python -c "$versions"
    uv run --no-sync pytest
    ;;
  *)
    echo "Unknown lane '$lane'. Use locked, lowest or newest." >&2
    exit 2
    ;;
esac

cd "$root"
pnpm test:fastapi
