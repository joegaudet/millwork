// The same declaration as `src/js-quantities.d.ts`. The tests typecheck in another project
// (`tsconfig.tools.json`), which reads `tests/` but not the declarations in `src/`.
declare module 'js-quantities' {
  const Qty: unknown
  export default Qty
}
