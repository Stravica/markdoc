use std::process::Command;

fn main() {
    // Capture git commit hash at build time
    let git_hash = Command::new("git")
        .args(["rev-parse", "--short=7", "HEAD"])
        .output()
        .ok()
        .and_then(|output| {
            if output.status.success() {
                String::from_utf8(output.stdout).ok()
            } else {
                None
            }
        })
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| "unknown".to_string());

    // Set environment variable for use in lib.rs
    println!("cargo:rustc-env=GIT_COMMIT_HASH={}", git_hash);

    // Get version from Cargo.toml
    let version = env!("CARGO_PKG_VERSION");

    // Output build information (displayed during compilation)
    println!(
        "cargo:warning=Building MarkDoc version {} (commit: {})",
        version, git_hash
    );

    tauri_build::build()
}
