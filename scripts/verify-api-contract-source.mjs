import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const root = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../tests/api-contract",
);
export function verifyUpstream() {
  const manifest = JSON.parse(
    readFileSync(resolve(root, "UPSTREAM.json"), "utf8"),
  );
  const sourceRoot = resolve(root, "upstream");
  for (const [path, expected] of Object.entries(manifest.files)) {
    assert(
      !relative(sourceRoot, resolve(sourceRoot, path)).startsWith(".."),
      "Unexpected manifest path",
    );
    const source = readFileSync(resolve(sourceRoot, path), "utf8").replace(
      /\r\n/g,
      "\n",
    );
    assert.equal(
      createHash("sha256").update(source).digest("hex"),
      expected,
      `Upstream source modified: ${path}`,
    );
  }
  function walk(folder) {
    return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory()
        ? walk(resolve(folder, entry.name))
        : [resolve(folder, entry.name)],
    );
  }
  const suites = walk(resolve(sourceRoot, "tests")).filter((path) =>
    path.endsWith(".integration.js"),
  );
  assert.equal(suites.length, 9, "Expected the nine original upstream suites");
  return {
    revision: manifest.revision,
    suites: suites.length,
    cases: manifest.expectedCases,
  };
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  console.log(JSON.stringify(verifyUpstream()));
