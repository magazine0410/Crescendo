import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import ts from "typescript";

const root = fileURLToPath(new URL("../../", import.meta.url));
const cache = path.join(root, "node_modules/.cache");
await mkdir(cache, { recursive: true });
const output = await mkdtemp(path.join(cache, "crescendo-folder-tests-"));
after(() => rm(output, { recursive: true, force: true }));

const source = await readFile(path.join(root, "src/lib/folderTree.ts"), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
}).outputText;
const file = path.join(output, "folderTree.mjs");
await writeFile(file, js);
const { folderRows, folderStates, visibleRows } = await import(pathToFileURL(file).href);

const rows = folderRows(
  [["Music", 0], ["A", 1], ["Live", 2], ["Studio", 2], ["B", 1]].map(([name, depth]) => ({
    name, depth, shown: true,
  })),
);

test("rows know their path, their parent and where their contents end", () => {
  assert.deepEqual(rows.map((r) => r.path), ["", "A", "A/Live", "A/Studio", "B"]);
  assert.deepEqual(rows.map((r) => r.parent), [-1, 0, 1, 1, 0]);
  assert.deepEqual(rows.map((r) => r.end), [5, 4, 3, 4, 5]);
});

test("a folder is mixed when anything in it differs, at any depth", () => {
  assert.deepEqual(folderStates(rows, [true, true, true, true, true]), Array(5).fill("shown"));
  assert.deepEqual(folderStates(rows, [true, true, false, true, true]),
    ["mixed", "mixed", "hidden", "shown", "shown"]);
  assert.deepEqual(folderStates(rows, [false, false, false, false, false]), Array(5).fill("hidden"));
});

test("only the contents of expanded folders are on screen", () => {
  assert.deepEqual(visibleRows(rows, new Set()), [0]);
  assert.deepEqual(visibleRows(rows, new Set([""])), [0, 1, 4]);
  assert.deepEqual(visibleRows(rows, new Set(["", "A"])), [0, 1, 2, 3, 4]);
  // Collapsing a folder hides what is expanded inside it.
  assert.deepEqual(visibleRows(rows, new Set(["A"])), [0]);
});
