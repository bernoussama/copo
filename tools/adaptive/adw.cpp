// COPO : enveloppe C de l'ébauche adaptative de FreeCAD (Adaptive.cpp, Kresimir Tusek, LGPL 2.1+) sur Clipper2 (Angus Johnson, licence Boost 1.0).
#include "Adaptive.hpp"
#include <vector>
using namespace AdaptivePath;
static std::vector<double> IN, OUT;
static DPaths rd(const double*& p) { DPaths ps; int n = (int)*p++; for (int i = 0; i < n; i++) { int m = (int)*p++; DPath q; for (int j = 0; j < m; j++) { q.push_back({ p[0], p[1] }); p += 2; } ps.push_back(q); } return ps; }
extern "C" {
__attribute__((export_name("ain"))) double* ain(int n) { IN.assign(n, 0); return IN.data(); }
__attribute__((export_name("aout"))) double* aout() { return OUT.data(); }
// IN : toolDia, stepOverFactor, tolerance, helixDia, helixMinDia, stockToLeave, finishing, keepDownRatio, forceInsideOut, opType, puis stock, contours, déjà vidé
// OUT : nRes, puis par résultat : hx hy sx sy flags nPaths, puis par chemin : type n x y …
__attribute__((export_name("arun"))) int arun() {
  const double* p = IN.data(); Adaptive2d a; a.toolDiameter = p[0]; a.stepOverFactor = p[1]; a.tolerance = p[2]; a.helixRampTargetDiameter = p[3]; a.helixRampMinDiameter = p[4]; a.stockToLeave = p[5]; a.finishingProfile = p[6] != 0; a.keepToolDownDistRatio = p[7]; a.forceInsideOut = p[8] != 0; a.opType = (OperationType)(int)p[9]; p += 10;
  DPaths stock = rd(p), paths = rd(p), cleared = rd(p);
  auto res = a.Execute(stock, paths, cleared, [](TPaths) { return false; });
  OUT.clear(); OUT.push_back((double)res.size());
  for (auto& r : res) { int fl = (r.StartPointNotFound ? 1 : 0) | (r.LeadPathFailed ? 2 : 0) | (r.TooManyFailedEngagements ? 4 : 0) | (r.UnclearedAreaRemains ? 8 : 0) | (r.FailedToSetUpFinishingPass ? 16 : 0) | (r.FinishingLeadInFailed ? 32 : 0);
    OUT.push_back(r.HelixCenterPoint.first); OUT.push_back(r.HelixCenterPoint.second); OUT.push_back(r.StartPoint.first); OUT.push_back(r.StartPoint.second); OUT.push_back(fl); OUT.push_back(r.ReturnMotionType); OUT.push_back((double)r.AdaptivePaths.size());
    for (auto& tp : r.AdaptivePaths) { OUT.push_back(tp.first); OUT.push_back((double)tp.second.size()); for (auto& q : tp.second) { OUT.push_back(q.first); OUT.push_back(q.second); } } }
  return (int)OUT.size();
}
}
#include <ctime>
extern "C" __attribute__((import_module("env"), import_name("now_ms"))) double now_ms();
extern "C" clock_t clock(void) { return (clock_t)(now_ms() * (CLOCKS_PER_SEC / 1000.0)); } // horloge fournie par la page (performance.now)
