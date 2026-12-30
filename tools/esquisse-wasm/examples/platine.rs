// Essai : platine 80 × 50, 4 trous Ø3,4 à 10 mm des bords, entraxes 60 × 30 ; résolution, puis entraxe 60 → 67.
use solidcraft_sketch::{ConstraintKind as K, Sketch};
use cad_values::Vec2;
fn v(x: f64, y: f64) -> Vec2 { Vec2::new(x, y) }
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut sk = Sketch::new();
    let p: Vec<usize> = [(0., 0.), (78., 1.), (79., 48.), (1., 51.)].iter().map(|&(x, y)| sk.add_point(v(x, y), None)).collect::<Result<_, _>>()?;
    let l: Vec<usize> = (0..4).map(|i| sk.add_line_pts(p[i], p[(i + 1) % 4], None)).collect::<Result<_, _>>()?;
    for k in [K::Fix { p: p[0] }, K::Horizontal { l: l[0] }, K::Horizontal { l: l[2] }, K::Vertical { l: l[1] }, K::Vertical { l: l[3] }, K::Length { l: l[0], value: 80. }, K::Length { l: l[1], value: 50. }] { sk.add_constraint(k, None)?; }
    let h: Vec<usize> = [(11., 9.), (69., 11.), (71., 41.), (9., 39.)].iter().map(|&(x, y)| sk.add_point(v(x, y), None)).collect::<Result<_, _>>()?;
    let c: Vec<usize> = (0..4).map(|i| { let q = sk.point(h[i]).unwrap_or(v(0., 0.)); sk.add_circle(q, 1.5 + i as f64 * 0.1, Some(h[i]), None) }).collect::<Result<_, _>>()?;
    for k in [K::DistanceX { p: p[0], q: h[0], value: 10. }, K::DistanceY { p: p[0], q: h[0], value: 10. }, K::HorizontalPoints { p: h[0], q: h[1] }, K::VerticalPoints { p: h[0], q: h[3] }, K::VerticalPoints { p: h[1], q: h[2] }, K::HorizontalPoints { p: h[3], q: h[2] },
              K::DistanceX { p: h[0], q: h[1], value: 60. }, K::DistanceY { p: h[0], q: h[3], value: 30. }, K::Diameter { c: c[0], value: 3.4 }, K::Equal { a: c[0], b: c[1] }, K::Equal { a: c[0], b: c[2] }, K::Equal { a: c[0], b: c[3] }] { sk.add_constraint(k, None)?; }
    let js = serde_json::to_string(&sk)?;
    std::fs::write("/tmp/platine.json", &js)?;
    let t = std::time::Instant::now(); let out = copo_esquisse::solve_json(&js); let ms = t.elapsed().as_secs_f64() * 1e3;
    let o: serde_json::Value = serde_json::from_str(&out)?;
    println!("json {} octets, résolution {:.2} ms, statut {}, dof {}, profils {}", js.len(), ms, o["report"]["status"], o["report"]["dof"], o["profiles"]);
    let pts = &o["sketch"]["points"]; println!("H1 = {} ; P2 = {}", pts[5], pts[2]);
    // entraxe 60 -> 67 : on change la valeur dans le JSON résolu et on relance
    let mut s2 = o["sketch"].clone(); for cst in s2["constraints"].as_array_mut().unwrap() { if cst.to_string().contains("\"value\":60.0") { let t = cst.to_string().replace("\"value\":60.0", "\"value\":67.0"); *cst = serde_json::from_str(&t)?; } }
    let t = std::time::Instant::now(); let out2 = copo_esquisse::solve_json(&s2.to_string()); let ms2 = t.elapsed().as_secs_f64() * 1e3;
    let o2: serde_json::Value = serde_json::from_str(&out2)?; println!("après entraxe 67 : {:.2} ms, dof {}, H1 = {}, H2 = {}", ms2, o2["report"]["dof"], o2["sketch"]["points"][5], o2["sketch"]["points"][6]);
    // contrainte redondante : 5e cote
    let mut s3 = o2["sketch"].clone(); let extra = serde_json::json!({"id": "x1", "type": "length", "l": l[2], "value": 81.0}); s3["constraints"].as_array_mut().unwrap().push(extra);
    let o3: serde_json::Value = serde_json::from_str(&copo_esquisse::solve_json(&s3.to_string()))?; println!("cote en conflit : ok {} statut {} échecs {} err {}", o3["ok"], o3["report"]["status"], o3["report"]["failing"], o3["err"]);
    println!("contrainte : {}", o["sketch"]["constraints"][5]);
    Ok(())
}
