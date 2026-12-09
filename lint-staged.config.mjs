// Biome formats staged files only (its linter is off).
// --no-errors-on-unmatched: staged files that biome.json ignores (dist,
// package-lock.json) are skipped instead of failing the hook.
const config = {
  "*.{ts,cts,mts,js,mjs,cjs,json,md,yml,yaml,css,html}":
    "biome format --write --no-errors-on-unmatched",
};

export default config;
