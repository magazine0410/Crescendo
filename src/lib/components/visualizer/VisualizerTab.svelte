<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import {
    call,
    isTauri,
    type ProjectMAssetEntry,
    type ProjectMImport,
    type ProjectMPresetEntry,
    type ProjectMPresetFile,
  } from "$lib/api";
  import { prefs, type VisualizerMode } from "$lib/stores/prefs.svelte";
  import { player } from "$lib/stores/player.svelte";
  import { ui } from "$lib/stores/ui.svelte";
  import VirtualList from "$lib/virtual/VirtualList.svelte";
  import Select from "../common/Select.svelte";
  import BarsVisualizer from "./BarsVisualizer.svelte";
  import MonstercatVisualizer from "./MonstercatVisualizer.svelte";
  import ProjectMVisualizer from "./ProjectMVisualizer.svelte";

  interface Props {
    active?: boolean;
  }
  let { active = true }: Props = $props();

  interface BundledPreset {
    /** File name under static/projectm/presets/en-d/, and the key that
        identifies this preset everywhere else. */
    file: string;
    name: string;
  }

  interface PresetIndex {
    pack: string;
    presets: BundledPreset[];
  }

  /** Which preset is on screen, in the one shape every lookup uses.
      `visualizer_mode` already records the source, so only `key` is
      persisted; `refId` builds the renderer-facing identity from it. */
  interface PresetRef {
    source: "en-d" | "import";
    /** En D: the file name. Import: the path relative to the approved folder. */
    key: string;
    /** Backend-issued import grant; empty for bundled presets. */
    grant: string;
  }

  /** The only place a preset id string is assembled. projectM uses it purely
      as a cache key, so it just has to stay unique per folder and preset. */
  function refId(ref: PresetRef): string {
    return ref.source === "en-d" ? `en-d:${ref.key}` : `import:${ref.grant}:${ref.key}`;
  }

  /** Bundled keys used to be stored with the `en-d:` prefix that the mode
      already implies. Accept the old form so a saved preset survives. */
  function savedBundledKey(): string {
    const saved = prefs.values.visualizer_preset;
    return saved.startsWith("en-d:") ? saved.slice("en-d:".length) : saved;
  }

  type Choice =
    | { source: "en-d"; preset: BundledPreset }
    | { source: "import"; preset: ProjectMPresetEntry };

  type ChooserRow =
    | { type: "header"; label: string; count: number }
    | { type: "preset"; choice: Choice };

  let bundled = $state<BundledPreset[]>([]);
  let bundledPack = $state("En D");
  let imported = $state<ProjectMImport | null>(null);
  let activePreset = $state<ProjectMPresetFile | null>(null);
  let activeRef = $state<PresetRef | null>(null);
  let activeAssets = $state<ProjectMAssetEntry[]>([]);
  let activeAssetGrant = $state("");
  let projectmMounted = $state(false);
  let chooserOpen = $state(false);
  let search = $state("");
  let busy = $state(false);
  let error = $state("");
  let notice = $state("");
  let dialog = $state<HTMLDivElement | null>(null);
  let searchInput = $state<HTMLInputElement | null>(null);

  function isProjectMMode(mode: VisualizerMode): boolean {
    return mode.startsWith("projectm_");
  }
  const isProjectM = $derived(isProjectMMode(prefs.values.visualizer_mode));

  const selectorValue = $derived.by(() => {
    switch (prefs.values.visualizer_mode) {
      case "monstercat":
        return "monstercat";
      case "projectm_en_d":
        return "en-d";
      case "projectm_preset":
        return "current-preset";
      case "projectm_import":
        return "current-import";
      default:
        return "bars";
    }
  });

  const filteredBundled = $derived.by(() => {
    const query = search.trim().toLocaleLowerCase();
    return query
      ? bundled.filter((preset) => preset.name.toLocaleLowerCase().includes(query))
      : bundled;
  });

  const filteredImported = $derived.by(() => {
    const presets = imported?.presets ?? [];
    const query = search.trim().toLocaleLowerCase();
    return query
      ? presets.filter((preset) => preset.name.toLocaleLowerCase().includes(query))
      : presets;
  });

  const chooserRows = $derived.by(() => {
    const rows: ChooserRow[] = [
      { type: "header", label: bundledPack, count: filteredBundled.length },
      ...filteredBundled.map(
        (preset): ChooserRow => ({ type: "preset", choice: { source: "en-d", preset } }),
      ),
    ];
    if (imported) {
      rows.push(
        { type: "header", label: imported.folder_name, count: filteredImported.length },
        ...filteredImported.map(
          (preset): ChooserRow => ({ type: "preset", choice: { source: "import", preset } }),
        ),
      );
    }
    return rows;
  });

  async function readBundled(ref: PresetRef, name: string): Promise<ProjectMPresetFile> {
    const response = await fetch(`/projectm/presets/en-d/${ref.key}`);
    if (!response.ok) throw new Error(`Could not load En D preset: ${name}`);
    return { id: refId(ref), name, data: await response.text() };
  }

  async function setMode(mode: VisualizerMode) {
    await prefs.set("visualizer_mode", mode);
  }

  /** Put a bundled preset on screen and remember it. Shared by the explicit
      picks and by the rotation, which differ only in surrounding chrome. */
  async function showBundled(preset: BundledPreset) {
    const ref: PresetRef = { source: "en-d", key: preset.file, grant: "" };
    activeAssets = [];
    activeAssetGrant = "";
    activePreset = await readBundled(ref, preset.name);
    activeRef = ref;
    projectmMounted = true;
    await prefs.set("visualizer_preset", ref.key);
  }

  async function activateBundled(
    preset: BundledPreset,
    mode: "projectm_en_d" | "projectm_preset",
  ) {
    busy = true;
    error = "";
    notice = "";
    try {
      await showBundled(preset);
      if (prefs.values.visualizer_mode !== mode) await setMode(mode);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      busy = false;
    }
  }

  async function readImported(ref: PresetRef): Promise<ProjectMPresetFile> {
    const loaded = await call<ProjectMPresetFile>("projectm_load_preset", {
      grant: ref.grant,
      id: ref.key,
    });
    return { ...loaded, id: refId(ref) };
  }

  /** Put an imported preset on screen and remember it. */
  async function showImported(preset: ProjectMPresetEntry) {
    const ref: PresetRef = {
      source: "import",
      key: preset.id,
      grant: imported?.grant ?? "",
    };
    activeAssets = imported?.assets ?? [];
    activeAssetGrant = ref.grant;
    activePreset = await readImported(ref);
    activeRef = ref;
    projectmMounted = true;
    await prefs.set("visualizer_preset", ref.key);
  }

  async function activateImported(preset: ProjectMPresetEntry) {
    busy = true;
    error = "";
    try {
      await showImported(preset);
      if (prefs.values.visualizer_mode !== "projectm_import") {
        await setMode("projectm_import");
      }
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      busy = false;
    }
  }

  async function choose(choice: Choice) {
    closeChooser();
    if (choice.source === "en-d") await activateBundled(choice.preset, "projectm_preset");
    else await activateImported(choice.preset);
  }

  async function openChooser() {
    chooserOpen = true;
    await tick();
    searchInput?.focus();
  }

  function closeChooser() {
    chooserOpen = false;
    search = "";
  }

  async function importFolder() {
    if (!isTauri) {
      error = "Preset-folder import is available in the Crescendo desktop app.";
      return;
    }
    busy = true;
    error = "";
    notice = "";
    try {
      imported = await call<ProjectMImport | null>("projectm_choose_folder");
      if (!imported) return;
      notice = imported.warnings.join(" · ");
      await activateImported(imported.presets[0]);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    } finally {
      busy = false;
    }
  }

  /** Every option is a mode the app can already be in, so selecting one only
      has to switch to it — no option needs undoing after the fact. */
  async function selectVisualizer(value: string) {
    if (value === "bars" || value === "monstercat") {
      error = "";
      notice = "";
      // Unloaded rather than paused, so MilkDrop takes no memory or GPU time
      // while another visualizer runs; choosing it again loads it afresh.
      projectmMounted = false;
      activePreset = null;
      activeRef = null;
      activeAssets = [];
      activeAssetGrant = "";
      await setMode(value);
    } else if (value === "en-d") {
      const match = bundled.find((preset) => preset.file === savedBundledKey());
      const next = match ?? bundled[Math.floor(Math.random() * bundled.length)];
      if (next) await activateBundled(next, "projectm_en_d");
    }
    // "current-preset" and "current-import" name the mode already in effect.
  }

  async function cycleEnD() {
    if (!bundled.length || busy || player.status !== "playing" || !active) return;
    const current = activeRef?.source === "en-d" ? activeRef.key : "";
    let candidates = bundled.filter((preset) => preset.file !== current);
    if (!candidates.length) candidates = bundled;
    const next = candidates[Math.floor(Math.random() * candidates.length)];
    if (!next) return;
    // Deliberately without `busy`: the rotation must not grey out the selector
    // or clear a message the user is still reading.
    try {
      await showBundled(next);
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
    }
  }

  async function restore() {
    busy = true;
    try {
      const response = await fetch("/projectm/presets/en-d/index.json");
      if (!response.ok) throw new Error("The bundled En D preset pack is unavailable");
      const index = (await response.json()) as PresetIndex;
      bundled = index.presets;
      if (index.pack) bundledPack = index.pack;

      const mode = prefs.values.visualizer_mode;
      if (mode === "projectm_import") {
        if (!isTauri) {
          throw new Error("Imported projectM presets are available only in the desktop app");
        }
        imported = await call<ProjectMImport | null>("projectm_restore_folder");
        if (!imported) throw new Error("The imported projectM preset folder is no longer configured");
        notice = imported.warnings.join(" · ");
        const selected =
          imported.presets.find((preset) => preset.id === prefs.values.visualizer_preset) ??
          imported.presets[0];
        await showImported(selected);
      } else if (isProjectMMode(mode)) {
        const selected =
          bundled.find((preset) => preset.file === savedBundledKey()) ?? bundled[0];
        if (selected) await showBundled(selected);
      }
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
      if (isProjectMMode(prefs.values.visualizer_mode)) await setMode("bars");
    } finally {
      busy = false;
    }
  }

  async function onProjectMError(message: string) {
    projectmMounted = false;
    activePreset = null;
    activeRef = null;
    activeAssets = [];
    activeAssetGrant = "";
    await setMode("bars");
    error = `projectM could not start; switched to Bars. ${message}`;
  }

  /** A single preset failing keeps the renderer and its previous visual. */
  function onPresetFail(message: string) {
    error = `That preset could not be loaded. ${message}`;
  }

  function onDialogKeydown(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      closeChooser();
      return;
    }
    if (event.key === "Tab") {
      const focusable = Array.from(
        dialog?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  $effect(() => {
    if (
      prefs.values.visualizer_mode !== "projectm_en_d" ||
      !bundled.length ||
      player.status !== "playing" ||
      !active
    )
      return;
    const timer = window.setInterval(() => void cycleEnD(), 30_000);
    return () => window.clearInterval(timer);
  });

  // The one place the spectrum is switched, so a change between Bars and
  // Monstercat sends a single command instead of one off and one on that could
  // arrive in either order. Monstercat reads finer bands for its bass bars.
  $effect(() => {
    if (!isTauri) return;
    const mode = prefs.values.visualizer_mode;
    const on = active && (mode === "bars" || mode === "monstercat");
    const bands = mode === "monstercat" ? 2048 : 512;
    call("player_set_spectrum_enabled", { on, bands }).catch(() => {});
  });

  onMount(() => void restore());
  onDestroy(() => {
    if (isTauri) call("player_set_spectrum_enabled", { on: false }).catch(() => {});
  });
</script>

<div class="vis" style:padding-bottom={`${ui.bottombarH}px`}>
  <div class="surface">
    <div class="toolbar">
      <Select
        ariaLabel="Visualizer"
        title="Visualizer"
        value={selectorValue}
        disabled={busy}
        options={[
          { value: "bars", label: "Bars" },
          { value: "monstercat", label: "Monstercat" },
          { value: "en-d", label: "MilkDrop: En D" },
          ...(prefs.values.visualizer_mode === "projectm_preset"
            ? [{ value: "current-preset", label: "MilkDrop: Selected preset" }]
            : []),
          ...(prefs.values.visualizer_mode === "projectm_import"
            ? [{ value: "current-import", label: "MilkDrop: Imported folder" }]
            : []),
        ]}
        onchange={selectVisualizer}
      />
      <button class="action" disabled={busy} onclick={openChooser}>Choose preset...</button>
      <button class="action" disabled={busy} onclick={importFolder}>Import folder...</button>
      {#if activePreset && isProjectM}
        <span class="preset-name" title={activePreset.name}>{activePreset.name}</span>
      {/if}
    </div>

    <div class="viewport">
      {#if prefs.values.visualizer_mode === "bars"}
        <BarsVisualizer {active} />
      {:else if prefs.values.visualizer_mode === "monstercat"}
        <MonstercatVisualizer {active} />
      {:else if !projectmMounted}
        <div class="empty">{busy ? "Loading visualizer…" : "Select a projectM preset"}</div>
      {/if}
      {#if projectmMounted && isProjectM}
        <div class="projectm-layer">
          <ProjectMVisualizer
            preset={activePreset}
            assets={activeAssets}
            assetGrant={activeAssetGrant}
            {active}
            onerror={onProjectMError}
            onpresetfail={onPresetFail}
          />
        </div>
      {/if}

      {#if error}
        <button class="error" title="Dismiss" onclick={() => (error = "")}>{error}</button>
      {:else if notice}
        <button class="notice" title="Dismiss" onclick={() => (notice = "")}>{notice}</button>
      {/if}
    </div>
  </div>
</div>

{#if chooserOpen}
  <div
    class="backdrop"
    role="presentation"
    onclick={(event) => event.target === event.currentTarget && closeChooser()}
  >
    <div
      class="dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Choose projectM preset"
      tabindex="-1"
      bind:this={dialog}
      onkeydown={onDialogKeydown}
    >
      <header>
        <strong>Choose preset</strong>
        <button class="close" title="Close" onclick={closeChooser}>✕</button>
      </header>
      <input
        class="search"
        type="search"
        placeholder="Filter presets…"
        bind:this={searchInput}
        bind:value={search}
      />
      <div class="preset-list">
        <VirtualList count={chooserRows.length} itemHeight={30} row={chooserRow} overscan={12} />
      </div>
    </div>
  </div>
{/if}

{#snippet chooserRow(index: number)}
  {@const row = chooserRows[index]}
  {#if row.type === "header"}
    <h3>{row.label} <span>{row.count}</span></h3>
  {:else}
    <button class="preset" onclick={() => choose(row.choice)}>
      {row.choice.preset.name}
    </button>
  {/if}
{/snippet}

<style>
  .vis {
    height: 100%;
    box-sizing: border-box;
  }
  .surface {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
  .viewport {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
  }
  .empty {
    height: 100%;
    display: grid;
    place-items: center;
    color: var(--txt-faded);
  }
  .projectm-layer {
    position: absolute;
    inset: 0;
  }
  .toolbar {
    --select-width: 171px;
    --select-height: 32px;
    --select-padding: 0 25px 0 8px;
    --select-arrow-size: 10px;
    --select-arrow-inset: 7px;
    --select-radius: 2px;
    display: flex;
    flex: 0 0 52px;
    align-items: center;
    gap: 14px;
    min-width: 0;
    padding: 0 9px;
    background: var(--bg-panel);
    border-bottom: 1px solid var(--hairline);
    box-sizing: border-box;
  }
  /* The two actions sit beside the mode list rather than inside it, so every
     option in the list is a state the visualizer can actually be left in. */
  .action {
    flex: none;
    height: 32px;
    padding: 0 10px;
    color: var(--txt);
    background: var(--bg-panel);
    border: 1px solid var(--border);
    border-radius: 2px;
    cursor: pointer;
  }
  .action:hover:not(:disabled) {
    background: var(--hover-row);
  }
  .action:disabled {
    color: var(--txt-faded);
    cursor: default;
  }
  .preset-name {
    min-width: 0;
    overflow: hidden;
    max-width: min(52vw, 620px);
    color: var(--txt-semifaded);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .error,
  .notice {
    position: absolute;
    left: 14px;
    bottom: 12px;
    z-index: 5;
    max-width: min(620px, calc(100% - 28px));
    padding: 7px 10px;
    color: #efb0b0;
    text-align: left;
    background: rgba(65, 24, 24, 0.92);
    border: 1px solid rgba(219, 106, 106, 0.55);
  }
  .notice {
    color: #e8d39a;
    background: rgba(57, 46, 20, 0.94);
    border-color: rgba(205, 166, 65, 0.55);
  }
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 300;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.58);
  }
  .dialog {
    display: flex;
    flex-direction: column;
    width: min(680px, calc(100vw - 48px));
    height: min(650px, calc(100vh - 72px));
    background: var(--bg-main);
    border: 1px solid var(--popup-border);
    box-shadow: 0 8px 40px rgba(0, 0, 0, 0.72);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 11px 14px;
    border-bottom: 1px solid var(--hairline);
  }
  .close {
    color: var(--txt-faded);
  }
  .search {
    margin: 12px 14px 8px;
    padding: 7px 9px;
    color: var(--txt);
    background: var(--bg-input, #202020);
    border: 1px solid var(--hairline);
  }
  .preset-list {
    flex: 1;
    min-height: 0;
    margin: 0 8px 10px;
    overflow: hidden;
  }
  h3 {
    height: 100%;
    margin: 0;
    padding: 9px 6px 0;
    box-sizing: border-box;
    color: var(--txt-faded);
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
  }
  h3 span {
    margin-left: 5px;
    font-weight: 400;
  }
  .preset {
    display: block;
    width: 100%;
    height: 100%;
    padding: 0 8px;
    overflow: hidden;
    color: var(--txt);
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .preset:hover,
  .preset:focus-visible {
    background: var(--hover-row);
  }
</style>
