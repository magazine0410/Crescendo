<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { call, isTauri, type FolderTree } from "$lib/api";
  import { folderRows, folderStates, visibleRows, type FolderRow } from "$lib/folderTree";
  import Icon from "$lib/components/common/Icon.svelte";
  import VirtualList from "$lib/virtual/VirtualList.svelte";

  const ROW_HEIGHT = 26;
  const id = Number(page.url.searchParams.get("id"));

  let path = $state("");
  let rows = $state.raw<FolderRow[]>([]);
  /** Each folder's own tick, by row index. */
  let shown = $state.raw<boolean[]>([]);
  /** Paths of the expanded folders, so a reload keeps them open. */
  let expanded = $state.raw(new Set([""]));
  let error = $state("");

  const states = $derived(folderStates(rows, shown));
  const visible = $derived(visibleRows(rows, expanded));

  /** Changes sent and not answered yet. Until they are, the tree on screen is
      newer than the backend's. */
  let pending = 0;
  let sending: Promise<unknown> = Promise.resolve();

  async function load() {
    try {
      const tree = await call<FolderTree>("library_folder_tree", { id });
      if (pending > 0) return;
      path = tree.path;
      rows = folderRows(tree.folders);
      shown = tree.folders.map((folder) => folder.shown);
    } catch (e) {
      error = String(e);
    }
  }

  onMount(() => {
    void load();
    if (!isTauri) return;
    // A scan, or a tick set in Settings.
    const listening = import("@tauri-apps/api/event").then(({ listen }) =>
      listen("library:changed", () => {
        if (pending === 0) void load();
      }),
    );
    return () => void listening.then((unlisten) => unlisten());
  });

  function toggle(i: number) {
    const on = states[i] !== "shown";
    const { path: folder, end } = rows[i];
    shown = shown.map((was, k) => (k >= i && k < end ? on : was));
    error = "";
    pending++;
    // One after another: two quick clicks on one box must end on the second.
    sending = sending
      .then(() => call("library_folder_set_shown", { id, folder, shown: on }))
      .catch((e) => (error = String(e)))
      .finally(() => {
        pending--;
        if (pending === 0) void load();
      });
  }

  function toggleExpanded(i: number) {
    const next = new Set(expanded);
    if (!next.delete(rows[i].path)) next.add(rows[i].path);
    expanded = next;
  }

  async function onKeydown(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    if (isTauri) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
    } else {
      window.close();
    }
  }
</script>

<svelte:head><title>Music folder</title></svelte:head>
<svelte:window onkeydown={onKeydown} />

<main>
  <header>
    <h1>{path || "Music folder"}</h1>
    <p>Songs in unticked folders are left out of the Library. Playlists keep them.</p>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  </header>

  <div class="tree">
    <VirtualList count={visible.length} itemHeight={ROW_HEIGHT}>
      {#snippet row(k)}
        {@const i = visible[k]}
        {@const folder = rows[i]}
        {@const open = expanded.has(folder.path)}
        <div class="row" style:padding-left={`${8 + folder.depth * 18}px`}>
          {#if folder.end > i + 1}
            <button
              class="expand"
              aria-expanded={open}
              aria-label={`${open ? "Collapse" : "Expand"} ${folder.name}`}
              onclick={() => toggleExpanded(i)}
            >
              <Icon name={open ? "chevron-down" : "chevron-right"} size={16} />
            </button>
          {:else}
            <span class="expand"></span>
          {/if}
          <input
            type="checkbox"
            aria-label={`Show ${folder.name} in the Library`}
            checked={states[i] === "shown"}
            indeterminate={states[i] === "mixed"}
            onchange={() => toggle(i)}
          />
          <!-- The arrow does the same for the keyboard. -->
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
          <span
            class="name"
            class:off={states[i] === "hidden"}
            title={folder.name}
            onclick={() => folder.end > i + 1 && toggleExpanded(i)}>{folder.name}</span
          >
        </div>
      {/snippet}
    </VirtualList>
  </div>

  {#if rows.length === 1}
    <p class="empty">Subfolders that hold songs are listed here after a scan.</p>
  {/if}
</main>

<style>
  main {
    height: 100vh;
    display: flex;
    flex-direction: column;
  }
  header {
    flex: none;
    padding: 14px 16px 12px;
    border-bottom: 1px solid var(--hairline);
  }
  h1 {
    color: var(--txt-full);
    font-size: 14px;
    font-weight: 600;
    overflow-wrap: anywhere;
    user-select: text;
  }
  header p,
  .empty {
    color: var(--txt-faded);
    font-size: 11px;
    line-height: 1.5;
    margin-top: 4px;
  }
  header .error {
    color: var(--search-invalid);
    overflow-wrap: anywhere;
    user-select: text;
  }
  .tree {
    flex: 1;
    min-height: 0;
    padding: 6px 0;
  }
  .empty {
    flex: none;
    padding: 0 16px 14px;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 100%;
    padding-right: 12px;
  }
  .row:hover {
    background: var(--hover-row);
  }
  .expand {
    flex: none;
    width: 18px;
    height: 18px;
    display: grid;
    place-items: center;
    color: var(--txt-faded);
  }
  .expand:hover,
  .expand:focus-visible {
    color: var(--txt-full);
  }
  .name {
    flex: 1;
    min-width: 0;
    line-height: 26px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .name.off {
    color: var(--txt-faded);
  }
</style>
