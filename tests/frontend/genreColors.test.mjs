import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import ts from "typescript";

const root = fileURLToPath(new URL("../../", import.meta.url));
const cache = path.join(root, "node_modules/.cache");
await mkdir(cache, { recursive: true });
const output = await mkdtemp(path.join(cache, "crescendo-genre-tests-"));
after(() => rm(output, { recursive: true, force: true }));

const source = await readFile(path.join(root, "src/lib/genreColors.ts"), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
}).outputText;
const file = path.join(output, "genreColors.mjs");
await writeFile(file, js);
const { colorOfGenre, genrePalette, ALL_GENRE_COLORS, NO_GENRE_COLOR } = await import(
  pathToFileURL(file).href
);

const DUBSTEP = "#8d04e1";
const HOUSE = "#ea8c06";
const TRANCE = "#007ee7";
const FUTURE_BASS = "#9a98fc";
const EDM = "#c1c1c1";
const DNB = "#f21904";
const HARD_DANCE = "#019700";

test("a name a rule lists exactly takes that rule's colour", () => {
  assert.equal(colorOfGenre("dubstep"), DUBSTEP);
  assert.equal(colorOfGenre("electro house"), HOUSE);
  assert.equal(colorOfGenre("deep house"), TRANCE);
  assert.equal(colorOfGenre("electronic"), EDM);
  assert.equal(colorOfGenre("drum and bass"), DNB);
});

test("otherwise the rule name that ends last wins, then the longer one", () => {
  assert.equal(colorOfGenre("future house"), HOUSE);
  assert.equal(colorOfGenre("disco house"), HOUSE);
  assert.equal(colorOfGenre("melodic dubstep"), DUBSTEP);
  assert.equal(colorOfGenre("kawaii future bass"), FUTURE_BASS);
  assert.equal(colorOfGenre("uk hardcore"), HARD_DANCE);
  assert.equal(colorOfGenre("melodic progressive house"), HOUSE);
  assert.equal(colorOfGenre("rock"), null);
});

test("case is ignored and every listed genre counts", () => {
  assert.deepEqual(genrePalette("Game; DUBSTEP"), { kind: "cycle", colors: [DUBSTEP] });
  assert.deepEqual(genrePalette("Trance, House"), { kind: "cycle", colors: [TRANCE, HOUSE] });
});

test("genres with no colour are skipped, and a song with none is grey", () => {
  assert.deepEqual(genrePalette("Rock; Trance; Jazz"), { kind: "cycle", colors: [TRANCE] });
  assert.deepEqual(genrePalette("Rock"), { kind: "cycle", colors: [NO_GENRE_COLOR] });
  assert.deepEqual(genrePalette(null), { kind: "cycle", colors: [NO_GENRE_COLOR] });
});

test("a colour two genres share is listed once, where it first appears", () => {
  assert.deepEqual(genrePalette("Hardcore; Dubstep; Happy Hardcore"), {
    kind: "cycle",
    colors: [HARD_DANCE, DUBSTEP],
  });
});

test("Full Flavor shows the other genres side by side", () => {
  assert.deepEqual(genrePalette("Rock; Dubstep; Full Flavor; House"), {
    kind: "blocks",
    colors: [DUBSTEP, HOUSE],
  });
  assert.deepEqual(genrePalette("full flavour; Trance"), { kind: "blocks", colors: [TRANCE] });
});

test("Full Flavor leaves out EDM's grey, and with nothing else shows every colour", () => {
  assert.deepEqual(genrePalette("Electronic; Dubstep; Full Flavor"), {
    kind: "blocks",
    colors: [DUBSTEP],
  });
  assert.deepEqual(genrePalette("Electronic; Full Flavor"), {
    kind: "blocks",
    colors: ALL_GENRE_COLORS,
  });
});

test("Full Flavor with no other coloured genre shows every colour", () => {
  assert.deepEqual(genrePalette("Speedcore; Full Flavor"), {
    kind: "blocks",
    colors: ALL_GENRE_COLORS,
  });
  assert.equal(ALL_GENRE_COLORS.length, 12);
});
