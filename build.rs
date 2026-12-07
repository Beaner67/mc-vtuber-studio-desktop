fn main() {
    println!("cargo:rerun-if-changed=dist");
    println!("cargo:rerun-if-changed=desktop/studio.ico");
    println!("cargo:rerun-if-changed=desktop/studio.rc");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        let msvc = std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc");
        let out = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap())
            .join(if msvc { "studio.res" } else { "studio-icon.o" });
        let status = if msvc {
            std::process::Command::new("rc.exe").args(["/nologo", "/fo"]).arg(&out).arg("desktop/studio.rc").status()
        } else {
            std::process::Command::new(std::env::var_os("WINDRES").unwrap_or_else(|| "windres".into()))
                .arg("desktop/studio.rc").args(["-O","coff","-o"]).arg(&out).status()
        }.expect("Run the Windows SDK resource compiler or MinGW windres to embed the app icon");
        assert!(status.success(), "Could not compile the app icon");
        println!("cargo:rustc-link-arg-bins={}", out.display());
    }
    assert!(
        std::path::Path::new("dist/index.html").is_file(),
        "Build the studio assets with npm ci and npm run build before compiling the Rust executable."
    );
}
