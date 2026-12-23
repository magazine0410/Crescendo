/**
 * Typed bridge to the Tauri backend.
 *
 * When running in a plain browser (`vite dev` without Tauri, used for UI
 * work), `isTauri` is false and calls are routed to the mock backend in
 * `mock.ts` so every view stays workable.
 */
import { invoke } from "@tauri-apps/api/core";
import { COVER_NONE } from "./icons";

export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface Track {
  id: number;
  path: string;
  title: string | null;
  artist: string | null;
  album: string | null;
  albumartist: string | null;
  titlesort: string | null;
  artistsort: string | null;
  albumartistsort: string | null;
  genre: string | null;
  grouping: string | null;
  composer: string | null;
  arranger: string | null;
  lyricist: string | null;
  vocalist: string | null;
  catalognumber: string | null;
  event: string | null;
  bpm: number | null;
  track_no: number | null;
  disc_no: number | null;
  year: number | null;
  duration_ms: number;
  format: string;
  album_id: number | null;
  rating: number | null;
  play_count: number;
  /** The file was not on disk at the last scan. Playlists keep such tracks
      and mark them; library views never return them. */
  missing: boolean;
}

export interface Album {
  id: number;
  album: string | null;
  albumartist: string | null;
  albumartist_sort: string | null;
  year: number | null;
  genre: string | null;
  track_count: number;
  total_duration_ms: number;
}

/** One album run in the Track-list view (see Db::track_groups). */
export interface TrackGroup {
  album_id: number | null;
  album: string | null;
  artist: string | null;
  artist_sort: string | null;
  year: number | null;
  count: number;
}

export interface PlaylistInfo {
  id: number;
  name: string;
  track_count: number;
  total_duration_ms: number;
  /** Collection this playlist belongs to, if any. */
  collection_id: number | null;
}

/** A named group of playlists in the sidebar. Counts are plain sums of the
    members, so a track in two of them counts twice. */
export interface CollectionInfo {
  id: number;
  name: string;
  collapsed: boolean;
  playlist_count: number;
  track_count: number;
  total_duration_ms: number;
}

/** One playlist's tracks, as returned per selected playlist. */
export interface PlaylistTracks {
  playlist_id: number;
  tracks: Track[];
}

export interface M3uImportResult {
  playlist_id: number;
  name: string;
  added: number;
  missing: string[];
}

export interface PlaylistExportResult {
  /** The files written. */
  files: string[];
  tracks: number;
  /** Songs whose file was missing; the exporter is handed them anyway. */
  missing: number;
}

/** A playlist file format a loaded plugin writes. */
export interface PlaylistExporterInfo {
  plugin_id: string;
  id: string;
  label: string;
  extension: string;
}

/** Outcome of dropping files/folders onto a playlist. */
export interface DropImportResult {
  added: number;
  duplicates: number;
  imported: number;
  failed: string[];
}

export interface LibraryStats {
  tracks: number;
  albums: number;
  total_duration_ms: number;
  formats: Record<string, number>;
}

export interface ScanProgress {
  scanned: number;
  added: number;
  updated: number;
  removed: number;
  errors: number;
  current_path: string;
  done: boolean;
  cancelled: boolean;
  /** Files the library already held in the scanned folders; 0 on a first
      scan. */
  expected: number;
}

/** How much of a music folder the Library shows; "mixed" when some of the
    folders in it are ticked and some are not. */
export type FolderState = "shown" | "hidden" | "mixed";

/** One of the folders a scan reads. */
export interface LibraryFolder {
  id: number;
  path: string;
  state: FolderState;
}

/** A folder in a {@link FolderTree}; `shown` is its own tick. */
export interface FolderNode {
  name: string;
  /** 0 for the music folder itself. */
  depth: number;
  shown: boolean;
}

/** A music folder with the folders in it that hold songs, each parent right
    before its contents. */
export interface FolderTree {
  path: string;
  folders: FolderNode[];
}

export type PluginKind = "declarative" | "wasm";

interface PluginSettingBase {
  key: string;
  label: string;
  description: string;
  affects_projection: boolean;
}

export type PluginSetting =
  | (PluginSettingBase & { type: "boolean"; default: boolean; value: boolean })
  | (PluginSettingBase & {
      type: "string";
      default: string;
      min_length: number | null;
      max_length: number | null;
      value: string;
    })
  | (PluginSettingBase & {
      type: "number";
      default: number;
      min: number | null;
      max: number | null;
      step: number | null;
      value: number;
    })
  | (PluginSettingBase & {
      type: "select";
      default: string;
      options: { value: string; label: string }[];
      value: string;
    });

export interface PluginPendingStatus {
  operation: "update" | "uninstall";
  target_version: string | null;
}

export type Enablement =
  | "disabled"
  | "enabled"
  | "enable_pending"
  | "disable_pending"
  | "awaiting_approval"
  | "suppressed_by_safe_mode"
  | "incompatible"
  | "invalid_package"
  | "uninstall_pending";

export interface PluginInfo {
  enablement: Enablement;
  id: string;
  name: string;
  version: string | null;
  description: string;
  authors: string[];
  license: string | null;
  homepage: string | null;
  kind: PluginKind | null;
  api_version: string | null;
  min_crescendo_version: string | null;
  package_hash: string | null;
  desired_enabled: boolean;
  loaded: boolean;
  compatible: boolean;
  compatibility_error: string | null;
  error: string | null;
  pending: PluginPendingStatus | null;
  settings: PluginSetting[];
  permissions: string[];
  network_domains: string[];
  grants_approved: boolean;
  commands: string[];
  runtime_error: string | null;
  /** The component is instantiated and its init succeeded. */
  runtime_ready: boolean;
  /** Too many runtime failures this session; the runtime refuses further
      calls. Not the same as having a `runtime_error`, which records only the
      last failure. */
  runtime_unhealthy: boolean;
  diagnostics: string[];
}

/** What installing a listed plugin would do here. */
export type CatalogStatus =
  | { state: "not_installed" }
  | { state: "up_to_date" }
  | { state: "update_available" }
  | { state: "installed_newer" }
  | { state: "incompatible"; reason: string };

/** One optional plugin from the signed index of the plugins repository. */
export interface CatalogEntry {
  id: string;
  name: string;
  version: string;
  description: string;
  kind: "declarative" | "wasm";
  api_version: string;
  min_crescendo_version: string;
  permissions: string[];
  homepage: string | null;
  asset: string;
  size: number;
  sha256: string;
  installed_version: string | null;
  status: CatalogStatus;
}

export interface Catalog {
  /** The release tag the list came from. */
  release: string;
  plugins: CatalogEntry[];
}

export interface PluginSnapshot {
  plugins: PluginInfo[];
  loaded_plugin_ids: string[];
  safe_mode: boolean;
  safe_mode_reason: string | null;
  errors: string[];
  restart_required: boolean;
  projection_revision: number;
  menu_controls: PluginMenuControl[];
  playlist_exporters: PlaylistExporterInfo[];
}

export interface PluginMenuControl {
  plugin_id: string;
  id: string;
  slot: "library.filter";
  label: string;
  target_tag: string;
  action: "toggle_setting" | "run_command";
  /** Set for a toggle action only. */
  setting_key: string | null;
  /** Set for a command action only. */
  command: string | null;
  /** The tick of a toggle action; null for a command action, which shows no
      state. */
  checked: boolean | null;
}

export interface PluginMutationResult {
  changed: boolean;
  message: string | null;
  snapshot: PluginSnapshot;
}

export interface PreferenceMutationResult {
  projection_revision: number;
  projection_changed: boolean;
}

export interface BrowseValuesResult {
  projection_revision: number;
  values: BrowseValue[];
}

export interface StaleProjectionError {
  kind: "stale_projection";
  current_revision: number;
}

/** Tauri rejects serializable command errors as objects. Browser mocks throw
    the same shape so race recovery follows one path in both environments. */
export function staleProjectionRevision(reason: unknown): number | null {
  if (
    typeof reason === "object" &&
    reason !== null &&
    (reason as { kind?: unknown }).kind === "stale_projection" &&
    typeof (reason as { current_revision?: unknown }).current_revision === "number"
  ) {
    return (reason as StaleProjectionError).current_revision;
  }
  return null;
}

export type RepeatMode = "off" | "all" | "one";

/** A saved internet radio station. */
export interface Station {
  id: number;
  name: string;
  stream_url: string;
  homepage: string | null;
  /** Key for {@link logoUrl}; null when the station has no logo. */
  logo: string | null;
  /** Comma-separated genre tags. */
  tags: string | null;
  country: string | null;
  codec: string | null;
  /** kbit/s */
  bitrate: number | null;
  /** Radio Browser id, for stations saved from the directory. */
  uuid: string | null;
}

/** A station in a Radio Browser listing. */
export interface DirectoryStation {
  uuid: string;
  name: string;
  stream_url: string;
  homepage: string | null;
  logo: string | null;
  tags: string | null;
  country: string | null;
  countrycode: string | null;
  codec: string | null;
  bitrate: number | null;
}

export interface RadioCountry {
  code: string;
  name: string;
  stations: number;
}

export interface RadioTag {
  name: string;
  stations: number;
}

/** What to look for in the directory; empty fields do not narrow it. */
export interface RadioSearch {
  name: string;
  tag: string;
  countrycode: string;
  offset: number;
}

/** The radio station the player has loaded (or would resume when stopped). */
export interface StationNow {
  /** The saved station's id; null for one played from the directory. */
  id: number | null;
  uuid: string | null;
  name: string;
  logo: string | null;
  homepage: string | null;
  /** The song it announces, split at the first " - ". */
  artist: string | null;
  title: string | null;
  codec: string | null;
  bitrate: number | null;
  /** Percent while it refills its buffer. */
  buffering: number | null;
  connecting: boolean;
}

export interface PlayerState {
  status: "stopped" | "playing" | "paused";
  /** null while a radio station is loaded. */
  track: Track | null;
  station: StationNow | null;
  context_index: number | null;
  context_len: number;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  muted: boolean;
  stop_after_current: boolean;
  /** Playback speed, 1 = normal; see RATE_MIN / RATE_MAX. */
  rate: number;
}

/** Bounds of the playback speed the player accepts. */
export const RATE_MIN = 0.5;
export const RATE_MAX = 2;

/** An artist's profile text and the site it came from. */
export interface Profile {
  source: "TouhouDB" | "Discogs" | "TheAudioDB" | "VocaDB" | "Wikipedia";
  text: string;
  /** The artist's page on that site. */
  url: string;
}

export interface ArtistInfo {
  name: string;
  bio: Profile | null;
  /** From ListenBrainz, when it matched the playing song to this artist. */
  listeners: number | null;
  playcount: number | null;
  tags: string[];
  similar: string[];
}

/** A profile for a name in a track's artist or vocalist tag. */
export interface Credit {
  role: "artist" | "vocalist";
  /** The name the profile was found under: a whole tag value, one name split from
      it, or the original spelling of a romanized name. */
  name: string;
  /** Its romanization from a sort tag or the vocalist tag, when known. */
  sort: string | null;
  info: ArtistInfo;
}

/** One timed line of an LRC source. */
export interface LyricLine {
  ms: number;
  /** Empty for the blank lines that mark an instrumental gap. */
  text: string;
}

export interface LyricsResult {
  /** Plain-text rendering; all an unsynced source carries. */
  text: string;
  /** Timed lines in time order, empty when the source had no timestamps. */
  lines: LyricLine[];
  source: string;
}

export interface AboutDependency {
  name: string;
  version: string;
}

export interface AboutInfo {
  version: string;
  repository_url: string;
  dependencies: AboutDependency[];
}

export interface UpdateCheck {
  current_version: string;
  available: boolean;
  latest_version: string | null;
  release_notes: string | null;
  package_name: string | null;
  downloaded: boolean;
}

export interface UpdateInstallResult {
  version: string;
  package_removed: boolean;
}

export interface ProjectMPresetFile {
  id: string;
  name: string;
  data: string;
}

export interface ProjectMPresetEntry {
  id: string;
  name: string;
  bytes: number;
}

export interface ProjectMAssetEntry {
  id: string;
  name: string;
  bytes: number;
}

export interface ProjectMImport {
  grant: string;
  folder_name: string;
  presets: ProjectMPresetEntry[];
  assets: ProjectMAssetEntry[];
  warnings: string[];
}

/** The left-panel filter category. `custom` is a user-defined single-tag filter
    (see LibraryStore.customTag); it is the only mode that carries extra data. */
export type BrowseMode =
  | "genre"
  | "artist"
  | "album"
  | "albumartist"
  | "custom";

/** Wire form of the backend `BrowseMode` enum. The fixed modes serialize as
    their lowercase name; `custom` serializes as `{ custom: "year" }` (serde
    externally-tagged newtype variant). Never send the bare string "custom" — the
    Rust enum has no such unit variant and deserialization would fail. Build this
    with a facet's `wireMode`. */
export type WireBrowseMode =
  | "genre"
  | "artist"
  | "album"
  | "albumartist"
  | { custom: string };

/** What is selected in one left-panel category (backend `FacetSelection`).
    A track matches when any of `values` is one of its values. */
export interface FacetFilter {
  mode: WireBrowseMode;
  values: string[];
}

/** One projected row in the left-panel facet value list. `sort_value` is
    present only when a facet has a distinct display/sort label. */
export interface BrowseValue {
  value: string;
  count: number;
  sort_value: string | null;
}

/** User-selectable Track-list sort key (backend `SortKey`). */
export type SortKey =
  | "albumartist"
  | "artist"
  | "album"
  | "genre"
  | "grouping"
  | "year"
  | "title"
  | "duration"
  | "lastplayed";

/** Explicit Track-list sort (backend `TrackSort`); null = default LIBRARY_SORT.
    The secondary key's direction follows the primary until set on its own
    (`secondary_descending` null = follow); remaining ties fall back to the
    default order minus the chosen keys. */
export interface TrackSort {
  key: SortKey;
  secondary: SortKey | null;
  descending: boolean;
  secondary_descending: boolean | null;
}

/** Context descriptor: what ordered set of tracks playback walks through. */
export type PlayContext =
  | { type: "album"; id: number }
  | { type: "playlist"; id: number }
  | { type: "filtered_playlist"; id: number; query: string }
  /** Several playlists shown as one list; they play back to back in order. */
  | { type: "playlists"; ids: number[] }
  | { type: "filtered_playlists"; ids: number[]; query: string }
  | {
      type: "library_view";
      query: string | null;
      projection_revision: number;
      sort: TrackSort | null;
    }
  | {
      type: "value_tracks";
      /** The left-panel selection, one entry per category that has one. A
          track plays when it matches every entry. */
      filters: FacetFilter[];
      query: string | null;
      projection_revision: number;
      sort: TrackSort | null;
    };

/** A native outbound drag can name explicit rows or let Rust resolve one of
    the same bounded context descriptors used by playback. */
export type FileDragSource =
  | { type: "track_ids"; ids: number[] }
  | { type: "context"; ctx: PlayContext };

export interface FileDragResult {
  count: number;
  truncated: boolean;
}

export function artUrl(
  kind: "album" | "track",
  id: number,
  size: "thumb" | "full" = "thumb",
): string {
  if (!isTauri) return COVER_NONE;
  return `crescendo-art://localhost/${kind}/${id}?size=${size}`;
}

/** A station logo the backend registered, or null where there is none. */
export function logoUrl(key: string | null): string | null {
  if (!isTauri || !key) return null;
  return `crescendo-art://localhost/logo/${key}`;
}

/** Loudness-waveform peaks (0..255, ~500 samples) for a track's audio. */
export async function waveform(trackId: number): Promise<number[]> {
  return call<number[]>("waveform_get", { trackId });
}

export async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri) {
    const { mockCall } = await import("./mock");
    return mockCall<T>(cmd, args ?? {});
  }
  return invoke<T>(cmd, args);
}
