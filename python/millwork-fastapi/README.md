# millwork-fastapi

JSON:API for WarpDrive from FastAPI. A thin layer on
[fastapi-jsonapi](https://github.com/mts-ai/FastAPI-JSONAPI) 3.0 and its SQLAlchemy data layer.
A real WarpDrive store (JSONAPICache, Fetch and the request builders of
`@warp-drive/utilities/json-api`) reads and writes through it.

fastapi-jsonapi does the routes, the schemas, the filters, `include` and the sparse fieldsets.
This package changes only what WarpDrive needs, and what fails on new versions:

| Problem in fastapi-jsonapi 3.0.0                                                                               | What millwork-fastapi does                                                                               |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| The import fails on Pydantic 2.11 and later (`is_none_type`).                                                  | Puts the function back, only when it is missing.                                                         |
| A schema field with a Pydantic validator (`AfterValidator` and the others) fails on Python 3.13 and later.     | Builds the annotation with `Annotated[...]`, only on Python 3.13 and later.                              |
| A `Decimal` attribute is a JSON number: `0.10` is `0.1`, and a long decimal loses digits.                      | Writes each attribute in the JSON mode of Pydantic: `"0.10"`. See "Values".                              |
| `meta.count` counts only the current page.                                                                     | Counts the whole filtered collection. Adds `meta.total`.                                                 |
| A list has no `links`.                                                                                         | Adds `self`, `first`, `prev`, `next` and `last`.                                                         |
| An error has `status_code` (an integer). A 404 has its source in `meta`.                                       | Sends JSON:API error objects: `status` (a string), `code`, `title`, `detail` and `source`.               |
| A validation error is the `{"detail": [...]}` of FastAPI.                                                      | Sends 422 errors with `source.pointer`, such as `/data/attributes/name`.                                 |
| An unknown `sort` field is a 500.                                                                              | Sends a 400 with `source.parameter: "sort"`.                                                             |
| `fields[person]` cannot name a relationship. An unknown type is a 409. The errors name the parameter `fields`. | Accepts relationship names. An unknown type or field is a 400 with `source.parameter: "fields[person]"`. |
| A PATCH must send each required attribute.                                                                     | Makes a PATCH schema in which no field is required (`patch_schema`).                                     |
| A POST with `"id": null` (what WarpDrive sends) is a 422.                                                      | Accepts it.                                                                                              |
| A PATCH with only `relationships` (no `attributes`) is a 422.                                                  | Accepts it.                                                                                              |
| A PATCH of a relationship is a 500 on async SQLAlchemy.                                                        | Loads the relationship first.                                                                            |
| The responses are `application/json`. A 204 has a content type.                                                | Sends `application/vnd.api+json`. A 204 has no content type.                                             |

## Install

The package needs Python 3.11 or later. Until it is on PyPI, install it from Git, at a commit:

```toml
# pyproject.toml
[project]
dependencies = ["millwork-fastapi"]

[tool.uv.sources]
millwork-fastapi = { git = "https://github.com/joegaudet/millwork", subdirectory = "python/millwork-fastapi", rev = "<commit>" }
```

It pins `fastapi-jsonapi>=3.0.0,<3.1`, because it changes parts of fastapi-jsonapi that are not
public. The other dependencies are `fastapi>=0.115`, `pydantic>=2.6` and
`sqlalchemy[asyncio]>=2.0.26`. Add an async database driver, such as `asyncpg` or `aiosqlite`.

## Import millwork_fastapi first

Import `millwork_fastapi` before anything imports `fastapi_jsonapi`. The first import puts back
the Pydantic function that fastapi-jsonapi needs. On Pydantic 2.11 and later,
`import fastapi_jsonapi` fails without it.

```python
from millwork_fastapi import ApplicationBuilder, View  # first

# isort: split

from fastapi_jsonapi.exceptions import InvalidFilters  # then fastapi_jsonapi
```

The `# isort: split` comment stops isort and ruff from moving the imports. In a test suite, put
`import millwork_fastapi` at the top of `conftest.py`.

## Set up

The names are the names of fastapi-jsonapi. The differences are in the table above.

```python
from typing import Annotated, Any, ClassVar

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
from sqlalchemy.ext.asyncio import AsyncSession


class PersonSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    name: Annotated[str, AfterValidator(not_blank)]
    age: int | None = None
    computers: Annotated[
        list["ComputerSchema"] | None,
        RelationshipInfo(resource_type="computer", many=True),
    ] = None


class SessionDependency(BaseModel):
    model_config = ConfigDict(arbitrary_types_allowed=True)

    session: AsyncSession = Depends(get_session)


def data_layer_kwargs(view: View, dto: SessionDependency) -> dict[str, Any]:
    return {"session": dto.session}


class AppView(View):
    operation_dependencies: ClassVar[dict[Operation, OperationConfig]] = {
        Operation.ALL: OperationConfig(
            dependencies=SessionDependency,
            prepare_data_layer_kwargs=data_layer_kwargs,
        ),
    }


app = FastAPI()
builder = ApplicationBuilder(app)
builder.add_resource(
    path="/people",
    tags=["people"],
    resource_type="person",
    view=AppView,
    model=Person,  # the SQLAlchemy model
    schema=PersonSchema,
)
builder.initialize()
```

`example/app.py` is a full app with three resources. Run it with
`uv run uvicorn example.main:app`.

The paths have no ending slash (`/people/1`), the same as the URLs of the WarpDrive request
builders. Give `ending_slash=True` to `add_resource` for the other form.

Put a constraint in a Pydantic validator (`AfterValidator`), not in `Field(min_length=1)`.
fastapi-jsonapi keeps the validators of an attribute, but not its `Field` constraints. A
`TypeAliasType` keeps all of them (see "Values").

## Values

A Millwork codec reads a value from its wire form, and writes the value in that form. Declare
each value attribute with a type that Pydantic writes in the wire form of its codec. Then
`valueField` on the WarpDrive side gives the Millwork value, and the schema reads what the codec
writes. The types that need help are in `millwork_fastapi.types`.

| Python value             | Declaration     | Column                    | Wire form                                | WarpDrive field                                     |
| ------------------------ | --------------- | ------------------------- | ---------------------------------------- | --------------------------------------------------- |
| `Decimal`                | `DecimalString` | `Numeric()`               | `"0.10"`                                 | `valueField('rate', 'decimal')`                     |
| An amount and a currency | `Money`         | `JSON`                    | `{"amount": "19.99", "currency": "USD"}` | `valueField('total', 'money', { wire: 'decimal' })` |
| `date`                   | `date`          | `Date`                    | `"2026-12-01"`                           | `valueField('due', 'date')`                         |
| `datetime`               | `UtcDateTime`   | `DateTime(timezone=True)` | `"2026-12-01T14:30:00Z"`                 | `valueField('issued', 'datetime')`                  |
| `time`, with no offset   | `time`          | `Time`                    | `"14:30:00"`, `"09:15:30.250000"`        | `valueField('cutoff', 'time')`                      |
| `UUID`                   | `UUID`          | `Uuid`                    | `"6f9619ff-8b86-d011-b42d-00c04fc964ff"` | `valueField('reference', 'uuid')`                   |
| A point                  | `LatLng`        | `JSON`                    | `{"lat": 43.6532, "lng": -79.3832}`      | `valueField('origin', 'latlng')`                    |
| A URL                    | `UrlString`     | `String`                  | `"https://example.com/"`                 | `valueField('link', 'url')`                         |

```python
from datetime import date, time
from uuid import UUID

from millwork_fastapi import BaseModel
from millwork_fastapi.types import DecimalString, LatLng, Money, UrlString, UtcDateTime

# isort: split

from pydantic import ConfigDict


class InvoiceSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    total: Money
    rate: DecimalString
    due: date
    issued: UtcDateTime
    cutoff: time | None = None
    reference: UUID
    origin: LatLng | None = None
    link: UrlString | None = None
```

On the WarpDrive side, the date codecs come from a date package, such as
`@millwork-ts/temporal`:

```ts
import { codecs as temporal } from '@millwork-ts/temporal'
import { registerCodecs, valueField } from '@millwork-ts/warp-drive'
import { withDefaults } from '@warp-drive/core/reactive'

registerCodecs(temporal) // before transformations() in the store

export const InvoiceSchema = withDefaults({
  type: 'invoice',
  fields: [
    valueField('total', 'money', { wire: 'decimal' }),
    valueField('rate', 'decimal'),
    valueField('due', 'date'),
    valueField('issued', 'datetime'),
    valueField('cutoff', 'time'),
    valueField('reference', 'uuid'),
    valueField('origin', 'latlng'),
    valueField('link', 'url'),
  ],
})
```

`invoice.total` is a `Money`, `invoice.rate` is a `Decimal`, and `invoice.issued` is a
`Temporal.Instant`. `packages/warp-drive/tests/fastapi/` reads, edits, creates and saves this
invoice.

### The rules of each type

- `View` writes each attribute in the JSON mode of Pydantic, so a `Decimal` is a string.
  fastapi-jsonapi alone gives the `Decimal` to FastAPI, which writes a JSON number: digits are
  lost.
- `DecimalString` is a `Decimal`. It keeps the digits and the scale: `"0.10"` stays `"0.10"`. It
  writes plain notation: `Decimal("1E-7")` is `"0.0000001"`. The `money` codec does not read
  `"1E-7"`. `NaN` and `Infinity` are not valid.
- `UtcDateTime` changes each offset to UTC, and writes `Z`. A value with no offset is UTC: SQLite
  gives back a `datetime` with no offset. A filter value with an offset changes to UTC too.
- `Money` and `LatLng` are frozen Pydantic models. `Money.amount` is a `Decimal`, and
  `Money.currency` is an ISO 4217 code in upper case. A `Money` dumps as its wire form in Python
  mode too, so a `JSON` column can keep it.
- `UrlString` is a `str`. It accepts `http`, `https`, `mailto` and `tel`, the same as the `url`
  codec. It writes the URL in the form of the `URL` of the browser: `"https://Example.com"`
  becomes `"https://example.com/"`.
- A `date`, a `time` and a `UUID` need no help. Do not give a `time` an offset: the `time` codec
  reads none.
- An error in a nested value points at it: `/data/attributes/total/currency`.
- A Millwork codec hydrates `null` to `undefined`.

### Your own types

Each type of `millwork_fastapi.types` is a `TypeAliasType`. fastapi-jsonapi makes its own
schemas from the annotation of each field, and keeps only the validators of an `Annotated`
field. A plain alias such as `Annotated[Decimal, PlainSerializer(...)]` loses its serializer
there, and the filters lose its validators. Make your own types the same way:

```python
from decimal import Decimal
from typing import Annotated

from pydantic import AfterValidator
from typing_extensions import TypeAliasType

Percent = TypeAliasType("Percent", Annotated[Decimal, AfterValidator(in_range)])
```

### Columns

- PostgreSQL: `Numeric()` with no precision keeps each digit and the scale. `Numeric(12, 4)`
  gives `0.1000` for `0.10`: the wire then has 4 digits after the point.
- SQLite has no decimal type. SQLAlchemy's `Numeric` is a float there, and loses digits.
  `example/app.py` keeps a decimal as text on SQLite (`DecimalText`). The text is exact, but a
  sort or a `gt` filter compares the text, not the numbers.
- `DateTime(timezone=True)` keeps the instant on PostgreSQL. SQLite keeps no offset:
  `UtcDateTime` writes UTC to it, and reads it as UTC.

### Generate the WarpDrive schema

`millwork-codegen` does not read the OpenAPI document of the app yet (see "Limits"). Write a
JSON:API contract of the attributes by hand, such as `example/invoices.jsonapi.yaml`:

```yaml
# components.schemas
Money: # only `amount` and `currency`: the money codec. A string amount is the decimal wire.
  type: object
  required: [amount, currency]
  properties:
    amount: { type: string, format: decimal }
    currency: { type: string }
LatLng:
  type: object
  x-millwork: codec:latlng
  required: [lat, lng]
  properties:
    lat: { type: number, minimum: -90, maximum: 90 }
    lng: { type: number, minimum: -180, maximum: 180 }

# The attributes of InvoiceResource
total: { $ref: '#/components/schemas/Money' }
rate: { type: string, format: decimal }
due: { type: string, format: date }
issued: { type: string, format: date-time }
cutoff: { type: [string, 'null'], format: time }
reference: { type: string, format: uuid }
origin: { oneOf: [{ $ref: '#/components/schemas/LatLng' }, { type: 'null' }] }
link: { type: [string, 'null'], format: uri }
```

With `dates: '@millwork-ts/temporal'` in `millwork.config.ts`, `npx millwork-codegen` writes
the `InvoiceSchema` above. A test of `packages/codegen` checks it.

## A base query for each request

`prepare_data_layer_kwargs` can give the data layer a `query`: a SQLAlchemy `Select`. Each read
and each write starts from it: the list, its count, the detail, the PATCH and the DELETE. A
resource outside the query is a 404. The filters of the request add to it.

```python
from sqlalchemy import select


def data_layer_kwargs(view: View, dto: Dependencies) -> dict[str, Any]:
    query = select(view.model)
    if view.model is Order:
        query = query.where(Order.account_id == dto.user.account_id)
    return {"session": dto.session, "query": query}
```

Put an authorization filter in this place, for example the condition from benchdog's
`sql_filter(plan, columns)`. A POST does not use the query. The ids of related resources in a
POST or a PATCH body are not checked against it: check them in the host.

## Partial PATCH

WarpDrive's `updateRecord` with `serializePatch` sends only the attributes that changed. When you
do not give `schema_in_patch`, `add_resource` uses `patch_schema(schema)`: a subclass of
`schema` in which no field is required. fastapi-jsonapi reads the body with
`exclude_unset=True`, so an attribute that the client did not send does not change.

A field keeps its type. The client can leave out `name: str`, but `"name": null` is a 422 with
`source.pointer: "/data/attributes/name"`. Give your own `schema_in_patch` for other rules.

## Errors

Each error of a JSON:API route is a JSON:API error document, with the
`application/vnd.api+json` media type:

```json
{
  "errors": [
    {
      "status": "422",
      "code": "value_error",
      "title": "Invalid attribute",
      "detail": "Value error, must not be blank",
      "source": { "pointer": "/data/attributes/name" }
    }
  ],
  "jsonapi": { "version": "1.0" }
}
```

- An attribute error points at `/data/attributes/<name>`. A relationship error points at
  `/data/relationships/<name>`. An error in `id` or `type` points at `/data/id` or `/data/type`.
  WarpDrive puts these errors in the cache (`store.cache.getErrors(key)`). In legacy mode,
  `record.errors` gets them by attribute name.
- A query parameter error has `source.parameter`: `sort`, `include`, `fields[person]`, `filter`
  or `page[size]`.
- A body that is not JSON is a 400 with the code `invalid_json`.
- An `HTTPException` of FastAPI in a dependency of a JSON:API route, such as an authorization
  check, is a JSON:API error too.

The other routes of the app keep the errors of FastAPI. `ApplicationBuilder` adds the handler
for the exceptions of fastapi-jsonapi. When you raise them (`BadRequest`, `Forbidden`) from a
route that the builder did not add, call `setup_errors(app)`. For your own JSON:API routes, use
`APIRouter(route_class=JsonApiRoute)`.

## Pages and links

A list request with `page[size]` gets one page, and these `links`. Each link keeps the other
query parameters of the request. `prev` and `next` are `null` at the ends.

```json
{
  "links": {
    "self": "https://api.example.com/people?sort=name&page[number]=2&page[size]=10",
    "first": "https://api.example.com/people?sort=name&page[number]=1&page[size]=10",
    "prev": "https://api.example.com/people?sort=name&page[number]=1&page[size]=10",
    "next": null,
    "last": "https://api.example.com/people?sort=name&page[number]=2&page[size]=10"
  },
  "meta": { "count": 12, "totalPages": 2, "total": 12 }
}
```

`meta.total` and `meta.count` are the number of resources in the whole filtered collection.
WarpDrive's `document.next()` and `document.prev()` follow the links.

## On the WarpDrive side

The request builders of `@warp-drive/utilities/json-api` set no body. Set it with
`serializeResources` (POST) or `serializePatch` (PATCH). Send the `Content-Type`
`application/vnd.api+json`: FastAPI does not read a `text/plain` body as JSON. A small handler
before `Fetch` can set the header. `packages/warp-drive/tests/fastapi/` has an example.

## API

`millwork_fastapi` exports:

| Name                 | Use                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ApplicationBuilder` | `ApplicationBuilder(app, base_router=None, exception_handler=None, **include_kwargs)`, with `add_resource(...)` and `initialize()` of fastapi-jsonapi. |
| `View`               | The base view. Subclass it and set `operation_dependencies`. Its data layer is `DataLayer`.                                                            |
| `DataLayer`          | The SQLAlchemy data layer of fastapi-jsonapi, with the right count, the sort check and the relationship load.                                          |
| `patch_schema`       | `patch_schema(schema) -> schema`: a subclass of `schema` in which no field is required.                                                                |
| `setup_errors`       | `setup_errors(app) -> None`: sends the errors of fastapi-jsonapi as JSON:API error documents.                                                          |
| `JsonApiRoute`       | The route class of the JSON:API routes.                                                                                                                |
| `JSONAPI_MEDIA_TYPE` | `"application/vnd.api+json"`.                                                                                                                          |
| `types`              | The module `millwork_fastapi.types`: `DecimalString`, `UtcDateTime`, `Money`, `LatLng`, `UrlString` and `plain_decimal`. See "Values".                 |
| From fastapi-jsonapi | `BaseModel`, `RelationshipInfo`, `ClientCanSetId`, `Operation`, `OperationConfig`, `HTTPException`, `BadRequest`, `Forbidden`.                         |

## Limits

- Without `page[size]`, a list has every resource, and only the `self` link. fastapi-jsonapi
  does not use `pagination_default_size`.
- A client id on a resource whose schema has no `ClientCanSetId` is ignored. JSON:API says 403.
- The routes of the atomic operations extension are not `JsonApiRoute` routes.
- An error in the value of a query parameter (such as `page[size]=many`) is a 422, not a 400.
- On SQLite, a decimal kept as text sorts and compares as text (see "Values").
- `millwork-codegen` cannot read `app.openapi()`. The first error is the `oneOf` of the atomic
  operations, which has no discriminator.

## Develop

```bash
uv sync
uv run ruff check && uv run ruff format --check
uv run mypy
uv run pytest
```

Set `MILLWORK_TEST_POSTGRES_URL` (for example `postgresql://postgres:postgres@localhost/test`)
to run each test on PostgreSQL too. Each test gets a schema of its own.

From the repository root, `pnpm python:check` runs these checks, then WarpDrive against the
example app (`pnpm test:fastapi`). `sh scripts/python-check.sh lowest` and
`sh scripts/python-check.sh newest` run the tests on the lowest and the newest versions that
`pyproject.toml` permits, as CI does.

`tests/test_upstream.py` keeps a hash of each function of fastapi-jsonapi that this package
changes. When a new fastapi-jsonapi changes one, the test fails and names the function.

## License

MIT
