// babel-preset-solid ships no types; the transform passes it to Babel
// whole and reads nothing from it.
declare module 'babel-preset-solid' {
  const preset: (api: unknown, options?: unknown) => unknown;
  export default preset;
}
