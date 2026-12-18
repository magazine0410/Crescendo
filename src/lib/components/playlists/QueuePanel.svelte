<script lang="ts">
  import { queue } from "$lib/stores/queue.svelte";
  import { formatTime, displayTitle, displayArtist } from "$lib/format";
  import { openContextMenu } from "../common/ContextMenu.svelte";
  import { openTrackInFileManagerItem, tagEditItem } from "$lib/menu";
  import { fileDrag } from "$lib/fileDrag";
  import { prefs } from "$lib/stores/prefs.svelte";

  let stopSaving = $state(false);

  async function setStopAfterQueue(on: boolean) {
    stopSaving = true;
    try {
      await prefs.set("stop_after_queue", on);
    } catch (error) {
      console.error("could not save stop after the queue ends", error);
    } finally {
      stopSaving = false;
    }
  }
</script>

<aside class="queue">
  <div class="header">
    <div class="title">
      <span>Song queue</span>
      {#if queue.tracks.length > 0}
        <button class="clear" onclick={() => queue.clear()}>Clear</button>
      {/if}
    </div>
    <label class="check">
      <input
        type="checkbox"
        checked={prefs.values.stop_after_queue}
        disabled={stopSaving}
        onchange={(e) => setStopAfterQueue(e.currentTarget.checked)}
      />
      Stop after the queue ends
    </label>
  </div>
  {#if queue.tracks.length === 0}
    <div class="empty">Queue is empty</div>
  {:else}
    <div class="items" role="list">
      {#each queue.tracks as t, i (i)}
        <div
          class="row"
          role="listitem"
          use:fileDrag={{ source: () => ({ type: "track_ids", ids: [t.id] }) }}
          oncontextmenu={(e) => openContextMenu(e, [openTrackInFileManagerItem(t), tagEditItem([t])])}
        >
          <span class="no">{i + 1}</span>
          <div class="text">
            <div class="title">{displayTitle(t)}</div>
            <div class="artist">{displayArtist(t) ?? "?"}</div>
          </div>
          <span class="dur">{formatTime(t.duration_ms)}</span>
          <button class="rm" title="Remove from queue" onclick={() => queue.removeAt([i])}>✕</button>
        </div>
      {/each}
    </div>
  {/if}
</aside>

<style>
  .queue {
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--bg-panel);
    border-left: 1px solid var(--sidesline);
    overflow: hidden;
  }
  .header {
    padding: 0 12px 8px;
    color: var(--txt-faded);
    border-bottom: 1px solid var(--hairline);
    flex: none;
  }
  .title {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: var(--header-h);
  }
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11px;
    cursor: pointer;
  }
  .check input {
    margin: 0;
    flex: none;
    accent-color: var(--txt-full);
    cursor: pointer;
  }
  .check:hover {
    color: var(--txt);
  }
  .clear {
    color: var(--txt-faded);
    font-size: 10px;
  }
  .clear:hover {
    color: var(--txt);
  }
  .empty {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--txt-superfaded);
  }
  .items {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    /* Margin, not padding: it shortens the scroll box itself, so the scroll
       thumb stops at the top edge of the bottom bar instead of running under
       it. The gap shows the panel's own background, so nothing changes
       visually. */
    margin-bottom: var(--bottombar-h);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 12px;
  }
  .row:hover {
    background: var(--hover-row);
  }
  .no {
    color: var(--txt-faded);
    font-style: italic;
    width: 18px;
    text-align: right;
    flex: none;
    font-size: 11px;
  }
  .text {
    min-width: 0;
    flex: 1;
  }
  .title {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .artist {
    color: var(--txt-faded);
    font-size: 11px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dur {
    color: var(--txt-faded);
    font-size: 11px;
    flex: none;
  }
  .rm {
    color: var(--txt-faded);
    opacity: 0;
    flex: none;
    padding: 2px 4px;
  }
  .row:hover .rm {
    opacity: 1;
  }
  .rm:hover {
    color: var(--txt);
  }
</style>
