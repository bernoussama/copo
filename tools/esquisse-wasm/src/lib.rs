//! COPO : interface JSON minimale autour du solveur d'esquisse de SolidCraft.
//! solve_json(esquisse) -> { ok, sketch, dof, shown_dof, status, failing, profiles: [[point ids…]…] }
use wasm_bindgen::prelude::*;
use solidcraft_sketch::{Sketch, find_profiles, solve};

#[wasm_bindgen]
pub fn solve_json(input: &str) -> String {
    let mut sk: Sketch = match serde_json::from_str(input) {
        Ok(s) => s,
        Err(e) => return serde_json::json!({ "ok": false, "err": e.to_string() }).to_string(),
    };
    let r = solve(&mut sk);
    let profiles = find_profiles(&sk).len();
    serde_json::json!({
        "ok": true,
        "report": r,
        "profiles": profiles,
        "sketch": sk,
    }).to_string()
}

#[wasm_bindgen]
pub fn version() -> String { env!("CARGO_PKG_VERSION").into() }
