import { isTauri, call, type PreferenceMutationResult } from "../api";
import { THEME_COLORS } from "../appearance";

/** Sidebar order of the playlist list. "manual" = the stored order. */
export type PlaylistSort = "manual" | "name" | "count";

/** Where collections sit in the playlist sidebar: gathered above the loose
    playlists under a separator, sorted in among them by name, or gathered
    below them under a separator. */
export type CollectionsPlacement = "above" | "within" | "below";
/** How the Library's left panel lays out its categories: "tabs" is a
    horizontal strip above the open category's value list, "list" is
    collapsible headers stacked vertically, with one open or all collapsed. */
export type FilterPanelLayout = "tabs" | "list";

export type VisualizerMode =
  | "bars"
  | "monstercat"
  | "projectm_en_d"
  | "projectm_preset"
  | "projectm_import";

/** Settings > General > Animations. "full" keeps everything, "partial" keeps
    only smooth scrolling, "disabled" drops that too. The visualizer is not
    affected. */
export type AnimationLevel = "disabled" | "partial" | "full";

export type ShuffleMode = "random" | "weighted";

/** How many past searches the search field's history keeps. */
export const SEARCH_HISTORY_MAX = 5;
/** How many searches can be saved as favorites. */
export const SEARCH_FAVORITES_MAX = 100;

/** Keys mirrored into the backend `prefs` table. */
export interface Prefs {
  library_path: string;
  /** Ask the profile sites and ListenBrainz about the playing track's
      artists (Now Playing). Off keeps that tab to local tags. */
  artist_info_online: boolean;
  history_time_format: "absolute" | "relative";
  /** Send the playing track's title/artist/album/duration to VocaDB and
      LRCLIB when no local lyrics exist (Now Playing). Off keeps lyrics to
      sidecar files and embedded tags only. */
  lyrics_online: boolean;
  /** Substitute the romanized *sort tag wherever a title or artist that
      contains CJK text renders (see format.ts). Off shows the original tags. */
  prefer_romanized: boolean;
  titlebar_format: string;
  /** Optional second line in the transport bar (same %tag% syntax).
      Blank preserves the single-line transport layout. */
  titlebar_format_2: string;
  track_detail_format: string;
  /** Optional smaller second line under track_detail (same %tag% syntax).
      Blank = single-line rows, unchanged from before. */
  track_detail_format_2: string;
  scan_threads: number;
  show_waveform: boolean;
  replaygain_enabled: boolean;
  /** Stop when the last queued song ends instead of going back to the
      album or playlist; a song added afterwards starts at once. */
  stop_after_queue: boolean;
  /** Random makes every shuffled order equally likely; weighted draws
      higher-rated tracks earlier in each pass (see rating.rs). */
  shuffle_mode: ShuffleMode;
  library_view: "album_wall" | "track_list";
  /** Which tab opens on launch. */
  default_tab: "library" | "playlists";
  track_separators: boolean;
  filter_panel_layout: FilterPanelLayout;
  /** Raw text of the user-defined "custom" left-panel filter, e.g. `%year%`.
      Parsed to a single tag in LibraryStore; blank = unset (tab reads "CUSTOM"). */
  custom_browse_tag: string;
  /** Bar color for the Visualizer tab, `#rrggbb`. Defaults to the theme accent. */
  visualizer_color: string;
  /** Active Visualizer-tab engine/source. */
  visualizer_mode: VisualizerMode;
  /** Bundled preset id, or imported preset id for the chosen/imported modes. */
  visualizer_preset: string;
  /** Track-list sort, encoded `key:secondary:asc|desc` (see library store's
      parseTrackSort). Blank = default LIBRARY_SORT order. */
  track_sort: string;
  /** Last sort applied to the playlist sidebar. */
  playlist_sort: PlaylistSort;
  /** Keep `playlist_sort` applied, so playlists made later sort into place
      instead of landing at the end. */
  playlist_sort_locked: boolean;
  /** Where collections are shown in the playlist sidebar. */
  collections_placement: CollectionsPlacement;
  /** While shuffling, scroll the Library and Playlists views to each new song
      as it starts (right-click the shuffle button to set it). Off = the views
      stay where they were put. */
  auto_jump_now_playing: boolean;
  /** Read it through `prefs.transitions` and `prefs.smoothScrolling`. */
  animations: AnimationLevel;
  /** Settings > Appearance font, e.g. `Noto Sans` (a comma list is allowed).
      Blank = the Eole stack; a custom font goes in front of it (appearance.ts). */
  font_family: string;
  /** Settings > Appearance color overrides, `#rrggbb`. Blank = the Eole value
      in tokens.css; see THEME_COLORS in appearance.ts. */
  color_bg_main: string;
  color_bg_panel: string;
  color_txt: string;
  color_txt_full: string;
  color_txt_semifaded: string;
  color_txt_faded: string;
  color_accent: string;
  color_selection: string;
  /** The last searches run from the search field, most recent first
      (SEARCH_HISTORY_MAX of them). Stored as one JSON list. */
  search_history: string[];
  /** Searches saved through the star in the search field, in the order they
      were saved (up to SEARCH_FAVORITES_MAX). Stored as one JSON list. */
  search_favorites: string[];
  /** Suggest a favorite that starts with the typed search, completed with
      Tab. Off leaves the search field alone while typing. */
  search_autocomplete: boolean;
}

const DEFAULTS: Prefs = {
  // The backend saves a folder at startup (see ensure_library_path), so this
  // shows only until prefs load.
  library_path: "",
  artist_info_online: true,
  history_time_format: "absolute",
  lyrics_online: true,
  prefer_romanized: true,
  titlebar_format: "%albumartist% - %title%",
  titlebar_format_2: "",
  track_detail_format: "",
  track_detail_format_2: "",
  scan_threads: 4,
  show_waveform: false,
  replaygain_enabled: false,
  stop_after_queue: true,
  shuffle_mode: "random",
  library_view: "album_wall",
  default_tab: "playlists",
  track_separators: false,
  filter_panel_layout: "tabs",
  custom_browse_tag: "",
  visualizer_color: "#ffaf32", // == --accent (theme orange)
  visualizer_mode: "bars",
  visualizer_preset: "",
  track_sort: "",
  playlist_sort: "manual",
  playlist_sort_locked: false,
  collections_placement: "above",
  auto_jump_now_playing: true,
  animations: "full",
  font_family: "",
  color_bg_main: "",
  color_bg_panel: "",
  color_txt: "",
  color_txt_full: "",
  color_txt_semifaded: "",
  color_txt_faded: "",
  color_accent: "",
  color_selection: "",
  search_history: [],
  search_favorites: [],
  search_autocomplete: true,
};

/** `%title_display%` -> `%title%` for the three retired _display tags. */
/** The tag-reader thread count's allowed range; the backend clamps it too. */
export function clampScanThreads(n: number): number {
  return Number.isFinite(n) ? Math.min(16, Math.max(1, Math.trunc(n))) : 4;
}

function foldDisplayTags(pattern: string): string {
  return pattern.replace(/%(title|artist|albumartist)_display%/gi, "%$1%");
}

/** A list of search queries stored as JSON in one prefs row. Anything that is
    not a JSON list of strings reads as empty rather than failing the load. */
function parseQueryList(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((q): q is string => typeof q === "string") : [];
  } catch {
    return [];
  }
}

class PrefsStore {
  values = $state<Prefs>({ ...DEFAULTS });
  loaded = $state(false);

  /** Menu expansion, panel slides, the glide to the playing song and every CSS
      transition or animation. Below "full" they all change at once. */
  get transitions(): boolean {
    return this.values.animations === "full";
  }

  /** Eased wheel scrolling and the lyrics following the song. */
  get smoothScrolling(): boolean {
    return this.values.animations !== "disabled";
  }

  async load() {
    if (!isTauri) {
      this.loaded = true;
      return;
    }
    const raw = await call<Record<string, string>>("prefs_get_all");
    const v: Prefs = { ...DEFAULTS };
    if (raw.library_path) v.library_path = raw.library_path;
    if (raw.artist_info_online) v.artist_info_online = raw.artist_info_online === "true";
    if (raw.history_time_format === "relative") v.history_time_format = "relative";
    if (raw.lyrics_online) v.lyrics_online = raw.lyrics_online === "true";
    if (raw.prefer_romanized) v.prefer_romanized = raw.prefer_romanized === "true";
    // %title_display% and friends became the prefer_romanized toggle: fold any
    // stored pattern back onto the plain tags, which now follow that toggle.
    for (const key of [
      "titlebar_format",
      "titlebar_format_2",
      "track_detail_format",
      "track_detail_format_2",
    ] as const) {
      if (!raw[key]) continue;
      const folded = foldDisplayTags(raw[key]);
      v[key] = folded;
      if (folded !== raw[key]) await call("prefs_set", { key, value: folded });
    }
    if (raw.scan_threads) v.scan_threads = clampScanThreads(parseInt(raw.scan_threads, 10));
    if (raw.show_waveform) v.show_waveform = raw.show_waveform === "true";
    if (raw.replaygain_enabled) v.replaygain_enabled = raw.replaygain_enabled === "true";
    if (raw.stop_after_queue) v.stop_after_queue = raw.stop_after_queue !== "false";
    if (raw.shuffle_mode === "random" || raw.shuffle_mode === "weighted")
      v.shuffle_mode = raw.shuffle_mode;
    if (raw.library_view === "track_list" || raw.library_view === "album_wall")
      v.library_view = raw.library_view;
    if (raw.default_tab === "library" || raw.default_tab === "playlists")
      v.default_tab = raw.default_tab;
    if (raw.track_separators) v.track_separators = raw.track_separators === "true";
    if (raw.filter_panel_layout === "tabs" || raw.filter_panel_layout === "list")
      v.filter_panel_layout = raw.filter_panel_layout;
    if (raw.custom_browse_tag) {
      // ALBUM ARTIST became a fixed tab; migrate that former custom choice to
      // GROUPING so existing five-tab layouts become the intended direct swap.
      const custom = raw.custom_browse_tag.trim().toLowerCase();
      if (custom === "albumartist" || custom === "%albumartist%") {
        v.custom_browse_tag = "%grouping%";
        await call("prefs_set", { key: "custom_browse_tag", value: "%grouping%" });
      } else {
        v.custom_browse_tag = raw.custom_browse_tag;
      }
    }
    if (raw.visualizer_color) v.visualizer_color = raw.visualizer_color;
    if (
      raw.visualizer_mode === "bars" ||
      raw.visualizer_mode === "monstercat" ||
      raw.visualizer_mode === "projectm_en_d" ||
      raw.visualizer_mode === "projectm_preset" ||
      raw.visualizer_mode === "projectm_import"
    )
      v.visualizer_mode = raw.visualizer_mode;
    if (raw.visualizer_preset) v.visualizer_preset = raw.visualizer_preset;
    if (raw.track_sort) v.track_sort = raw.track_sort;
    if (raw.playlist_sort === "name" || raw.playlist_sort === "count")
      v.playlist_sort = raw.playlist_sort;
    if (raw.playlist_sort_locked) v.playlist_sort_locked = raw.playlist_sort_locked === "true";
    // "inline" was the earlier name of "above": collections first, but with
    // no separator. Read it as "above" so existing sidebars keep their shape.
    const placement =
      raw.collections_placement === "inline" ? "above" : raw.collections_placement;
    if (placement === "above" || placement === "within" || placement === "below")
      v.collections_placement = placement;
    if (raw.auto_jump_now_playing)
      v.auto_jump_now_playing = raw.auto_jump_now_playing === "true";
    if (raw.animations === "disabled" || raw.animations === "partial" || raw.animations === "full")
      v.animations = raw.animations;
    // The checkbox this setting replaced: ticked meant no motion at all.
    else if (raw.disable_animations === "true") v.animations = "disabled";
    if (raw.font_family) v.font_family = raw.font_family;
    for (const { pref } of THEME_COLORS) {
      if (/^#[0-9a-f]{6}$/i.test(raw[pref] ?? "")) v[pref] = raw[pref];
    }
    v.search_history = parseQueryList(raw.search_history);
    v.search_favorites = parseQueryList(raw.search_favorites);
    if (raw.search_autocomplete) v.search_autocomplete = raw.search_autocomplete === "true";
    this.values = v;
    this.loaded = true;
  }

  async set<K extends keyof Prefs>(key: K, value: Prefs[K]): Promise<PreferenceMutationResult> {
    const previous = this.values[key];
    this.values[key] = value;
    // Also in the browser: mock.ts mirrors the prefs the dev backend needs
    // (prefer_romanized decides its ordering), and ignores the rest.
    try {
      return await call<PreferenceMutationResult>("prefs_set", {
        key,
        value: Array.isArray(value) ? JSON.stringify(value) : String(value),
      });
    } catch (e) {
      // Show what is actually saved. For prefer_romanized this also keeps the
      // display helpers in step with the backend's ordering. A newer set of
      // the same key wins over this rollback.
      if (this.values[key] === value) this.values[key] = previous;
      throw e;
    }
  }

  /** UI layout numbers, persisted with a shared prefix. */
  async setLayout(key: string, px: number) {
    if (isTauri) await call("prefs_set", { key: `layout.${key}`, value: String(px) });
  }

  async getLayout(): Promise<Record<string, number>> {
    if (!isTauri) return {};
    const raw = await call<Record<string, string>>("prefs_get_all");
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (k.startsWith("layout.")) {
        const n = parseFloat(v);
        if (!Number.isNaN(n)) out[k.slice(7)] = n;
      }
    }
    return out;
  }
}

export const prefs = new PrefsStore();
