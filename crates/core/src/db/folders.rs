//! The library's music folders, and which of the folders inside them the
//! Library shows.
//!
//! `folder_rules` holds a row only where a folder's tick box was set against
//! what it would inherit, and the nearest rule at or above a folder decides.
//! A folder without any rule is shown, so new ones start out ticked. The
//! result is stored per track in `tracks.hidden` (see [`apply_rules`]), which
//! only the Library's own views read: playlists, the queue and the play
//! history keep hidden songs.
//!
//! Folders are compared as paths, never as text: "/Music" does not contain
//! "/Music 2".

use super::Db;
use crate::model::{FolderNode, FolderState, FolderTree, LibraryFolder};
use crate::scanner::albums;
use anyhow::{bail, Context, Result};
use rusqlite::{params, Connection, OptionalExtension};
use std::collections::{HashMap, HashSet};
use std::path::{Component, Path, PathBuf};

struct Rules(HashMap<PathBuf, bool>);

impl Rules {
    fn load(conn: &Connection) -> Result<Self> {
        let mut stmt = conn.prepare("SELECT path, hidden FROM folder_rules")?;
        let rows = stmt.query_map([], |r| {
            Ok((PathBuf::from(r.get::<_, String>(0)?), r.get(1)?))
        })?;
        Ok(Self(rows.collect::<rusqlite::Result<_>>()?))
    }

    fn hides(&self, dir: &Path) -> bool {
        dir.ancestors()
            .find_map(|folder| self.0.get(folder))
            .copied()
            .unwrap_or(false)
    }
}

/// Bring `tracks.hidden` in line with the rules. Part of every album rebuild,
/// so files that a scan, an import or Forte added or moved are covered too.
pub(crate) fn apply_rules(conn: &Connection) -> Result<()> {
    let rules = Rules::load(conn)?;
    let dirs: Vec<(String, bool)> = conn
        .prepare("SELECT DISTINCT dir, hidden FROM tracks")?
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<_>>()?;
    let mut set = conn.prepare("UPDATE tracks SET hidden = ?1 WHERE dir = ?2 AND hidden <> ?1")?;
    for (dir, hidden) in dirs {
        let hide = rules.hides(Path::new(&dir));
        if hide != hidden {
            set.execute(params![hide, dir])?;
        }
    }
    Ok(())
}

/// Tick or untick a folder and everything in it. Returns whether that changed
/// any rule.
fn set_rule(conn: &Connection, folder: &Path, hidden: bool) -> Result<bool> {
    let mut rules = Rules::load(conn)?;
    let mut changed = false;
    for inside in rules.0.keys().filter(|rule| rule.starts_with(folder)) {
        conn.execute("DELETE FROM folder_rules WHERE path = ?1", [text(inside)?])?;
        changed = true;
    }
    rules.0.retain(|rule, _| !rule.starts_with(folder));
    if rules.hides(folder) != hidden {
        conn.execute(
            "INSERT INTO folder_rules(path, hidden) VALUES (?1, ?2)",
            params![text(folder)?, hidden],
        )?;
        changed = true;
    }
    Ok(changed)
}

fn text(path: &Path) -> Result<&str> {
    path.to_str()
        .with_context(|| format!("{} is not valid UTF-8", path.display()))
}

/// The music folders in the order they were added.
fn roots(conn: &Connection) -> Result<Vec<(i64, String)>> {
    let mut stmt = conn.prepare("SELECT id, path FROM library_folders ORDER BY id")?;
    let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

fn root(conn: &Connection, id: i64) -> Result<String> {
    conn.query_row(
        "SELECT path FROM library_folders WHERE id = ?1",
        [id],
        |r| r.get(0),
    )
    .optional()?
    .context("that folder is no longer one of the music folders")
}

/// Every folder that holds songs on disk.
fn song_dirs(conn: &Connection) -> Result<Vec<PathBuf>> {
    let mut stmt = conn.prepare("SELECT DISTINCT dir FROM tracks WHERE missing = 0")?;
    let rows = stmt.query_map([], |r| Ok(PathBuf::from(r.get::<_, String>(0)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// `root` itself, the folders in it that hold songs, and those between them.
fn folders_in<'a>(root: &'a Path, dirs: &'a [PathBuf]) -> HashSet<&'a Path> {
    let mut found = HashSet::from([root]);
    for dir in dirs.iter().filter(|dir| dir.starts_with(root)) {
        for folder in dir.ancestors() {
            if !found.insert(folder) {
                break;
            }
        }
    }
    found
}

/// Drop trailing slashes and nothing else. The scanner joins file names onto
/// this text, and a track is identified by its path, so any other respelling
/// would add every file again as a new track.
pub(super) fn trim_folder(path: &str) -> &str {
    match path.trim_end_matches('/') {
        "" if path.starts_with('/') => "/",
        trimmed => trimmed,
    }
}

impl Db {
    pub fn library_folders(&self) -> Result<Vec<LibraryFolder>> {
        self.with(|conn| {
            let rules = Rules::load(conn)?;
            let dirs = song_dirs(conn)?;
            Ok(roots(conn)?
                .into_iter()
                .map(|(id, path)| {
                    let folder = Path::new(&path);
                    let hidden = rules.hides(folder);
                    let mixed = folders_in(folder, &dirs)
                        .iter()
                        .any(|inside| rules.hides(inside) != hidden);
                    let state = match (mixed, hidden) {
                        (true, _) => FolderState::Mixed,
                        (false, true) => FolderState::Hidden,
                        (false, false) => FolderState::Shown,
                    };
                    LibraryFolder { id, path, state }
                })
                .collect())
        })
    }

    /// Just the paths, for a scan.
    pub fn library_folder_paths(&self) -> Result<Vec<PathBuf>> {
        self.with(|conn| {
            Ok(roots(conn)?
                .into_iter()
                .map(|(_, path)| path.into())
                .collect())
        })
    }

    /// Add a music folder, with everything in it ticked. Its songs arrive
    /// with the next scan.
    pub fn library_folder_add(&self, path: &str) -> Result<()> {
        let path = trim_folder(path);
        let folder = Path::new(path);
        if !folder.is_absolute() {
            bail!("a music folder needs a full path, not \"{path}\"");
        }
        let mut conn = self.side_connection()?;
        let tx = conn.transaction()?;
        for (_, existing) in roots(&tx)? {
            if folder == Path::new(&existing) {
                bail!("{path} is already a music folder");
            }
            if folder.starts_with(&existing) {
                bail!("{path} is already in the library, as part of {existing}");
            }
            if Path::new(&existing).starts_with(folder) {
                bail!("{path} contains the music folder {existing}; remove that one first");
            }
        }
        tx.execute("INSERT INTO library_folders(path) VALUES (?1)", [path])?;
        // Clears what removing this folder, or one inside it, left behind.
        if set_rule(&tx, folder, false)? {
            albums::rebuild_in_transaction(&tx)?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Take a folder out of the library. Its tracks stay in the database but
    /// hidden, so playlists still play them, and adding the folder again
    /// brings them back with their ratings and play counts.
    pub fn library_folder_remove(&self, id: i64) -> Result<()> {
        let mut conn = self.side_connection()?;
        let tx = conn.transaction()?;
        let path = root(&tx, id)?;
        tx.execute("DELETE FROM library_folders WHERE id = ?1", [id])?;
        set_rule(&tx, Path::new(&path), true)?;
        albums::rebuild_in_transaction(&tx)?;
        tx.commit()?;
        Ok(())
    }

    /// Show or hide a folder in the Library, with everything in it. `folder`
    /// is relative to the music folder `id`; blank means that folder itself.
    pub fn library_folder_set_shown(&self, id: i64, folder: &str, shown: bool) -> Result<()> {
        if !Path::new(folder)
            .components()
            .all(|part| matches!(part, Component::Normal(_)))
        {
            bail!("\"{folder}\" is not a folder inside a music folder");
        }
        let mut conn = self.side_connection()?;
        let tx = conn.transaction()?;
        let mut path = PathBuf::from(root(&tx, id)?);
        path.extend(Path::new(folder));
        if set_rule(&tx, &path, !shown)? {
            albums::rebuild_in_transaction(&tx)?;
            tx.commit()?;
        }
        Ok(())
    }

    /// A music folder and the folders in it that hold songs, as of the last
    /// scan: a parent comes right before its contents.
    pub fn library_folder_tree(&self, id: i64) -> Result<FolderTree> {
        self.with(|conn| {
            let path = root(conn, id)?;
            let rules = Rules::load(conn)?;
            let dirs = song_dirs(conn)?;
            let top = Path::new(&path);
            let mut folders: Vec<&Path> = folders_in(top, &dirs).into_iter().collect();
            // The exact name breaks ties between names that differ only in
            // case, or the contents of the two would be mixed together.
            folders.sort_by_cached_key(|folder| {
                folder
                    .components()
                    .map(|part| part.as_os_str().to_string_lossy())
                    .map(|name| (name.to_lowercase(), name.into_owned()))
                    .collect::<Vec<_>>()
            });
            let top_depth = top.components().count();
            Ok(FolderTree {
                folders: folders
                    .into_iter()
                    .map(|folder| FolderNode {
                        name: folder
                            .file_name()
                            .unwrap_or(folder.as_os_str())
                            .to_string_lossy()
                            .into_owned(),
                        depth: folder.components().count() - top_depth,
                        shown: !rules.hides(folder),
                    })
                    .collect(),
                path,
            })
        })
    }
}
