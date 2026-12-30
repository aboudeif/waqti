// Waqti desktop shell (Tauri 2). The application itself is the web
// frontend in `src/`; activities, reminders, Pomodoro state and
// settings persist in the webview's IndexedDB/localStorage on the
// device. The native side only hosts the window — no account, no
// backend, no network calls, no tracking.

/// Start the desktop application.
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("error while running Waqti");
}
