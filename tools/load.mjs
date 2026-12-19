// Loads the page's engine into Node: the same scripts, in the same order as tests.html, with
// `window` = the global object, and the database engine's WebAssembly checked against the
// SHA-384 the page itself checks.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ctx = vm.createContext({
  console, crypto: globalThis.crypto, TextEncoder, TextDecoder, setTimeout, clearTimeout,
  Uint8Array, ArrayBuffer, WebAssembly, performance, URL, atob, btoa,
});
ctx.window = ctx;
ctx.self = ctx;
for (const f of ["vendor/sql-wasm.js", "assets/js/engine.js", "assets/js/seed.js", "assets/js/selftest.js"]) {
  vm.runInContext(readFileSync(join(ROOT, f), "utf8"), ctx, { filename: f });
}
export const T = ctx.Thavanai;
const wasm = readFileSync(join(ROOT, "vendor/sql-wasm.wasm"));
const digest = createHash("sha384").update(wasm).digest("base64");
if (digest !== T.WASM_SHA384) { console.error("sql-wasm.wasm does not match the hash the page checks"); process.exit(1); }
export const SQL = await ctx.initSqlJs({ wasmBinary: new Uint8Array(wasm) });

