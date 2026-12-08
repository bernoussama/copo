// COPO : diagramme de Voronoï de segments (Boost.Polygon, licence Boost 1.0) compilé en WebAssembly.
#include <vector>
#include <cstdint>
#include "boost/polygon/voronoi_builder.hpp"
#include "boost/polygon/voronoi_diagram.hpp"
using namespace boost::polygon;
static std::vector<double> OUT;
static std::vector<int32_t> IN;
extern "C" {
__attribute__((export_name("vin"))) int32_t* vin(int n) { IN.assign(n, 0); return IN.data(); }
__attribute__((export_name("vout"))) double* vout() { return OUT.data(); }
// IN : nseg × (x0,y0,x1,y1) entiers. Sortie : par arête primaire finie (une seule des deux jumelles) :
// x0 y0 x1 y1 courbe  cat1 idx1 cat2 idx2   (cat : 0 point de départ, 1 point de fin, 2 segment)
__attribute__((export_name("vbuild"))) int vbuild(int nseg) {
  voronoi_builder<int32_t> vb; voronoi_diagram<double> vd;
  for (int i = 0; i < nseg; i++) { const int32_t* s = &IN[4 * i]; vb.insert_segment(s[0], s[1], s[2], s[3]); }
  vb.construct(&vd); OUT.clear();
  for (auto it = vd.edges().begin(); it != vd.edges().end(); ++it) {
    const auto& e = *it; if (!e.is_primary() || !e.is_finite()) continue; if (&e > e.twin()) continue;
    const auto* c1 = e.cell(); const auto* c2 = e.twin()->cell();
    auto cat = [](const voronoi_cell<double>* c) { auto k = c->source_category(); return k == SOURCE_CATEGORY_SEGMENT_START_POINT ? 0 : k == SOURCE_CATEGORY_SEGMENT_END_POINT ? 1 : 2; };
    OUT.push_back(e.vertex0()->x()); OUT.push_back(e.vertex0()->y()); OUT.push_back(e.vertex1()->x()); OUT.push_back(e.vertex1()->y());
    OUT.push_back(e.is_curved() ? 1 : 0); OUT.push_back(cat(c1)); OUT.push_back((double)c1->source_index()); OUT.push_back(cat(c2)); OUT.push_back((double)c2->source_index());
  }
  return (int)(OUT.size() / 9);
}
}
