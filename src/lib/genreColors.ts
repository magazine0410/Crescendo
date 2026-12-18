/* Genre colours for the Monstercat visualizer.

   The colours and the names that choose them come from marcopixel's
   monstercat-visualizer for Rainmeter (@Resources/variables.ini and
   @Resources/include/MeasureStyling.inc), with "Drum and Bass" added beside
   its "Drum & Bass":

   MIT License, Copyright (c) 2017 Marco Vockner
   https://github.com/marcopixel/monstercat-visualizer/blob/master/LICENSE

   This module imports nothing, so tests/frontend can load it on its own. */

/** Bars of a genre with no colour of its own. */
export const NO_GENRE_COLOR = "#dcdcdc";

/** How long each genre's colour shows when a song has several. */
export const GENRE_CYCLE_MS = 8000;

interface GenreRule {
  color: string;
  /** Lowercase; a genre is named by one of these, or contains one. */
  names: string[];
}

const RULES: GenreRule[] = [
  { color: "#e6ce00", names: ["electro"] },
  {
    color: "#c1c1c1",
    names: ["edm", "electronic", "breaks", "chillout", "bounce", "chill", "techno"],
  },
  { color: "#ea8c06", names: ["house", "electro house", "progressive house"] },
  { color: "#f21904", names: ["drum & bass", "drum and bass", "dnb"] },
  { color: "#8d04e1", names: ["dubstep"] },
  { color: "#f32188", names: ["drumstep", "halftime"] },
  { color: "#0b9757", names: ["glitch hop", "glitchhop", "moombahton"] },
  { color: "#8c0f27", names: ["trap"] },
  { color: "#007ee7", names: ["trance", "deep house", "psytrance"] },
  { color: "#019700", names: ["hard dance", "hardcore", "happy hardcore"] },
  {
    color: "#1cabb3",
    names: ["nu disco", "nudisco", "disco", "indie dance", "electro swing"],
  },
  { color: "#9a98fc", names: ["future", "future bass"] },
];

/** Every genre colour, in the order Monstercat's genre list gives them. */
export const ALL_GENRE_COLORS = RULES.map((rule) => rule.color);

/** EDM's colour is a grey much like NO_GENRE_COLOR, so Full Flavor leaves it
    out: "Electronic; Full Flavor" would otherwise be one grey block. */
const EDM_COLOR = RULES[1].color;

/** Separators inside one genre value, as in crescendo_core::genre. */
const SEPARATORS = /[,，/／⧸;；]/;

const FULL_FLAVOR = /^full flavou?r$/;

/** The genres a tag lists, trimmed and lowercased, blanks dropped. */
function genresOf(tag: string | null): string[] {
  if (!tag) return [];
  return tag
    .split(SEPARATORS)
    .map((genre) => genre.trim().toLowerCase())
    .filter(Boolean);
}

/** The colour of one lowercase genre name, or null. A name a rule lists
    exactly wins ("electro house" is House). Otherwise the rule name that ends
    last in it, as the main genre usually comes last ("future house" is
    House, "melodic dubstep" is Dubstep), the longer one when two end at the
    same place ("kawaii future bass" is Future Bass, not Future). */
export function colorOfGenre(genre: string): string | null {
  let best: { color: string; end: number; length: number } | null = null;
  for (const rule of RULES) {
    for (const name of rule.names) {
      if (genre === name) return rule.color;
      const at = genre.lastIndexOf(name);
      if (at < 0) continue;
      const end = at + name.length;
      if (!best || end > best.end || (end === best.end && name.length > best.length)) {
        best = { color: rule.color, end, length: name.length };
      }
    }
  }
  return best?.color ?? null;
}

/** What the bars show for a genre tag. `cycle` lists colours that take turns
    every GENRE_CYCLE_MS (one colour means it stays); `blocks` lists colours
    shown side by side, left to right, in equal groups of bars. */
export type GenrePalette =
  | { kind: "cycle"; colors: string[] }
  | { kind: "blocks"; colors: string[] };

export function genrePalette(tag: string | null): GenrePalette {
  const genres = genresOf(tag);
  const colors: string[] = [];
  let fullFlavor = false;
  for (const genre of genres) {
    if (FULL_FLAVOR.test(genre)) {
      fullFlavor = true;
      continue;
    }
    const color = colorOfGenre(genre);
    if (color && !colors.includes(color)) colors.push(color);
  }
  if (fullFlavor) {
    const shown = colors.filter((color) => color !== EDM_COLOR);
    return { kind: "blocks", colors: shown.length ? shown : [...ALL_GENRE_COLORS] };
  }
  return { kind: "cycle", colors: colors.length ? colors : [NO_GENRE_COLOR] };
}
