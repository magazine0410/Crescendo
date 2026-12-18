<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { listen } from "@tauri-apps/api/event";
  import { artUrl, isTauri, logoUrl } from "$lib/api";
  import { clamp, hexToRgb } from "$lib/color";
  import { displayAlbumartist, displayTitle } from "$lib/format";
  import { genrePalette, GENRE_CYCLE_MS } from "$lib/genreColors";
  import { COVER_MISSING, COVER_NONE } from "$lib/icons";
  import { player } from "$lib/stores/player.svelte";
  import { prefs } from "$lib/stores/prefs.svelte";

  interface Props {
    active?: boolean;
  }
  let { active = true }: Props = $props();

  // --- Layout, in fractions of the frame's width (measured on a Monstercat upload) ---
  const BAR_COUNT = 63;
  const BAR_FILL = 0.72; // share of each bar's slot that is bar, the rest gap
  const BARS_H = 0.26;
  const GAP_H = 0.022; // between the bars and the cover
  const COVER = 0.205;
  const FRAME_H = BARS_H + GAP_H + COVER;
  const MARGIN = 0.86; // share of the viewport the frame may fill

  // --- Spectrum ---
  const F_MIN = 20;
  const F_MAX = 16000;
  const SILENT_DB = -79.5; // at or below the backend's -80 threshold: nothing
  const TILT_DB = 3.5; // per octave above 1 kHz, so treble reads as loud as bass
  const RANGE_DB = 45; // from an empty bar to one at the loudest recent level
  const TOP = 0.9; // height of a bar at the loudest recent level
  const REF_FLOOR_DB = -45; // quiet music is lifted no further than this
  const REF_FALL_DB = 0.1; // per spectrum message (~3 dB/s) after a loud passage
  const MIN_BAR = 0.012;
  const ATTACK = 0.6;
  const DECAY = 0.18;
  const SILENCE_MS = 400;
  const FADE_MS = 600; // colour change between genres

  let stage: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let ctx: CanvasRenderingContext2D | null = null;
  let frameW = $state(0);

  // Hot state, kept out of runes.
  const targets = new Float32Array(BAR_COUNT);
  const levels = new Float32Array(BAR_COUNT);
  const raw = new Float32Array(BAR_COUNT);
  let reference = REF_FLOOR_DB;
  let lastSpectrumAt = 0;
  let raf = 0;
  let unlisten: (() => void) | null = null;
  let destroyed = false;

  /** Tilted dB of each bar from one spectrum message: the power mean of the
      bands it spans, or, below one band's width, read between the two
      nearest bands. */
  function onSpectrum(bands: number[], rate: number) {
    const n = bands.length;
    const hzPerBand = rate / 2 / n;
    let loudest = -Infinity;
    for (let i = 0; i < BAR_COUNT; i++) {
      const lo = F_MIN * Math.pow(F_MAX / F_MIN, i / BAR_COUNT);
      const hi = F_MIN * Math.pow(F_MAX / F_MIN, (i + 1) / BAR_COUNT);
      const centre = Math.sqrt(lo * hi);
      let db: number;
      if ((hi - lo) / hzPerBand < 1) {
        const x = Math.min(centre / hzPerBand, n - 1);
        const k = Math.floor(x);
        const a = x - k;
        db = bands[k] * (1 - a) + bands[Math.min(k + 1, n - 1)] * a;
      } else {
        const from = clamp(Math.floor(lo / hzPerBand), 1, n - 1);
        const to = clamp(Math.ceil(hi / hzPerBand), from + 1, n);
        let power = 0;
        for (let k = from; k < to; k++) power += Math.pow(10, bands[k] / 10);
        db = 10 * Math.log10(power / (to - from));
      }
      if (db <= SILENT_DB) {
        raw[i] = -Infinity;
        continue;
      }
      raw[i] = db + TILT_DB * Math.log2(centre / 1000);
      if (raw[i] > loudest) loudest = raw[i];
    }
    // Follow the loudest bar at once on the way up, slowly on the way down.
    reference = Math.max(REF_FLOOR_DB, loudest, reference - REF_FALL_DB);
    const floor = reference - RANGE_DB;
    for (let i = 0; i < BAR_COUNT; i++) {
      const v = (raw[i] - floor) / RANGE_DB;
      raw[i] = Number.isFinite(v) ? clamp(v, 0, 1) * TOP : 0;
    }
    // Soften each bar with its neighbours, as the Rainmeter skin does.
    for (let i = 0; i < BAR_COUNT; i++) {
      const left = raw[Math.max(0, i - 1)];
      const right = raw[Math.min(BAR_COUNT - 1, i + 1)];
      targets[i] = (left + 2 * raw[i] + right) / 4;
    }
    lastSpectrumAt = performance.now();
  }

  /** A moving spectrum for the browser preview, which has no audio. */
  function previewTargets() {
    const t = performance.now() / 1000;
    const beat = 0.55 + 0.45 * Math.pow(Math.max(0, Math.sin(t * 2.4)), 3);
    for (let i = 0; i < BAR_COUNT; i++) {
      const f = i / BAR_COUNT;
      const tilt = 1 - f * 0.45;
      const wobble = 0.5 + 0.5 * Math.sin(t * (1.3 + i * 0.21) + i * 0.6);
      targets[i] = clamp(tilt * (0.3 + 0.6 * wobble) * beat, 0, 1) * TOP;
    }
    lastSpectrumAt = performance.now();
  }

  // --- What is playing ---
  const track = $derived(player.track);
  const station = $derived(track ? null : player.station);
  const artist = $derived(
    track ? (displayAlbumartist(track) ?? "") : station ? (station.artist ?? station.name) : "",
  );
  const title = $derived(track ? displayTitle(track) : (station?.title ?? ""));
  const cover = $derived(
    track
      ? track.album_id != null
        ? artUrl("album", track.album_id, "full")
        : artUrl("track", track.id, "full")
      : station
        ? (logoUrl(station.logo) ?? COVER_NONE)
        : null,
  );
  // From the genre text, not the track: the player replaces the track object
  // on every state change (volume, pause, rating), which would restart the
  // colour rotation each time.
  const genre = $derived(track?.genre ?? null);
  const palette = $derived(genrePalette(genre));

  // The colour on screen, eased between genres; read by the draw loop.
  let cycleIndex = $state(0);
  let shown = { r: 220, g: 220, b: 220 };
  let fadeFrom = shown;
  let fadeStart = 0;

  $effect(() => {
    // A new song starts at its first genre.
    void palette;
    cycleIndex = 0;
    if (palette.kind !== "cycle" || palette.colors.length < 2 || !active) return;
    const timer = window.setInterval(() => {
      cycleIndex = (cycleIndex + 1) % palette.colors.length;
    }, GENRE_CYCLE_MS);
    return () => window.clearInterval(timer);
  });

  $effect(() => {
    if (palette.kind !== "cycle") return;
    void palette.colors[cycleIndex];
    fadeFrom = shown;
    fadeStart = performance.now();
  });

  function rgb(hex: string) {
    return hexToRgb(hex) ?? { r: 220, g: 220, b: 220 };
  }

  function cycleColour(now: number): string {
    const target = rgb(
      palette.kind === "cycle" ? (palette.colors[cycleIndex] ?? palette.colors[0]) : "#dcdcdc",
    );
    const a = prefs.transitions ? clamp((now - fadeStart) / FADE_MS, 0, 1) : 1;
    shown = {
      r: Math.round(fadeFrom.r + (target.r - fadeFrom.r) * a),
      g: Math.round(fadeFrom.g + (target.g - fadeFrom.g) * a),
      b: Math.round(fadeFrom.b + (target.b - fadeFrom.b) * a),
    };
    return `rgb(${shown.r}, ${shown.g}, ${shown.b})`;
  }

  // --- Drawing ---
  function layout() {
    const w = Math.min(stage.clientWidth * MARGIN, (stage.clientHeight * MARGIN) / FRAME_H);
    frameW = Math.max(0, Math.floor(w));
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(frameW * dpr));
    canvas.height = Math.max(1, Math.round(frameW * BARS_H * dpr));
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame(now: number) {
    if (!active || destroyed) {
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(frame);
    if (!ctx || frameW === 0) return;
    if (!isTauri && player.status === "playing") previewTargets();
    const silent = now - lastSpectrumAt > SILENCE_MS;
    for (let i = 0; i < BAR_COUNT; i++) {
      const target = silent ? 0 : targets[i];
      levels[i] += (target - levels[i]) * (target > levels[i] ? ATTACK : DECAY);
    }
    draw(now);
  }

  function draw(now: number) {
    if (!ctx) return;
    const w = frameW;
    const h = frameW * BARS_H;
    ctx.clearRect(0, 0, w, h);
    const slot = w / BAR_COUNT;
    const barW = slot * BAR_FILL;
    const single = palette.kind === "cycle" ? cycleColour(now) : "";
    for (let i = 0; i < BAR_COUNT; i++) {
      const barH = Math.max(MIN_BAR, levels[i]) * h;
      ctx.fillStyle =
        palette.kind === "blocks"
          ? palette.colors[Math.floor((i * palette.colors.length) / BAR_COUNT)]
          : single;
      ctx.fillRect(i * slot + (slot - barW) / 2, h - barH, barW, barH);
    }
  }

  function start() {
    if (!raf && active && !destroyed) raf = requestAnimationFrame(frame);
  }

  $effect(() => {
    if (active) start();
  });

  let resizeObserver: ResizeObserver | null = null;

  onMount(() => {
    ctx = canvas.getContext("2d");
    layout();
    resizeObserver = new ResizeObserver(layout);
    resizeObserver.observe(stage);
    start();
    if (isTauri) {
      void listen<{ bands: number[]; rate: number }>("player:spectrum", (e) => {
        if (e.payload.rate > 0) onSpectrum(e.payload.bands, e.payload.rate);
      }).then((un) => {
        if (destroyed) un();
        else unlisten = un;
      });
    }
  });

  onDestroy(() => {
    destroyed = true;
    cancelAnimationFrame(raf);
    resizeObserver?.disconnect();
    unlisten?.();
  });

  function onCoverError(event: Event) {
    (event.currentTarget as HTMLImageElement).src = COVER_MISSING;
  }
</script>

<div class="stage" bind:this={stage}>
  <div
    class="frame"
    style:width={`${frameW}px`}
    style:height={`${frameW * FRAME_H}px`}
    style:--w={`${frameW}px`}
  >
    <canvas bind:this={canvas} style:height={`${frameW * BARS_H}px`}></canvas>
    {#if cover}
      <div class="info">
        <img class="cover" src={cover} alt="" onerror={onCoverError} />
        <div class="names">
          <div class="artist" title={artist}>{artist}</div>
          <div class="title" title={title}>{title}</div>
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  .stage {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: #000;
    overflow: hidden;
  }
  /* Its height stays the same while nothing is loaded, so the bars do not
     jump when a song starts. */
  .frame {
    display: flex;
    flex-direction: column;
  }
  canvas {
    display: block;
    width: 100%;
  }
  .info {
    display: flex;
    align-items: center;
    gap: calc(var(--w) * 0.03);
    margin-top: calc(var(--w) * 0.022); /* GAP_H */
    min-width: 0;
  }
  .cover {
    width: calc(var(--w) * 0.205); /* COVER */
    height: calc(var(--w) * 0.205);
    object-fit: cover;
    flex: none;
    background: #000;
  }
  .names {
    min-width: 0;
    flex: 1;
    color: #fff;
    font-family: "Montserrat", var(--font-family);
    text-transform: uppercase;
  }
  .artist,
  .title {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    line-height: 1.15;
  }
  .artist {
    font-weight: 600;
    font-size: calc(var(--w) * 0.08);
  }
  .title {
    font-weight: 300;
    font-size: calc(var(--w) * 0.045);
  }
</style>
