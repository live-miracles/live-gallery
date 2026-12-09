// Biome formats staged files, then oxlint lints the staged TypeScript.
// --no-errors-on-unmatched: staged files that biome.json ignores (dist,
// package-lock.json) are skipped instead of failing the hook.
const format = "biome format --write --no-errors-on-unmatched";

const config = {
  "*.{ts,cts}": [format, "oxlint"],
  "*.{js,mjs,cjs,json,md,yml,yaml,css,html}": format,
};

export default config;
