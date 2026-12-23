//! Settings > Library > Music folders, and the window that shows one folder's
//! subfolders with a tick box each.

use crate::state::AppState;
use crescendo_core::model::{FolderTree, LibraryFolder};
use crescendo_core::Db;
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl};
use tauri_plugin_dialog::DialogExt;

async fn run<T: Send + 'static>(
    state: &AppState,
    job: impl FnOnce(&Db) -> anyhow::Result<T> + Send + 'static,
) -> Result<T, String> {
    let db = state.db.clone();
    tauri::async_runtime::spawn_blocking(move || job(&db))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("{e:#}"))
}

/// A change to what the Library shows, for every window and the plugins.
fn changed(app: &AppHandle) {
    let _ = app.emit("library:changed", ());
}

#[tauri::command]
pub async fn library_folders(state: State<'_, AppState>) -> Result<Vec<LibraryFolder>, String> {
    run(&state, Db::library_folders).await
}

/// Let the user pick a folder and add it. Does nothing if they cancel.
#[tauri::command]
pub async fn library_folder_add(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    let (sender, receiver) = tokio::sync::oneshot::channel();
    app.dialog()
        .file()
        .set_title("Add a music folder")
        .pick_folder(move |path| {
            let _ = sender.send(path);
        });
    let Some(selected) = receiver.await.map_err(|e| e.to_string())? else {
        return Ok(());
    };
    let path = selected.into_path().map_err(|e| e.to_string())?;
    let path = path
        .into_os_string()
        .into_string()
        .map_err(|_| "that folder's path is not valid UTF-8".to_string())?;
    run(&state, move |db| db.library_folder_add(&path)).await?;
    changed(&app);
    Ok(())
}

#[tauri::command]
pub async fn library_folder_remove(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
) -> Result<(), String> {
    run(&state, move |db| db.library_folder_remove(id)).await?;
    changed(&app);
    Ok(())
}

/// Show or hide a folder in the Library with everything in it. `folder` is
/// relative to the music folder `id`; blank means that folder itself.
#[tauri::command]
pub async fn library_folder_set_shown(
    app: AppHandle,
    state: State<'_, AppState>,
    id: i64,
    folder: String,
    shown: bool,
) -> Result<(), String> {
    run(&state, move |db| {
        db.library_folder_set_shown(id, &folder, shown)
    })
    .await?;
    changed(&app);
    Ok(())
}

#[tauri::command]
pub async fn library_folder_tree(
    state: State<'_, AppState>,
    id: i64,
) -> Result<FolderTree, String> {
    run(&state, move |db| db.library_folder_tree(id)).await
}

/// Open the window with one music folder's subfolders, or switch it there.
#[tauri::command]
pub async fn open_folders_window(app: AppHandle, id: i64) -> Result<(), String> {
    let url = format!("/folders?id={id}");
    if let Some(win) = app.get_webview_window("folders") {
        win.eval(&format!("window.location.href = '{url}'"))
            .map_err(|e| e.to_string())?;
        win.unminimize().map_err(|e| e.to_string())?;
        win.set_focus().map_err(|e| e.to_string())?;
        return Ok(());
    }
    tauri::WebviewWindowBuilder::new(&app, "folders", WebviewUrl::App(url.into()))
        .title("Music folder")
        .inner_size(520.0, 640.0)
        .min_inner_size(320.0, 240.0)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}
