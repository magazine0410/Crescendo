/**
 * Mock backend used only in plain-browser dev (`npm run dev` without Tauri).
 * Generates a deterministic fake library big enough to exercise the
 * virtualized lists, and implements the same command surface as src-tauri.
 */
import type {
  Album,
  BrowseValue,
  Catalog,
  CatalogEntry,
  BrowseValuesResult,
  DirectoryStation,
  FacetFilter,
  FolderTree,
  CollectionInfo,
  LibraryFolder,
  PlaylistInfo,
  PlayContext,
  PluginInfo,
  PluginMenuControl,
  PluginMutationResult,
  PluginSnapshot,
  SortKey,
  Station,
  Track,
  TrackSort,
  WireBrowseMode,
} from "./api";
import packageInfo from "../../package.json";

const GENRES = ["Jazz", "Soundtrack", "Pop Rock", "Doujin", "Electronic", "Metal", null];
// [artist, artistsort] — sort tag only where the name is Japanese
const ARTISTS: [string, string | null][] = [
  ["Charlie Parker", null],
  ["Joe Hisaishi", null],
  ["Maroon 5", null],
  ["ZUN", null],
  ["Aphex Twin", null],
  ["Boards of Canada", null],
  ["Iron Maiden", null],
  ["上海アリス幻樂団", "Shanghai Alice Gengakudan"],
  ["幽閉サテライト", "Yuuhei Satellite"],
  ["Moby", null],
  // Credit two artists, so the Artist panel's split is visible in mock mode.
  ["Aphex Twin; Moby", null],
  ["ZUN feat. Moby", null],
];

const ALBUM_COUNT = 400;
const TRACKS_PER_ALBUM = 12;

// Grouping tags with semicolon-joined multi-theme variants, so the GROUPING
// "collapse multi-tagged" toggle has something to fold: the three `"Old Adam"
// Bar…` strings collapse to one umbrella, the two `Native Faith…` to another.
const GROUPINGS: (string | null)[] = [
  null,
  '"Old Adam" Bar',
  '"Old Adam" Bar; A Drunkard\'s Lemuria',
  '"Old Adam" Bar; Hangover of Bedfellows Dreaming Differently',
  "Native Faith",
  "Native Faith; Faith is for the Transient People",
  "U.N. Owen Was Her?",
];

let built = false;
const tracks: Track[] = [];
const albums: Album[] = [];
const playlists: PlaylistInfo[] = [
  { id: 1, name: "New Playlist", track_count: 27, total_duration_ms: 3_714_000, collection_id: null },
  { id: 2, name: "Chill", track_count: 14, total_duration_ms: 3_100_000, collection_id: null },
];
const collections: Pick<CollectionInfo, "id" | "name" | "collapsed">[] = [];
const playlistTracks = new Map<number, number[]>();
const queue: number[] = [];

const mockPluginPackage: PluginInfo = {
  id: "dev.crescendo.mock-personalizer",
  name: "Mock Personalizer",
  version: "1.0.0",
  description: "A browser-preview plugin used to exercise Crescendo's plugin manager.",
  authors: ["Crescendo"],
  license: "MIT",
  homepage: "https://example.invalid/crescendo-plugin",
  kind: "declarative",
  api_version: "1.0.0",
  min_crescendo_version: "0.8.0",
  package_hash: "43e8b6bdfb5f2bfef5f2f9cf70f719b2d686fa158ef72ed8a4d8b43a30193a20",
  enablement: "enabled",
  desired_enabled: true,
  loaded: true,
  compatible: true,
  compatibility_error: null,
  error: null,
  pending: null,
  settings: [
    {
      type: "boolean",
      key: "show_extra_detail",
      label: "Show extra detail",
      description: "Example live boolean setting.",
      default: true,
      value: true,
      affects_projection: false,
    },
    {
      type: "select",
      key: "density",
      label: "Density",
      description: "Example host-rendered select setting.",
      default: "comfortable",
      value: "comfortable",
      options: [
        { value: "compact", label: "Compact" },
        { value: "comfortable", label: "Comfortable" },
      ],
      affects_projection: false,
    },
  ],
  permissions: [],
  network_domains: [],
  grants_approved: true,
  commands: [],
  runtime_error: null,
  runtime_ready: true,
  runtime_unhealthy: false,
  diagnostics: [],
};

const mockGroupingPlugin: PluginInfo = {
  id: "dev.crescendo.primary-grouping",
  name: "Primary Grouping",
  version: "1.0.0",
  description: "Collapses multi-tagged grouping titles in the browser preview.",
  authors: ["Crescendo"],
  license: "MIT",
  homepage: "https://github.com/magazine0410/Crescendo",
  kind: "declarative",
  api_version: "1.0.0",
  min_crescendo_version: "0.8.0",
  package_hash: "bf986e4f9d78e60e6d22db26b58a4fa25dd4606905603ba0b6cb1e66e9fe655f",
  enablement: "enabled",
  desired_enabled: true,
  loaded: true,
  compatible: true,
  compatibility_error: null,
  error: null,
  pending: null,
  settings: [
    {
      type: "boolean",
      key: "collapse_multi_tagged_titles",
      label: "Collapse multi-tagged titles under their first grouping",
      description: "Browser mock of the text.first_segment contribution.",
      default: true,
      value: true,
      affects_projection: true,
    },
  ],
  permissions: [],
  network_domains: [],
  grants_approved: true,
  commands: [],
  runtime_error: null,
  runtime_ready: true,
  runtime_unhealthy: false,
  diagnostics: [],
};

const mockWasmPlugin: PluginInfo = {
  id: "dev.crescendo.wasm-demo",
  name: "Wasm Demo Tools",
  version: "0.2.0",
  description:
    "Browser mock of the sandboxed Wasm plugin: commands, capability approval, and runtime diagnostics.",
  authors: ["magazine"],
  license: "MIT",
  homepage: "https://github.com/magazine0410/Crescendo",
  kind: "wasm",
  api_version: "0.2.1",
  min_crescendo_version: "0.8.0",
  package_hash: "c0ffee000000000000000000000000000000000000000000000000000000dead",
  enablement: "enabled",
  desired_enabled: true,
  loaded: true,
  compatible: true,
  compatibility_error: null,
  error: null,
  pending: null,
  settings: [
    {
      type: "boolean",
      key: "demo_flag",
      label: "Demo flag",
      description: "Example live setting the component reads on demand.",
      default: false,
      value: false,
      affects_projection: false,
    },
  ],
  permissions: ["library.read", "storage"],
  network_domains: [],
  grants_approved: true,
  commands: ["identity", "settings", "storage_roundtrip", "library_summary"],
  runtime_error: null,
  runtime_ready: true,
  runtime_unhealthy: false,
  diagnostics: ["info: demo initialized with 1 live settings"],
};

let projectionRevision = 0;
let mockPlugins: PluginInfo[] = [
  structuredClone(mockGroupingPlugin),
  structuredClone(mockPluginPackage),
  structuredClone(mockWasmPlugin),
];

function groupingCollapseEnabled(): boolean {
  const plugin = mockPlugins.find(
    (candidate) => candidate.id === "dev.crescendo.primary-grouping" && candidate.loaded,
  );
  return Boolean(plugin?.settings[0]?.value);
}

/** The Wasm demo's host-rendered command action, shown on the CUSTOM tab
    while its tag is `composer`. It runs a command instead of toggling a
    setting, so it carries no tick. */
function wasmDemoMenuControls(): PluginMenuControl[] {
  const plugin = mockPlugins.find(
    (candidate) => candidate.id === "dev.crescendo.wasm-demo" && candidate.loaded,
  );
  if (!plugin) return [];
  return [
    {
      plugin_id: plugin.id,
      id: "log_library_summary",
      slot: "library.filter",
      label: "Log a library summary (Wasm demo)",
      target_tag: "composer",
      action: "run_command",
      setting_key: null,
      command: "library_summary",
      checked: null,
    },
  ];
}

function mockEnablement(plugin: PluginInfo): PluginInfo["enablement"] {
  if (plugin.pending?.operation === "uninstall") return "uninstall_pending";
  if (plugin.loaded) return plugin.desired_enabled ? "enabled" : "disable_pending";
  if (!plugin.desired_enabled) return "disabled";
  if (!plugin.compatible) return "incompatible";
  return plugin.grants_approved ? "enable_pending" : "awaiting_approval";
}

function pluginSnapshot(): PluginSnapshot {
  return {
    plugins: structuredClone(mockPlugins).map((plugin) => ({
      ...plugin,
      enablement: mockEnablement(plugin),
    })),
    loaded_plugin_ids: mockPlugins.filter((plugin) => plugin.loaded).map((plugin) => plugin.id),
    safe_mode: false,
    safe_mode_reason: null,
    errors: [],
    restart_required: mockPlugins.some((plugin) => {
      const enablement = mockEnablement(plugin);
      return plugin.pending !== null || enablement === "enable_pending" || enablement === "disable_pending";
    }),
    projection_revision: projectionRevision,
    playlist_exporters: [],
    menu_controls: groupingCollapseEnabled()
      ? [
          {
            plugin_id: "dev.crescendo.primary-grouping",
            id: "collapse_multi_tagged_titles",
            slot: "library.filter",
            label: "Collapse multi-tagged titles under their first grouping",
            target_tag: "grouping",
            action: "toggle_setting",
            setting_key: "collapse_multi_tagged_titles",
            command: null,
            checked: true,
          },
          ...wasmDemoMenuControls(),
        ]
      : mockPlugins.some(
            (candidate) => candidate.id === "dev.crescendo.primary-grouping" && candidate.loaded,
          )
        ? [
            {
              plugin_id: "dev.crescendo.primary-grouping",
              id: "collapse_multi_tagged_titles",
              slot: "library.filter",
              label: "Collapse multi-tagged titles under their first grouping",
              target_tag: "grouping",
              action: "toggle_setting",
              setting_key: "collapse_multi_tagged_titles",
              command: null,
              checked: false,
            },
            ...wasmDemoMenuControls(),
          ]
        : wasmDemoMenuControls(),
  };
}

/** The optional-plugin list as the signed index would describe it. */
function mockCatalog(): Catalog {
  const entry = (
    id: string,
    name: string,
    version: string,
    description: string,
    kind: "declarative" | "wasm",
    permissions: string[],
  ): CatalogEntry => {
    const installed = mockPlugins.find((plugin) => plugin.id === id)?.version ?? null;
    return {
      id,
      name,
      version,
      description,
      kind,
      api_version: kind === "wasm" ? "0.2.2" : "1.0.0",
      min_crescendo_version: "1.1.0",
      permissions,
      homepage: "https://github.com/magazine0410/crescendo-plugins",
      asset: `${id}-${version}.crescendo-plugin`,
      size: 4096,
      sha256: "0".repeat(64),
      installed_version: installed,
      status: installed
        ? installed === version
          ? { state: "up_to_date" }
          : { state: "update_available" }
        : { state: "not_installed" },
    };
  };
  return {
    release: "plugins-2026.11.17",
    plugins: [
      entry(
        "dev.crescendo.m3u-export",
        "M3U Export",
        "1.0.0",
        "Exports playlists as .m3u files that other players can open.",
        "wasm",
        ["playlists.read", "library.read", "library.paths"],
      ),
      entry(
        "dev.crescendo.primary-grouping",
        "Primary Grouping",
        "1.0.0",
        "Optionally collapses semicolon-separated grouping titles under their first value.",
        "declarative",
        [],
      ),
    ],
  };
}

function pluginMutation(changed: boolean, message: string | null): PluginMutationResult {
  return { changed, message, snapshot: pluginSnapshot() };
}

function build() {
  if (built) return;
  built = true;
  let id = 1;
  for (let a = 0; a < ALBUM_COUNT; a++) {
    const [artist, artistsort] = ARTISTS[a % ARTISTS.length];
    const jp = artistsort != null;
    const genre = GENRES[a % GENRES.length];
    const year = 1960 + (a % 60);
    const albumName = `Album ${a + 1} of ${artist}`;
    let total = 0;
    for (let t = 0; t < TRACKS_PER_ALBUM; t++) {
      const dur = 90_000 + ((a * 31 + t * 47) % 240) * 1000;
      total += dur;
      tracks.push({
        id: id++,
        path: `/mock/${a % 5 === 4 ? "Music 2" : "Music"}/${artist}/${albumName}/${t + 1}.flac`,
        title: jp ? `曲その${t + 1}（${albumName}）` : `Track ${t + 1} (${albumName})`,
        artist,
        album: albumName,
        albumartist: artist,
        titlesort: jp ? `Kyoku Sono ${t + 1} (${albumName})` : null,
        artistsort,
        albumartistsort: artistsort,
        genre,
        grouping: GROUPINGS[(a * 3 + t) % GROUPINGS.length],
        composer: artist,
        arranger: ARTISTS[(a + 1) % ARTISTS.length][0],
        lyricist: t % 3 === 0 ? null : artist,
        vocalist: jp ? artistsort : artist,
        catalognumber: `MOCK-${String(a + 1).padStart(3, "0")}`,
        event: `C${80 + (a % 12)}`,
        bpm: 80 + ((a * 7 + t * 3) % 90),
        track_no: t + 1,
        disc_no: 1,
        year,
        duration_ms: dur,
        format: "FLAC",
        album_id: a + 1,
        // A few rated tracks, so the star scale shows in `npm run dev`.
        rating: (a + t) % 5 === 0 ? (((a * 3 + t) % 10) + 1) / 2 : null,
        // Sprinkle some non-zero play counts so the "Plays: N" line is visible
        // in `npm run dev`.
        play_count: (a + t) % 3 === 0 ? ((a * 5 + t) % 4) + 1 : 0,
        // One gone-from-disk track inside each mock playlist, so the "File
        // missing" marking is visible. Kept to a couple of tracks because
        // these mock queries, unlike the backend's, do not filter missing
        // tracks out of the library views.
        missing: (a === 0 && t === 3) || (a === 3 && t === 5),
      });
    }
    albums.push({
      id: a + 1,
      album: albumName,
      albumartist: artist,
      albumartist_sort: artistsort,
      year,
      genre,
      track_count: TRACKS_PER_ALBUM,
      total_duration_ms: total,
    });
  }
  playlistTracks.set(1, tracks.slice(0, 27).map((t) => t.id));
  playlistTracks.set(2, tracks.slice(40, 54).map((t) => t.id));
}

let musicFolders = [
  { id: 1, path: "/mock/Music" },
  { id: 2, path: "/mock/Music 2" },
];
/** Ticks set against what a folder would inherit (backend `folder_rules`). */
const hiddenRules = new Map<string, boolean>();

const inFolder = (path: string, folder: string) =>
  path === folder || path.startsWith(`${folder}/`);

const parentFolder = (path: string) => path.slice(0, path.lastIndexOf("/"));

function folderHidden(folder: string): boolean {
  for (let at = folder; at; at = parentFolder(at)) {
    const rule = hiddenRules.get(at);
    if (rule !== undefined) return rule;
  }
  return false;
}

function setFolderHidden(folder: string, hidden: boolean) {
  for (const rule of [...hiddenRules.keys()]) if (inFolder(rule, folder)) hiddenRules.delete(rule);
  if (folderHidden(folder) !== hidden) hiddenRules.set(folder, hidden);
}

function musicFolder(id: unknown): { id: number; path: string } {
  const folder = musicFolders.find((f) => f.id === id);
  if (!folder) throw new Error("that folder is no longer one of the music folders");
  return folder;
}

/** A music folder and the folders in it, each parent before its contents. */
function foldersIn(root: string): string[] {
  const found = new Set([root]);
  for (const track of tracks) {
    if (!inFolder(track.path, root)) continue;
    for (let at = parentFolder(track.path); at !== root; at = parentFolder(at)) found.add(at);
  }
  const key = (path: string) => path.replaceAll("/", "\u0000");
  return [...found].sort((a, b) => (key(a) < key(b) ? -1 : 1));
}

const inLibrary = (t: Track) => !folderHidden(parentFolder(t.path));

function matches(t: Track, query: string | null | undefined): boolean {
  if (!inLibrary(t)) return false;
  if (!query || !query.trim()) return true;
  const q = query.toLowerCase();
  return [
    t.title,
    t.artist,
    t.album,
    t.albumartist,
    t.genre,
    t.titlesort,
    t.artistsort,
    t.albumartistsort,
  ].some((f) =>
    f?.toLowerCase().includes(q),
  );
}

/** Wire form of BrowseMode (see api.ts): a fixed mode name, or the custom tag. */
type WireMode = WireBrowseMode;

function browseCol(t: Track, mode: string): string {
  const v =
    mode === "genre" ? t.genre
    : mode === "artist" ? t.artist
    : mode === "album" ? t.album
    : mode === "albumartist" ? t.albumartist
    : null;
  return v ?? "";
}

/** Map a resolved custom tag to a Track field getter, mirroring the backend's
    browse_column whitelist over the mock's available columns. null = unbrowsable
    (→ empty value list). Integer columns stringify like the backend's TEXT cast. */
function customField(tag: string): ((t: Track) => string) | null {
  switch (tag.trim().toLowerCase()) {
    case "year":
    case "date": return (t) => (t.year != null ? String(t.year) : "");
    case "genre": return (t) => t.genre ?? "";
    case "artist": return (t) => t.artist ?? "";
    case "album": return (t) => t.album ?? "";
    case "albumartist": return (t) => t.albumartist ?? "";
    case "grouping": return (t) => t.grouping ?? "";
    case "title": return (t) => t.title ?? "";
    case "format":
    case "codec": return (t) => t.format ?? "";
    // Whole-minute duration bucket (mirrors the backend DURATION_BUCKET).
    case "duration":
    case "length": return (t) => String(Math.floor(t.duration_ms / 60000));
    case "track":
    case "tracknumber": return (t) => (t.track_no != null ? String(t.track_no) : "");
    case "disc":
    case "discnumber": return (t) => (t.disc_no != null ? String(t.disc_no) : "");
    case "rating": return (t) => (t.rating != null ? String(t.rating) : "");
    case "lastplayed":
    case "last_played": return lastPlayedBucket;
    case "playcount":
    case "play_count":
    case "plays": return (t) => String(t.play_count);
    default: return null;
  }
}

/** Stand-in play history for the dev backend, which records none: a track's id
    decides how long ago it was "last played", so the %lastplayed% buckets and
    the Last-played sort both have something to show. One track in six was never
    played (null). */
function mockDaysAgo(t: Track): number | null {
  const DAYS = [0, 3, 14, 100, 800, null] as const;
  return DAYS[t.id % 6];
}

/** Bucket number of a track's last play, mirroring last_played_bucket() in
    queries.rs: rolling day counts, narrowest span wins, "5" = never played. */
function lastPlayedBucket(t: Track): string {
  const d = mockDaysAgo(t);
  if (d == null) return "5";
  return String(d <= 0 ? 0 : d < 7 ? 1 : d < 30 ? 2 : d < 365 ? 3 : 4);
}

/** Primary theme of a grouping tag: text before the first ';' (trimmed). */
function firstSeg(v: string): string {
  const i = v.indexOf(";");
  return (i >= 0 ? v.slice(0, i) : v).trim();
}

const CJK_RE = /[぀-ヿ㐀-䶿一-鿿豈-﫿ｦ-ﾟ가-힯]/;

/** Fixed artist panels group by the label they show. When romanization is on,
    distinct CJK tags sharing a sort tag therefore become one selectable row. */
function artistBrowseKey(t: Track, mode: string, raw: string): string {
  if (!preferRomanized || !CJK_RE.test(raw)) return raw;
  const sort = mode === "artist" ? t.artistsort : t.albumartistsort;
  return sort || raw;
}

/** The value a track buckets under. The loaded grouping contribution can
    collapse it to its primary theme; custom modes still route through the
    resolved tag (unbrowsable tag → "", never selected in practice). */
function browseKey(t: Track, mode: WireMode): string {
  if (typeof mode === "object") {
    const f = customField(mode.custom);
    const v = f ? f(t) : "";
    return mode.custom.trim().toLowerCase() === "grouping" && groupingCollapseEnabled()
      ? firstSeg(v)
      : v;
  }
  const v = browseCol(t, mode);
  if (mode === "artist" || mode === "albumartist") return artistBrowseKey(t, mode, v);
  return v;
}

/** Separators inside one genre value, as in crescendo_core::genre. */
const GENRE_SEPARATORS = /[,，/／⧸;；]/;

/** Separators inside one artist value, as in crescendo_core::artist: these
    characters, and "feat." in any case unless it ends a Latin word. */
const ARTIST_SEPARATORS = ";；，、";

/** An artist value cut at each separator outside ( ) and （ ）. */
function splitArtists(v: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < v.length; i++) {
    const c = v[i];
    if (c === "(" || c === "（") depth++;
    else if (c === ")" || c === "）") depth = Math.max(0, depth - 1);
    else if (depth === 0 && ARTIST_SEPARATORS.includes(c)) {
      parts.push(v.slice(start, i));
      start = i + 1;
    } else if (
      depth === 0 &&
      v.slice(i, i + 5).toLowerCase() === "feat." &&
      !/[A-Za-z0-9]/.test(v[i - 1] ?? "")
    ) {
      parts.push(v.slice(start, i));
      start = i + 5;
      i += 4;
    }
  }
  parts.push(v.slice(start));
  return parts;
}

/** The rows a track counts under: one per genre or artist its value lists for
    the genre and artist facets (the combined value never shows), otherwise
    just its browse key. */
function browseKeys(t: Track, mode: WireMode): string[] {
  const v = browseKey(t, mode);
  const tag = typeof mode === "object" ? mode.custom.trim().toLowerCase() : mode;
  const split =
    tag === "genre" ? v.split(GENRE_SEPARATORS) : tag === "artist" ? splitArtists(v) : null;
  if (!split) return [v];
  const parts: string[] = [];
  for (const p of split.map((s) => s.trim())) {
    if (p && !parts.includes(p)) parts.push(p);
  }
  return parts.length > 0 ? parts : [""];
}

/** Track-list filter: search query AND every left-panel category's selection
    (a track matches a category when any of its values is one of the
    multi-selected ones). */
function trackListMatch(t: Track, args: Record<string, unknown>): boolean {
  if (!matches(t, args.query as string | null | undefined)) return false;
  const filters = (args.filters as FacetFilter[] | null | undefined) ?? [];
  return filters.every(
    ({ mode, values }) =>
      values.length === 0 || browseKeys(t, mode).some((v) => values.includes(v)),
  );
}

/** The track ids a context names, resolved exactly like the view does —
    matching the selected values and the search — or an album's tracks. */
function resolveContext(raw: unknown): number[] {
  const ctx = raw as {
    type?: string;
    id?: number;
    filters?: FacetFilter[];
    query?: string | null;
    projection_revision?: number;
  };
  if (
    (ctx.type === "library_view" || ctx.type === "value_tracks") &&
    ctx.projection_revision !== projectionRevision
  ) {
    throw { kind: "stale_projection", current_revision: projectionRevision };
  }
  if (ctx.type === "album")
    return tracks.filter((t) => t.album_id === ctx.id && inLibrary(t)).map((t) => t.id);
  return tracks
    .filter((t) => trackListMatch(t, { query: ctx.query, filters: ctx.filters }))
    .map((t) => t.id);
}

function requireProjection(args: Record<string, unknown>) {
  if (args.projectionRevision !== projectionRevision) {
    throw { kind: "stale_projection", current_revision: projectionRevision };
  }
}

/** Mirror the backend LIBRARY_SORT so the dev track list groups by album. */
function libSort(a: Track, b: Track): number {
  return (
    (a.albumartist ?? "").localeCompare(b.albumartist ?? "") ||
    (a.year ?? 0) - (b.year ?? 0) ||
    (a.album ?? "").localeCompare(b.album ?? "") ||
    (a.disc_no ?? 0) - (b.disc_no ?? 0) ||
    (a.track_no ?? 0) - (b.track_no ?? 0) ||
    a.path.localeCompare(b.path)
  );
}

/** Mirrors the backend `prefer_romanized` pref (default on), which decides
    whether ordering follows the romanized *sort tags. `prefs_set` keeps it
    current; the dev backend stores nothing else. */
let preferRomanized = true;

/** Mirrors the backend `lyrics_online` pref (default on). The mock track has
    no sidecar file or embedded tag, so switching it off leaves it with no
    lyrics at all — same as the real backend would. */
let lyricsOnline = true;
const mockHistoryStart = Math.floor(Date.now() / 1000);

/** Sort key of a title: the romanized tag only while it is what the row shows. */
function titleKey(t: Track): string {
  return (preferRomanized ? t.titlesort || t.title : t.title) || "";
}

/** One explicit sort key's comparison (mirrors queries.rs sort_key_sql). */
function keyCmp(a: Track, b: Track, key: SortKey): number {
  switch (key) {
    case "year": return (a.year ?? 0) - (b.year ?? 0);
    case "duration": return a.duration_ms - b.duration_ms;
    case "title":
      return titleKey(a).localeCompare(titleKey(b));
    case "albumartist": return (a.albumartist ?? "").localeCompare(b.albumartist ?? "");
    case "artist": return (a.artist ?? "").localeCompare(b.artist ?? "");
    case "album": return (a.album ?? "").localeCompare(b.album ?? "");
    case "genre": return (a.genre ?? "").localeCompare(b.genre ?? "");
    case "grouping": return (a.grouping ?? "").localeCompare(b.grouping ?? "");
    // Ascending = oldest first; a track that was never played has no time at
    // all and sorts below every real one (SQLite puts NULLs first ascending).
    case "lastplayed": {
      const at = (t: Track) => {
        const d = mockDaysAgo(t);
        return d == null ? -Infinity : -d;
      };
      return at(a) === at(b) ? 0 : at(a) < at(b) ? -1 : 1;
    }
  }
}

/** Track-list comparator honoring the explicit sort (mirrors queries.rs
    order_sql): chosen key(s) with their directions (secondary follows the
    primary unless set on its own), then libSort for remaining ties (keys
    compared equal already, so no filtering needed). */
function viewSort(args: Record<string, unknown>): (a: Track, b: Track) => number {
  const s = args.sort as TrackSort | null | undefined;
  if (!s) return libSort;
  const dir = s.descending ? -1 : 1;
  const secDir = (s.secondary_descending ?? s.descending) ? -1 : 1;
  return (a, b) => {
    let c = dir * keyCmp(a, b, s.key);
    if (c === 0 && s.secondary && s.secondary !== s.key)
      c = secDir * keyCmp(a, b, s.secondary);
    return c || libSort(a, b);
  };
}

export async function mockCall<T>(cmd: string, args: Record<string, unknown>): Promise<T> {
  build();
  const query = args.query as string | null | undefined;
  switch (cmd) {
    case "library_stats": {
      const shown = tracks.filter(inLibrary);
      return {
        tracks: shown.length,
        albums: new Set(shown.map((t) => t.album_id)).size,
        total_duration_ms: shown.reduce((s, t) => s + t.duration_ms, 0),
        formats: { FLAC: shown.length },
      } as T;
    }
    case "library_folders":
      return musicFolders.map((folder) => {
        const hidden = folderHidden(folder.path);
        const mixed = foldersIn(folder.path).some((inside) => folderHidden(inside) !== hidden);
        return { ...folder, state: mixed ? "mixed" : hidden ? "hidden" : "shown" };
      }) as LibraryFolder[] as T;
    case "library_folder_add": {
      // No folder chooser here: bring back a removed one.
      const path = ["/mock/Music", "/mock/Music 2"].find(
        (folder) => !musicFolders.some((f) => f.path === folder),
      );
      if (!path) throw new Error("Open Crescendo's desktop app to add other folders.");
      musicFolders = [...musicFolders, { id: Date.now(), path }];
      setFolderHidden(path, false);
      return undefined as T;
    }
    case "library_folder_remove": {
      const { id, path } = musicFolder(args.id);
      musicFolders = musicFolders.filter((f) => f.id !== id);
      setFolderHidden(path, true);
      return undefined as T;
    }
    case "library_folder_set_shown": {
      const { path } = musicFolder(args.id);
      setFolderHidden(args.folder ? `${path}/${args.folder}` : path, !args.shown);
      return undefined as T;
    }
    case "library_folder_tree": {
      const { path } = musicFolder(args.id);
      return {
        path,
        folders: foldersIn(path).map((folder) => ({
          name: folder.slice(folder.lastIndexOf("/") + 1),
          depth: folder.split("/").length - path.split("/").length,
          shown: !folderHidden(folder),
        })),
      } as FolderTree as T;
    }
    case "browse_values": {
      const mode = args.mode as WireMode;
      // Unresolvable custom tag → empty list (mirrors the backend).
      if (typeof mode === "object" && customField(mode.custom) === null) {
        return {
          projection_revision: projectionRevision,
          values: [],
        } as BrowseValuesResult as T;
      }
      const counts = new Map<string, number>();
      for (const t of tracks) {
        if (!matches(t, query)) continue;
        for (const v of browseKeys(t, mode)) counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      // Duration buckets order numerically ("10" after "3") and play counts do
      // the same in reverse (most played first), like the backend.
      const tag =
        typeof mode === "object" ? mode.custom.trim().toLowerCase() : "";
      const numeric = ["duration", "length"].includes(tag);
      const descending = ["playcount", "play_count", "plays"].includes(tag);
      const values = [...counts.entries()]
        .map(([value, count]): BrowseValue => ({ value, count, sort_value: null }))
        .sort((a, b) =>
          numeric
            ? Number(a.value) - Number(b.value)
            : descending
              ? Number(b.value) - Number(a.value)
              : a.value.localeCompare(b.value),
        );
      return { projection_revision: projectionRevision, values } as BrowseValuesResult as T;
    }
    case "browse_albums": {
      requireProjection(args);
      const ids = new Set<number>();
      for (const t of tracks) {
        if (trackListMatch(t, args) && t.album_id != null) ids.add(t.album_id);
      }
      return albums.filter((a) => ids.has(a.id)) as T;
    }
    case "album_tracks":
      return tracks.filter((t) => t.album_id === (args.albumId as number) && inLibrary(t)) as T;
    case "track_count":
      requireProjection(args);
      return tracks.filter((t) => trackListMatch(t, args)).length as T;
    case "tracks_range": {
      requireProjection(args);
      const filtered = tracks.filter((t) => trackListMatch(t, args)).sort(viewSort(args));
      const offset = args.offset as number;
      const limit = args.limit as number;
      return filtered.slice(offset, offset + limit) as T;
    }
    case "album_by_id":
      return (albums.find(
        (a) => a.id === args.albumId && tracks.some((t) => t.album_id === a.id && inLibrary(t)),
      ) ?? null) as T;
    case "track_groups": {
      requireProjection(args);
      const filtered = tracks.filter((t) => trackListMatch(t, args)).sort(viewSort(args));
      const groups: {
        album_id: number | null;
        album: string | null;
        artist: string | null;
        artist_sort: string | null;
        year: number | null;
        count: number;
      }[] = [];
      let cur: (typeof groups)[number] | null = null;
      for (const t of filtered) {
        if (!cur || cur.album_id !== t.album_id) {
          cur = {
            album_id: t.album_id,
            album: t.album,
            artist: t.albumartist ?? t.artist,
            artist_sort: t.albumartistsort ?? t.artistsort,
            year: t.year,
            count: 0,
          };
          groups.push(cur);
        }
        cur.count++;
      }
      return groups as T;
    }
    case "track_index": {
      requireProjection(args);
      const filtered = tracks.filter((t) => trackListMatch(t, args)).sort(viewSort(args));
      const idx = filtered.findIndex((t) => t.id === (args.trackId as number));
      return (idx < 0 ? null : idx) as T;
    }
    case "search_highlight": {
      // Crude stand-in for the real parser: split on spaces outside quotes and
      // brackets, then per term an unbalanced quote = invalid, any operator =
      // syntax. Offsets are UTF-8 bytes, as the Rust side reports them.
      const q = args.query as string;
      const bytes = (s: string) => new TextEncoder().encode(s).length;
      const spans: { start: number; end: number; kind: string }[] = [];
      let depth = 0;
      let quoted = false;
      let from = -1;
      for (let i = 0; i <= q.length; i++) {
        const c = q[i];
        if (c === '"') quoted = !quoted;
        if (!quoted && (c === "(" )) depth++;
        if (!quoted && c === ")") depth = Math.max(0, depth - 1);
        const breaks = i === q.length || (/\s/.test(c) && !quoted && depth === 0);
        if (breaks) {
          if (from >= 0) {
            const term = q.slice(from, i);
            const kind = (term.match(/"/g) ?? []).length % 2 !== 0 || depth > 0
              ? "invalid"
              : /[=#&|!/<>]|"/.test(term)
                ? "syntax"
                : "plain";
            spans.push({ start: bytes(q.slice(0, from)), end: bytes(q.slice(0, i)), kind });
            from = -1;
          }
        } else if (from < 0) from = i;
      }
      return spans as T;
    }
    case "file_drag_start":
      // Browser preview cannot initiate an OS file drag; keep direct mock API
      // calls harmless and the command surface synchronized with Tauri.
      return { count: 1, truncated: false } as T;
    case "playlist_list":
      return playlists as T;
    case "playlist_tracks": {
      const ids = playlistTracks.get(args.id as number) ?? [];
      return ids.map((id) => tracks[id - 1]).filter(Boolean) as T;
    }
    case "collection_list":
      return collections.map((c) => {
        const members = playlists.filter((p) => p.collection_id === c.id);
        return {
          ...c,
          playlist_count: members.length,
          // Plain sum: a track in two member playlists counts twice.
          track_count: members.reduce((s, p) => s + p.track_count, 0),
          total_duration_ms: members.reduce((s, p) => s + p.total_duration_ms, 0),
        };
      }) as T;
    case "collection_set": {
      const ids = args.playlistIds as number[];
      const name = (args.name as string).trim();
      let target: number | null = null;
      if (name) {
        const found = collections.find((c) => c.name.toLowerCase() === name.toLowerCase());
        target = found ? found.id : Math.max(0, ...collections.map((c) => c.id)) + 1;
        if (!found) collections.push({ id: target, name, collapsed: false });
      }
      for (const p of playlists) if (ids.includes(p.id)) p.collection_id = target;
      // Drop collections that have no members left, as the backend does.
      for (let i = collections.length - 1; i >= 0; i--) {
        if (!playlists.some((p) => p.collection_id === collections[i].id)) collections.splice(i, 1);
      }
      return target as T;
    }
    case "collection_rename": {
      const c = collections.find((c) => c.id === args.id);
      if (c) c.name = (args.name as string).trim();
      return undefined as T;
    }
    case "collection_delete": {
      const i = collections.findIndex((c) => c.id === args.id);
      if (i >= 0) collections.splice(i, 1);
      for (const p of playlists) if (p.collection_id === args.id) p.collection_id = null;
      return undefined as T;
    }
    case "collection_set_collapsed": {
      const c = collections.find((c) => c.id === args.id);
      if (c) c.collapsed = args.collapsed as boolean;
      return undefined as T;
    }
    case "playlist_create": {
      const id = Math.max(0, ...playlists.map((p) => p.id)) + 1;
      playlists.push({ id, name: args.name as string, track_count: 0, total_duration_ms: 0, collection_id: null });
      playlistTracks.set(id, []);
      return id as T;
    }
    case "playlist_tracks_multi": {
      const ids = args.ids as number[];
      return ids.map((id) => ({
        playlist_id: id,
        tracks: (playlistTracks.get(id) ?? []).map((t) => tracks[t - 1]).filter(Boolean),
      })) as T;
    }
    case "playlists_set_order": {
      const ids = args.ids as number[];
      const rank = new Map(ids.map((id, i) => [id, i]));
      // Unlisted playlists keep their place at the end, as in the backend.
      playlists.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
      return undefined as T;
    }
    case "playlist_rename": {
      const p = playlists.find((p) => p.id === args.id);
      if (p) p.name = args.name as string;
      return undefined as T;
    }
    case "playlist_delete": {
      const i = playlists.findIndex((p) => p.id === args.id);
      if (i >= 0) playlists.splice(i, 1);
      return undefined as T;
    }
    case "playlist_add_tracks": {
      const id = args.id as number;
      const ids = playlistTracks.get(id) ?? [];
      const present = new Set(ids);
      for (const tid of args.trackIds as number[]) {
        if (!present.has(tid)) {
          ids.push(tid);
          present.add(tid);
        }
      }
      playlistTracks.set(id, ids);
      const p = playlists.find((p) => p.id === id);
      if (p) {
        p.track_count = ids.length;
        p.total_duration_ms = ids.reduce((s, t) => s + (tracks[t - 1]?.duration_ms ?? 0), 0);
      }
      return undefined as T;
    }
    // The browser has no filesystem, so a dropped path can only be reported
    // back as "not audio" — enough to keep the UI path exercised.
    case "playlist_add_paths":
      return { added: 0, duplicates: 0, imported: 0, failed: [] } as T;
    case "playlist_remove_tracks": {
      const id = args.id as number;
      const current = playlistTracks.get(id) ?? [];
      const gone = new Set(
        (args.items as [number, number][])
          .filter(([position, trackId]) => current[position] === trackId)
          .map(([position]) => position),
      );
      const ids = current.filter((_, i) => !gone.has(i));
      playlistTracks.set(id, ids);
      const p = playlists.find((p) => p.id === id);
      if (p) {
        p.track_count = ids.length;
        p.total_duration_ms = ids.reduce((s, t) => s + (tracks[t - 1]?.duration_ms ?? 0), 0);
      }
      return undefined as T;
    }
    case "track_playlist_ids": {
      const tid = args.trackId as number;
      const out: number[] = [];
      for (const [pid, ids] of playlistTracks) if (ids.includes(tid)) out.push(pid);
      return out as T;
    }
    case "queue_add":
      queue.push(...(args.trackIds as number[]));
      return undefined as T;
    case "queue_remove": {
      const items = args.items as [number, number][];
      for (const [position, id] of [...items].sort((a, b) => b[0] - a[0])) {
        if (queue[position] === id) queue.splice(position, 1);
      }
      return undefined as T;
    }
    case "queue_clear":
      queue.length = 0;
      return undefined as T;
    case "queue_list":
      return queue.map((id) => tracks[id - 1]).filter(Boolean) as T;
    case "plugin_list":
      return pluginSnapshot() as T;
    case "plugin_catalog":
      return mockCatalog() as T;
    case "plugin_catalog_install":
      throw new Error("Installing from the plugin list needs the desktop app.");
    case "plugin_choose_install": {
      const plugin = mockPlugins[0];
      if (!plugin) {
        const installed = structuredClone(mockPluginPackage);
        installed.desired_enabled = false;
        installed.loaded = false;
        mockPlugins.push(installed);
        return pluginMutation(true, `${installed.name} was installed disabled.`) as T;
      }
      plugin.pending = { operation: "update", target_version: "1.1.0" };
      return pluginMutation(true, `${plugin.name} will update after Crescendo restarts.`) as T;
    }
    case "plugin_set_enabled": {
      const plugin = mockPlugins.find((candidate) => candidate.id === args.pluginId);
      if (!plugin) throw new Error("Plugin is not installed");
      const enabled = args.enabled as boolean;
      const changed = plugin.desired_enabled !== enabled;
      plugin.desired_enabled = enabled;
      return pluginMutation(
        changed,
        changed
          ? enabled === plugin.loaded
            ? `The pending change was cancelled; ${plugin.name} remains ${enabled ? "enabled" : "disabled"}.`
            : `${plugin.name} will be ${enabled ? "enabled" : "disabled"} after Crescendo restarts.`
          : null,
      ) as T;
    }
    case "plugin_set_setting": {
      const plugin = mockPlugins.find((candidate) => candidate.id === args.pluginId);
      const setting = plugin?.settings.find((candidate) => candidate.key === args.key);
      if (!plugin || !setting) throw new Error("Plugin setting is not declared");
      const changed = setting.value !== args.value;
      setting.value = args.value as never;
      if (changed && plugin.loaded && setting.affects_projection) projectionRevision++;
      return pluginMutation(changed, null) as T;
    }
    case "plugin_uninstall": {
      const plugin = mockPlugins.find((candidate) => candidate.id === args.pluginId);
      if (!plugin) throw new Error("Plugin is not installed");
      if (plugin.loaded) {
        plugin.desired_enabled = false;
        plugin.pending = { operation: "uninstall", target_version: null };
        return pluginMutation(true, `${plugin.name} will be uninstalled after Crescendo restarts.`) as T;
      }
      mockPlugins = mockPlugins.filter((candidate) => candidate.id !== plugin.id);
      return pluginMutation(true, `${plugin.name} was uninstalled.`) as T;
    }
    case "plugin_restart_app":
      mockPlugins = mockPlugins
        .filter((plugin) => plugin.pending?.operation !== "uninstall")
        .map((plugin) => ({
          ...plugin,
          version: plugin.pending?.target_version ?? plugin.version,
          pending: null,
          loaded: plugin.desired_enabled,
        }));
      return undefined as T;
    case "plugin_approve_grants": {
      const plugin = mockPlugins.find((candidate) => candidate.id === args.pluginId);
      if (!plugin || plugin.permissions.length === 0) {
        throw new Error("Plugin requests no capabilities");
      }
      plugin.grants_approved = true;
      return pluginMutation(
        true,
        `Capabilities approved for ${plugin.name} ${plugin.version}. Enable the plugin and restart to apply.`,
      ) as T;
    }
    case "plugin_invoke": {
      const plugin = mockPlugins.find(
        (candidate) => candidate.id === args.pluginId && candidate.loaded,
      );
      if (!plugin || !plugin.commands.includes(args.commandId as string)) {
        throw new Error("Plugin command is not declared");
      }
      switch (args.commandId) {
        case "settings":
          return {
            count: plugin.settings.length,
            keys: plugin.settings.map((setting) => setting.key),
          } as T;
        case "storage_roundtrip":
          return { stored: (args.input as { value?: string }).value ?? null } as T;
        case "library_summary":
          return { total: tracks.length, first_title: tracks[0]?.title ?? null } as T;
        default:
          return structuredClone(args.input) as T;
      }
    }
    case "prefs_get_all":
      return {} as T;
    case "prefs_set":
      if (args.key === "prefer_romanized") {
        const next = args.value !== "false";
        if (preferRomanized !== next) projectionRevision++;
        preferRomanized = next;
      }
      if (args.key === "lyrics_online") lyricsOnline = args.value !== "false";
      return {
        projection_revision: projectionRevision,
        projection_changed: args.key === "prefer_romanized",
      } as T;
    case "about_info":
      return {
        version: packageInfo.version,
        repository_url: "https://github.com/magazine0410/Crescendo",
        dependencies: [
          { name: "Tauri", version: "2.11.5" },
          { name: "Tauri JS API", version: "2.11.1" },
          { name: "Tauri Dialog", version: "2.7.2" },
          { name: "Tauri Opener", version: "2.5.4" },
          { name: "Svelte", version: "5.56.6" },
          { name: "SvelteKit", version: "2.70.0" },
          { name: "Vite", version: "6.4.3" },
          { name: "GStreamer bindings", version: "0.24.5" },
          { name: "projectM WebAssembly", version: "4.1.5" },
          { name: "Tokio", version: "1.53.0" },
          { name: "rusqlite", version: "0.32.1" },
          { name: "Lofty", version: "0.22.4" },
          { name: "image", version: "0.25.10" },
          { name: "ureq", version: "2.12.1" },
          { name: "SemVer", version: "1.0.28" },
          { name: "SHA-2", version: "0.10.9" },
          { name: "ZIP", version: "2.4.2" },
          { name: "walkdir", version: "2.5.0" },
          { name: "regex", version: "1.13.1" },
          { name: "Serde", version: "1.0.229" },
          { name: "Wasmtime", version: "48.0.1" },
        ],
      } as T;
    case "update_check":
      return {
        current_version: packageInfo.version,
        available: true,
        latest_version: "0.8.0",
        release_notes:
          "- Add: Example release notes for the browser preview.\n- Fix: Update packages are cached when installation is cancelled.",
        package_name: "Crescendo_0.8.0_amd64.deb",
        downloaded: false,
      } as T;
    case "update_install":
      await new Promise((resolve) => setTimeout(resolve, 700));
      return { version: args.version as string, package_removed: true } as T;
    case "update_restart":
      window.location.reload();
      return undefined as T;
    case "player_set_spectrum_enabled":
      return undefined as T;
    // The projectM commands (player_set_projectm_enabled,
    // player_take_projectm_pcm, projectm_choose_folder, projectm_restore_folder, projectm_load_preset,
    // projectm_load_asset) have no mock on purpose: every call site is behind
    // an `isTauri` guard, and the Visualizer tab drives its own preview audio
    // in the browser. Add mocks here if any of those guards ever go away.
    case "waveform_get": {
      // Synthetic loudness envelope so the waveform is visible in `npm run dev`.
      const n = 500;
      const out: number[] = [];
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const env = Math.sin(t * Math.PI); // fade in/out over the track
        const detail = 0.45 + 0.55 * Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.11));
        out.push(Math.round(env * detail * 255));
      }
      return out as T;
    }
    case "artist_info":
      return null as T;
    case "track_credits": {
      // A sample vocalist profile whenever the vocalist is not the album
      // artist, so the credit sections are visible in `npm run dev`.
      const { albumartist, vocalist } = args as { albumartist: string | null; vocalist: string | null };
      if (!vocalist || vocalist === albumartist) return [] as T;
      return [
        {
          role: "vocalist",
          name: vocalist,
          sort: null,
          info: {
            name: vocalist,
            bio: {
              source: "TouhouDB",
              text: `${vocalist} is a singer known for doujin vocal arrangements. This mock profile stands in for one from a profile site.`,
              url: "https://touhoudb.com/Ar/1",
            },
            listeners: 12_345,
            playcount: 678_901,
            tags: [],
            similar: [],
          },
        },
      ] as T;
    }
    case "listenbrainz_status":
      // A connected account, so Song history's ListenBrainz marks are
      // visible in `npm run dev`.
      return { username: "preview", enabled: false, suspended: false, pending: 0, error: null } as T;
    case "listenbrainz_connect":
    case "listenbrainz_set_enabled":
    case "listenbrainz_disconnect":
      throw new Error("Account connection is available in the desktop app.");
    case "discogs_status":
      return null as T;
    case "discogs_set_token":
      throw new Error("The Discogs token is saved by the desktop app.");
    case "track_set_rating": {
      const { trackId, rating } = args as { trackId: number; rating: number | null };
      if (rating != null && !(rating >= 0.5 && rating <= 5 && Number.isInteger(rating * 2)))
        throw new Error("a rating must be a whole or half number of stars from 0.5 to 5");
      const track = tracks.find((track) => track.id === trackId);
      if (!track) throw new Error(`track ${trackId} is not in the library`);
      track.rating = rating;
      return undefined as T;
    }
    case "song_history": {
      // The newest 20 plays are from after the move to ListenBrainz; of the
      // older ones, two in three have a saved Last.fm page.
      const before = (args as { before?: number } | undefined)?.before ?? 121;
      return Array.from({ length: 120 }, (_, i) => {
        const track = tracks[i % tracks.length];
        const lastfm = i >= 20;
        return {
          id: 120 - i,
          played_at: mockHistoryStart - (i < 20 ? i * 210 : i * 86400),
          track,
          service: lastfm ? "lastfm" : "listenbrainz",
          url: lastfm && track.id % 3 !== 0 ? "https://www.last.fm/music/Cher/_/Believe" : null,
        };
      }).filter(row => row.id < before).slice(0, 50) as T;
    }
    case "listenbrainz_links": {
      const { trackIds } = args as { trackIds: number[] };
      const urls: Record<number, string> = {};
      for (const id of trackIds) {
        if (id % 3 !== 0) urls[id] = "https://listenbrainz.org/track/e97f805a-ab48-4c52-855e-07049142113d/";
      }
      return { urls, failed: false } as T;
    }
    case "open_info_link":
      window.open((args as { url: string }).url, "_blank", "noopener,noreferrer");
      return undefined as T;
    case "lyrics_for_track": {
      if (!lyricsOnline) return null as T;
      // Long enough to scroll, and timed across the mock track's 3:04 so the
      // synced view actually follows along in the browser preview.
      const verse = [
        "Sukoshi no kaze ni fukare",
        "Sukoshi no ame ni utare",
        "Toki no sugiyuku mama ni",
        "Ikiru koto no imi o shiru",
        "",
        "Yagate yoru ga akete",
        "Asahi ga mado o terasu",
      ];
      const lines = Array.from({ length: 4 }, (_, verseNo) =>
        verse.map((text, i) => ({ ms: (verseNo * verse.length + i) * 6000, text })),
      ).flat();
      return { text: lines.map((l) => l.text).join("\n").trim(), lines, source: "Mock" } as T;
    }
    case "autostart_get":
      return false as T;
    case "autostart_set":
      return undefined as T;
    case "scan_start":
    case "scan_cancel":
      return undefined as T;
    case "scan_running":
      return false as T;
    case "tag_edit_open":
      throw new Error("Open Crescendo's desktop app to launch Forte.");
    case "player_play_context": {
      const ctx = args.ctx as PlayContext;
      if (
        (ctx.type === "library_view" || ctx.type === "value_tracks") &&
        ctx.projection_revision !== projectionRevision
      ) {
        throw { kind: "stale_projection", current_revision: projectionRevision };
      }
      if (args.startTrackId != null) {
        const id = args.startTrackId as number;
        let present: boolean;
        if (ctx.type === "album") {
          present = tracks.some((track) => track.id === id && track.album_id === ctx.id);
        } else if (ctx.type === "library_view" || ctx.type === "value_tracks") {
          present = tracks.some((track) => track.id === id && trackListMatch(track, ctx));
        } else {
          const ids = "ids" in ctx ? ctx.ids : [ctx.id];
          const track = tracks.find((track) => track.id === id);
          present = ids.some((pid) => playlistTracks.get(pid)?.includes(id)) &&
            !!track && (!("query" in ctx) || [track.title, track.artist, track.album, track.albumartist, track.genre,
              track.titlesort, track.artistsort, track.albumartistsort]
              .filter(Boolean).join("\u001f").toLowerCase().includes(ctx.query.trim().toLowerCase()));
        }
        if (!present) throw { kind: "operation", message: "the selected track is no longer in this view" };
      }
      return undefined as T;
    }
    case "queue_add_context": {
      const ids = resolveContext(args.ctx);
      queue.push(...ids);
      return ids.length as T;
    }
    case "playlist_add_context": {
      const ids = resolveContext(args.ctx);
      await mockCall("playlist_add_tracks", { id: args.id, trackIds: ids });
      return ids.length as T;
    }
    case "playlist_export":
      throw new Error("Exporting playlists needs the desktop app.");
    case "radio_stations":
      return structuredClone(mockStations) as T;
    case "radio_search": {
      const q = args.search as { name: string; tag: string; countrycode: string; offset: number };
      const name = q.name.trim().toLowerCase();
      const found = mockDirectory.filter(
        (s) =>
          (!name || s.name.toLowerCase().includes(name)) &&
          (!q.tag || (s.tags ?? "").split(",").includes(q.tag)) &&
          (!q.countrycode || s.countrycode === q.countrycode),
      );
      return structuredClone(found.slice(q.offset, q.offset + 100)) as T;
    }
    case "radio_countries":
      return [
        { code: "JP", name: "Japan", stations: 3 },
        { code: "US", name: "The United States Of America", stations: 4 },
        { code: "DE", name: "Germany", stations: 2 },
        { code: "FR", name: "France", stations: 1 },
      ] as T;
    case "radio_tags":
      return ["ambient", "anime", "jazz", "rock", "touhou", "news", "electronic"].map((name) => ({
        name,
        stations: mockDirectory.filter((s) => (s.tags ?? "").split(",").includes(name)).length,
      })) as T;
    case "radio_save": {
      const found = mockDirectory.find((s) => s.uuid === args.uuid);
      if (!found) throw new Error("the directory has no such station");
      const saved = mockStations.find((s) => s.uuid === found.uuid);
      if (saved) return structuredClone(saved) as T;
      const station: Station = { id: nextStationId++, ...found };
      mockStations.push(station);
      return structuredClone(station) as T;
    }
    case "radio_add_url": {
      const url = String(args.url ?? "").trim();
      if (!/^https?:\/\/\S+/.test(url)) throw new Error("a station address must start with http:// or https://");
      const name = String(args.name ?? "").trim();
      if (!name) throw new Error("a station needs a name");
      const station: Station = {
        id: nextStationId++, name, stream_url: url, homepage: null, logo: null,
        tags: null, country: null, codec: null, bitrate: null, uuid: null,
      };
      mockStations.push(station);
      return structuredClone(station) as T;
    }
    case "radio_rename": {
      const station = mockStations.find((s) => s.id === args.id);
      if (station) station.name = String(args.name).trim() || station.name;
      return undefined as T;
    }
    case "radio_remove":
      mockStations = mockStations.filter((s) => s.id !== args.id);
      return undefined as T;
    case "player_play_station": {
      const station =
        args.id != null
          ? mockStations.find((s) => s.id === args.id)
          : mockDirectory.find((s) => s.uuid === args.uuid);
      if (!station) throw new Error("no such station");
      return {
        id: "id" in station ? station.id : null,
        uuid: station.uuid,
        name: station.name,
        logo: station.logo,
        homepage: station.homepage,
        artist: "Shibayan",
        title: "Desert Years",
        codec: station.codec,
        bitrate: station.bitrate,
        buffering: null,
        connecting: false,
      } as T;
    }
    case "lyrics_for_song":
      return null as T;
    case "player_jump_to":
    case "player_set_rate":
      return undefined as T;
    default:
      console.warn(`mockCall: unhandled command ${cmd}`, args);
      return undefined as T;
  }
}

function mockDirectoryStation(
  uuid: string, name: string, tags: string, countrycode: string, country: string,
  codec: string, bitrate: number,
): DirectoryStation {
  return {
    uuid, name, stream_url: `https://stream.example/${uuid}`, homepage: `https://${uuid}.example/`,
    logo: null, tags, country, countrycode, codec, bitrate,
  };
}

/** A small stand-in for the Radio Browser directory, for `npm run dev`. */
const mockDirectory: DirectoryStation[] = [
  mockDirectoryStation("gensokyo", "Gensokyo Radio", "anime,touhou", "JP", "Japan", "MP3", 256),
  mockDirectoryStation("j1hits", "J1 Hits", "anime,jpop", "JP", "Japan", "AAC", 128),
  mockDirectoryStation("touhou-mix", "Touhou Mix Radio", "touhou,electronic", "JP", "Japan", "MP3", 192),
  mockDirectoryStation("paradise", "Radio Paradise", "rock,eclectic", "US", "The United States Of America", "FLAC", 1411),
  mockDirectoryStation("groove", "SomaFM Groove Salad", "ambient,electronic", "US", "The United States Of America", "MP3", 128),
  mockDirectoryStation("dronezone", "SomaFM Drone Zone", "ambient", "US", "The United States Of America", "AAC", 128),
  mockDirectoryStation("jazz24", "Jazz24", "jazz", "US", "The United States Of America", "AAC", 64),
  mockDirectoryStation("dlf", "Deutschlandfunk", "news", "DE", "Germany", "MP3", 128),
  mockDirectoryStation("radioeins", "radioeins", "rock,pop", "DE", "Germany", "MP3", 128),
  mockDirectoryStation("fip", "FIP", "jazz,eclectic", "FR", "France", "AAC", 192),
];

let mockStations: Station[] = mockDirectory
  .filter((s) => ["paradise", "groove", "gensokyo"].includes(s.uuid))
  .map((s, i) => ({ id: i + 1, ...s }));
let nextStationId = mockStations.length + 1;

export const mockNowPlaying: Track = {
  id: 1,
  path: "/mock/Charlie Parker/The Essential/01.flac",
  title: "時の過ぎゆくままに",
  artist: "Charlie Parker",
  album: "The Essential Charlie Parker BestOF (1940-50)",
  albumartist: "Charlie Parker",
  titlesort: "Toki no Sugiyuku Mama ni",
  artistsort: null,
  albumartistsort: null,
  genre: "Jazz",
  grouping: '"Old Adam" Bar; Hangover of Bedfellows Dreaming Differently; A Particularly Long Grouping Tag for Previewing the Two-Line Ellipsis',
  composer: "Charlie Parker",
  arranger: "暁Records",
  lyricist: "やまざきさやか",
  vocalist: "Stack",
  catalognumber: "MOCK-001",
  event: "C83",
  bpm: 82,
  track_no: 1,
  disc_no: 1,
  year: 1950,
  duration_ms: 184_000,
  format: "FLAC",
  album_id: 1,
  rating: null,
  play_count: 3,
  missing: false,
};
