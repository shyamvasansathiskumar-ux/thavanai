// Runs the 76 loophole checks (assets/js/selftest.js) in Node, on the same engine, schema and
// demo data the browser uses, so GitHub can run them on every push.
//
//   node tools/run-checks.mjs
//
// The page's scripts are plain browser scripts that hang everything on `window`, so they are
// loaded here, in the same order as tests.html, into one context with `window` = the global object.
// The database engine's WebAssembly is checked against the same SHA-384 the page checks.
import { T, SQL } from "./load.mjs";

const { passed, failed } = await T.runSelfTest(SQL, (m) => {
  if (m.type === "section") console.log("\n" + m.text);
  else if (m.type === "pass") console.log("  PASS  " + m.text);
  else if (m.type === "fail") console.log("  FAIL  " + m.text + (m.extra ? "\n        " + m.extra : ""));
  else if (m.type === "result") console.log("\n" + m.text);
});
if (passed !== 76 || failed) { console.error(`expected 76 passed, 0 failed`); process.exit(1); }
