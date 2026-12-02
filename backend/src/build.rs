fn main() {
    // Recompile whenever a migration file is added or changed.
    println!("cargo:rerun-if-changed=migrations");
}
