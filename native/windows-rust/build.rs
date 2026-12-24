use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let rc_path = manifest_dir.join("resources").join("eden-hydra.rc");
    let icon_rel_from_rc = manifest_dir.join("resources").join("../../icons/eden-hydra.ico");

    println!("cargo:rerun-if-changed={}", rc_path.display());
    println!("cargo:rerun-if-changed={}", icon_rel_from_rc.display());
    println!("cargo:rerun-if-changed=build.rs");

    let target_os = env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if target_os != "windows" {
        return;
    }

    // Resolve the icon relative to native/windows-rust/ (matches native/icons/eden-hydra.ico)
    // and also support ../../icons/eden-hydra.ico in case of alternate layouts.
    let icon_exists = manifest_dir.join("../icons/eden-hydra.ico").exists()
        || manifest_dir.join("../../icons/eden-hydra.ico").exists();

    if !icon_exists {
        println!(
            "cargo:warning=Icon file not found (expected native/icons/eden-hydra.ico); skipping windres resource embedding."
        );
        return;
    }

    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let res_obj = out_dir.join("eden-hydra-res.o");

    let windres = env::var("WINDRES").unwrap_or_else(|_| "x86_64-w64-mingw32-windres".to_string());
    let status = Command::new(&windres)
        .arg("-I")
        .arg(manifest_dir.join("resources"))
        .arg("-i")
        .arg(&rc_path)
        .arg("-O")
        .arg("coff")
        .arg("-o")
        .arg(&res_obj)
        .status();

    match status {
        Ok(s) if s.success() => {
            println!("cargo:rustc-link-arg-bins={}", res_obj.display());
        }
        Ok(s) => {
            panic!("{} failed with exit status: {}", windres, s);
        }
        Err(e) => {
            panic!("Failed to execute {}: {}", windres, e);
        }
    }
}
