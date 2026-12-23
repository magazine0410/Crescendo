/**
 * The music folder window's tree, worked out from the backend's flat list in
 * which every folder comes right before its contents.
 */
import type { FolderNode, FolderState } from "./api";

export interface FolderRow {
  name: string;
  depth: number;
  /** Relative to the music folder; "" for that folder itself. */
  path: string;
  parent: number;
  /** Index after the last folder inside this one. */
  end: number;
}

export function folderRows(folders: FolderNode[]): FolderRow[] {
  const rows: FolderRow[] = [];
  /** The folders around the current one, outermost first. */
  const open: number[] = [];
  const closeTo = (depth: number, at: number) => {
    while (open.length > depth) rows[open.pop()!].end = at;
  };
  folders.forEach(({ name, depth }, i) => {
    closeTo(depth, i);
    const parent = open.at(-1) ?? -1;
    const path =
      parent < 0 ? "" : rows[parent].path ? `${rows[parent].path}/${name}` : name;
    rows.push({ name, depth, path, parent, end: i + 1 });
    open.push(i);
  });
  closeTo(0, folders.length);
  return rows;
}

/** What each folder's box shows, given every folder's own tick. */
export function folderStates(rows: FolderRow[], shown: boolean[]): FolderState[] {
  const states: FolderState[] = shown.map((on) => (on ? "shown" : "hidden"));
  // Backwards, so a folder is settled before the one around it reads it.
  for (let i = rows.length - 1; i > 0; i--) {
    const { parent } = rows[i];
    if (states[i] !== states[parent]) states[parent] = "mixed";
  }
  return states;
}

/** The rows on screen: everything whose folders above are all expanded. */
export function visibleRows(rows: FolderRow[], expanded: Set<string>): number[] {
  const visible: number[] = [];
  for (let i = 0; i < rows.length; ) {
    visible.push(i);
    i = expanded.has(rows[i].path) ? i + 1 : rows[i].end;
  }
  return visible;
}
