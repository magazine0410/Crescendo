//! Several music folders in one library, and folders unticked in Settings.

use crescendo_core::db::Db;
use crescendo_core::model::{
    BrowseMode, FolderState, FolderTree, PlayContext, ScanProgress, TrackSort,
};
use crescendo_core::scanner::{scan, ScanOptions};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;

struct Fixture {
    tmp: tempfile::TempDir,
    db: Db,
}

/// "Music" holds loose.flac, A/1.flac, A/Live/2.flac and B/3.flac; "Music 2"
/// holds C/4.flac. Their tags are unreadable, so titles come from file names
/// and every track lands in one untitled album.
fn fixture() -> Fixture {
    let tmp = tempfile::tempdir().unwrap();
    for file in [
        "Music/loose.flac",
        "Music/A/1.flac",
        "Music/A/Live/2.flac",
        "Music/B/3.flac",
        "Music 2/C/4.flac",
    ] {
        let path = tmp.path().join(file);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, b"fixture").unwrap();
    }
    let db = Db::open(&tmp.path().join("library.db")).unwrap();
    let fixture = Fixture { tmp, db };
    fixture.add("Music");
    fixture.add("Music 2");
    fixture.scan().unwrap();
    fixture
}

impl Fixture {
    fn path(&self, folder: &str) -> PathBuf {
        self.tmp.path().join(folder)
    }

    fn add(&self, folder: &str) {
        self.db
            .library_folder_add(self.path(folder).to_str().unwrap())
            .unwrap();
    }

    fn scan(&self) -> anyhow::Result<ScanProgress> {
        scan(
            &self.db,
            &ScanOptions {
                roots: self.db.library_folder_paths()?,
                threads: 1,
                full: false,
            },
            &|_| {},
            &AtomicBool::new(false),
        )
    }

    fn id(&self, folder: &str) -> i64 {
        let path = self.path(folder);
        self.db
            .library_folders()
            .unwrap()
            .into_iter()
            .find(|f| Path::new(&f.path) == path)
            .unwrap()
            .id
    }

    fn show(&self, root: &str, folder: &str, shown: bool) {
        self.db
            .library_folder_set_shown(self.id(root), folder, shown)
            .unwrap();
    }

    fn state(&self, root: &str) -> FolderState {
        let id = self.id(root);
        self.db
            .library_folders()
            .unwrap()
            .into_iter()
            .find(|f| f.id == id)
            .unwrap()
            .state
    }

    /// File names the Library shows, in path order.
    fn shown(&self) -> Vec<String> {
        let mut paths: Vec<String> = self
            .db
            .tracks_range_exact(None, BrowseMode::Artist, &[], None, 0, 100)
            .unwrap()
            .into_iter()
            .map(|t| t.path)
            .collect();
        paths.sort();
        paths
            .iter()
            .map(|p| Path::new(p).file_stem().unwrap().to_str().unwrap().into())
            .collect()
    }
}

fn outline(tree: &FolderTree) -> Vec<(usize, &str, bool)> {
    tree.folders
        .iter()
        .map(|f| (f.depth, f.name.as_str(), f.shown))
        .collect()
}

#[test]
fn several_folders_make_one_library() {
    let f = fixture();
    assert_eq!(f.shown(), ["4", "1", "2", "3", "loose"]);
    assert_eq!(f.db.library_stats().unwrap().tracks, 5);
}

#[test]
fn hiding_a_folder_leaves_one_whose_name_starts_the_same() {
    let f = fixture();
    f.show("Music", "", false);
    assert_eq!(f.shown(), ["4"]);
    assert_eq!(f.state("Music"), FolderState::Hidden);
    assert_eq!(f.state("Music 2"), FolderState::Shown);
}

#[test]
fn hidden_songs_leave_every_library_view_and_stay_in_playlists() {
    let f = fixture();
    let all =
        f.db.tracks_range_exact(None, BrowseMode::Artist, &[], None, 0, 100)
            .unwrap();
    let album = all[0].album_id.unwrap();
    let ids: Vec<i64> = all.iter().map(|t| t.id).collect();
    let playlist = f.db.playlist_create("Everything").unwrap();
    f.db.playlist_add_tracks(playlist, &ids).unwrap();

    f.show("Music", "A", false);

    assert_eq!(f.shown(), ["4", "3", "loose"]);
    let db = &f.db;
    assert_eq!(db.library_stats().unwrap().tracks, 3);
    assert_eq!(
        db.track_count_exact(None, BrowseMode::Artist, &[]).unwrap(),
        3
    );
    assert_eq!(
        db.browse_values_exact(BrowseMode::Artist, None).unwrap()[0].count,
        3
    );
    assert_eq!(db.album_tracks(album).unwrap().len(), 3);
    assert_eq!(db.album_by_id(album).unwrap().unwrap().track_count, 3);
    assert_eq!(db.plugin_library_count().unwrap(), 3);
    assert_eq!(
        db.plugin_library_page(0, 100, true).unwrap().tracks.len(),
        3
    );
    for context in [
        PlayContext::Album { id: album },
        PlayContext::LibraryView {
            query: None,
            projection_revision: 0,
            sort: None::<TrackSort>,
        },
    ] {
        assert_eq!(db.resolve_context_exact(&context).unwrap().len(), 3);
        assert_eq!(
            db.resolve_context_paths_exact(&context, 100).unwrap().len(),
            3
        );
    }

    // The playlist keeps all five, playable and with their album's cover.
    let listed = db.playlist_tracks(playlist).unwrap();
    assert_eq!(listed.len(), 5);
    assert!(listed
        .iter()
        .all(|t| !t.missing && t.album_id == Some(album)));

    // With nothing left to show the album is gone from the Library, but keeps
    // its id for the playlist.
    f.show("Music", "", false);
    f.show("Music 2", "", false);
    assert_eq!(db.library_stats().unwrap().albums, 0);
    assert!(db.album_by_id(album).unwrap().is_none());
    assert_eq!(
        db.playlist_tracks(playlist).unwrap()[0].album_id,
        Some(album)
    );
}

#[test]
fn the_nearest_tick_decides_and_a_parent_sets_everything_in_it() {
    let f = fixture();
    f.show("Music", "", false);
    f.show("Music", "A/Live", true);
    assert_eq!(f.shown(), ["4", "2"]);
    assert_eq!(f.state("Music"), FolderState::Mixed);
    let tree = f.db.library_folder_tree(f.id("Music")).unwrap();
    assert_eq!(
        outline(&tree),
        [
            (0, "Music", false),
            (1, "A", false),
            (2, "Live", true),
            (1, "B", false),
        ]
    );

    f.show("Music", "", true);
    assert_eq!(f.shown().len(), 5);
    assert_eq!(f.state("Music"), FolderState::Shown);
    let rules: i64 = f
        .db
        .with(|conn| Ok(conn.query_row("SELECT COUNT(*) FROM folder_rules", [], |r| r.get(0))?))
        .unwrap();
    assert_eq!(rules, 0, "ticked is the default and needs no rule");
}

#[test]
fn new_files_follow_the_folder_they_arrive_in() {
    let f = fixture();
    f.show("Music", "A", false);
    for file in ["Music/A/New/5.flac", "Music/New/6.flac"] {
        let path = f.path(file);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, b"fixture").unwrap();
    }
    assert_eq!(f.scan().unwrap().added, 2);
    assert_eq!(f.shown(), ["4", "3", "6", "loose"]);
}

#[test]
fn an_unreachable_folder_does_not_stop_the_others() {
    let f = fixture();
    std::fs::rename(f.path("Music"), f.path("unmounted")).unwrap();
    std::fs::write(f.path("Music 2/C/7.flac"), b"fixture").unwrap();

    let error = f.scan().unwrap_err().to_string();
    assert!(error.contains("music folder not found"), "{error}");
    assert!(
        error.contains("other music folders were scanned"),
        "{error}"
    );
    assert_eq!(f.db.library_stats().unwrap().tracks, 6, "nothing was lost");

    // The same for a mount point with nothing mounted on it.
    std::fs::create_dir(f.path("Music")).unwrap();
    let error = f.scan().unwrap_err().to_string();
    assert!(error.contains("holds no audio files"), "{error}");
    assert_eq!(f.db.library_stats().unwrap().tracks, 6);
}

#[test]
fn a_removed_folder_comes_back_with_its_tracks_when_added_again() {
    let f = fixture();
    let before =
        f.db.tracks_range_exact(None, BrowseMode::Artist, &[], None, 0, 100)
            .unwrap();
    f.show("Music", "B", false);
    f.db.library_folder_remove(f.id("Music")).unwrap();
    assert_eq!(f.shown(), ["4"]);
    assert_eq!(f.scan().unwrap().removed, 0);
    assert_eq!(f.shown(), ["4"]);

    f.add("Music");
    let after =
        f.db.tracks_range_exact(None, BrowseMode::Artist, &[], None, 0, 100)
            .unwrap();
    let ids =
        |tracks: &[crescendo_core::model::Track]| tracks.iter().map(|t| t.id).collect::<Vec<_>>();
    assert_eq!(ids(&after), ids(&before));
}

#[test]
fn overlapping_folders_are_refused() {
    let f = fixture();
    let add = |folder: &str| {
        f.db.library_folder_add(f.path(folder).to_str().unwrap())
            .map_err(|e| e.to_string())
    };
    assert!(add("Music").unwrap_err().contains("already a music folder"));
    assert!(add("Music/A").unwrap_err().contains("as part of"));
    assert!(add("").unwrap_err().contains("remove that one first"));
    assert!(f.db.library_folder_add("Music").is_err());
    assert!(f
        .db
        .library_folder_set_shown(f.id("Music"), "../Music 2", false)
        .is_err());
    add("Music 3").unwrap();
}

/// Tracks are identified by their path text, so the folder an older version
/// saved with a trailing slash must keep giving the same paths.
#[test]
fn the_saved_music_folder_becomes_the_first_one() {
    let f = fixture();
    let saved = format!("{}/", f.path("Music").display());
    f.db.with(|conn| {
        conn.execute("INSERT INTO prefs VALUES ('library_path', ?1)", [&saved])?;
        conn.execute_batch(
            "DROP TABLE library_folders; DROP TABLE folder_rules; \
             DROP INDEX idx_tracks_library_order; ALTER TABLE tracks DROP COLUMN hidden; \
             PRAGMA user_version = 17;",
        )?;
        Ok(())
    })
    .unwrap();
    let Fixture { tmp, db } = f;
    drop(db);
    let db = Db::open(&tmp.path().join("library.db")).unwrap();
    let f = Fixture { tmp, db };

    assert_eq!(f.db.library_folder_paths().unwrap(), [f.path("Music")]);
    let result = f.scan().unwrap();
    assert_eq!((result.added, result.updated, result.removed), (0, 0, 0));
    assert_eq!(result.expected, 4);
}
