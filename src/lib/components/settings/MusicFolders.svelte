<script lang="ts">
  import { call, isTauri, type LibraryFolder } from "$lib/api";
  import { library } from "$lib/stores/library.svelte";

  let folders = $state<LibraryFolder[]>([]);
  let busy = $state(false);
  let error = $state("");

  async function load() {
    try {
      folders = await call<LibraryFolder[]>("library_folders");
    } catch (e) {
      error = String(e);
    }
  }

  // The library store replaces its stats after every library change, which
  // includes ticks set in the folder window.
  $effect(() => {
    library.stats;
    void load();
  });

  async function run(command: string, args: Record<string, unknown> = {}): Promise<boolean> {
    busy = true;
    error = "";
    try {
      await call(command, args);
      await load();
      // The desktop app sends an event that refreshes the Library.
      if (!isTauri) await library.refresh();
      return true;
    } catch (e) {
      error = String(e);
      return false;
    } finally {
      busy = false;
    }
  }

  async function toggle(folder: LibraryFolder, box: HTMLInputElement) {
    const shown = folder.state !== "shown";
    if (await run("library_folder_set_shown", { id: folder.id, folder: "", shown })) return;
    // Nothing changed, so nothing redraws the box the click flipped.
    box.checked = folder.state === "shown";
    box.indeterminate = folder.state === "mixed";
  }

  async function openWindow(folder: LibraryFolder) {
    if (isTauri) {
      error = "";
      await call("open_folders_window", { id: folder.id }).catch((e) => (error = String(e)));
    } else {
      window.open(`/folders?id=${folder.id}`, "crescendo-folders", "width=520,height=640");
    }
  }
</script>

<section aria-labelledby="music-folders-heading">
  <h3 id="music-folders-heading">Music folders</h3>
  {#if folders.length > 0}
    <ul>
      {#each folders as folder (folder.id)}
        <li>
          <input
            type="checkbox"
            aria-label={`Show ${folder.path} in the Library`}
            checked={folder.state === "shown"}
            indeterminate={folder.state === "mixed"}
            disabled={busy}
            onchange={(e) => toggle(folder, e.currentTarget)}
          />
          <!-- A click from the keyboard has no click count. -->
          <button
            class="path"
            title={`${folder.path}\nDouble-click to choose subfolders`}
            ondblclick={() => openWindow(folder)}
            onclick={(e) => e.detail === 0 && openWindow(folder)}
          >
            {folder.path}
          </button>
          <button
            class="btn"
            disabled={busy}
            onclick={() => run("library_folder_remove", { id: folder.id })}
          >
            Remove
          </button>
        </li>
      {/each}
    </ul>
  {/if}
  <button class="btn" disabled={busy} onclick={() => run("library_folder_add")}>
    Add folder…
  </button>
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <p class="hint">
    Scan for changes after adding a folder. Double-click a folder to choose which
    of its subfolders the Library shows. Songs in an unticked or removed folder
    leave the Library but stay in playlists.
  </p>
</section>

<style>
  h3 {
    color: var(--txt-faded);
    font-size: 12px;
    font-weight: 400;
    margin-bottom: 4px;
  }
  ul {
    list-style: none;
    max-height: 200px;
    overflow-y: auto;
    margin-bottom: 8px;
    background: var(--bg-panel);
    border: 1px solid var(--border);
  }
  li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 8px;
  }
  li:hover {
    background: var(--hover-row);
  }
  .path {
    flex: 1;
    min-width: 0;
    padding: 8px 0;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: default;
  }
  .path:focus-visible {
    outline: 1px solid var(--txt-semifaded);
  }
  .btn {
    flex: none;
    border: 1px solid var(--border);
    padding: 5px 12px;
  }
  li .btn {
    padding: 2px 8px;
    font-size: 11px;
  }
  .btn:hover:enabled {
    background: var(--hover-row);
  }
  .btn:disabled {
    color: var(--txt-faded);
    cursor: default;
  }
  .hint,
  .error {
    font-size: 11px;
    line-height: 1.5;
    margin: 6px 0 14px;
  }
  .hint {
    color: var(--txt-faded);
  }
  .error {
    color: var(--search-invalid);
    overflow-wrap: anywhere;
    user-select: text;
  }
</style>
