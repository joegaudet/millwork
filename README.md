# Millwork

Shapes, values and wire codecs for WarpDrive and ember-data.

Millwork takes rough wire data and makes finished parts: money, dates, decimals, phone
numbers, colors and nested data, as real objects that compare by value.

- A **value** is immutable. `Money`, `DateTime` and `LatLng` are values. To change one, set a
  new one.
- A **shape** is a nested object that you edit in place. It tracks its changes and can roll
  back.

Status: in development. See [docs/plan.md](docs/plan.md).

## License

MIT
