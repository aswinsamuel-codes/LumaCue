# LumaCue — LED Dance Show System (Powered by Aswin Samuel)

**Phase:** 1 — Discovery · **Updated:** 29 Oct 2026
**Constraints:** ~10 dancers · event first week of Dec 2026 · budget ₹20,000
**Next action:** owner wires up and runs the bench sync test (`../firmware/bench_sync_test/README.md`); owner reviews `software_architecture.md` and decides desktop vs web.

## Done
| File | Status |
|---|---|
| [existing_software_assessment.md](existing_software_assessment.md) | Done (code read; not hardware-tested) |
| [owner_suggestions_and_requirements.md](owner_suggestions_and_requirements.md) | Pending owner input |
| [software_gap_analysis.md](software_gap_analysis.md) | Draft (benchmarks unverified) |
| [software_change_plan.md](software_change_plan.md) | Proposed, awaiting approval |
| [decision_log.md](decision_log.md) | Started |
| [software_architecture.md](software_architecture.md) | Draft for review — platform decision open |
| [hardware_components_review.md](hardware_components_review.md) | Done (analysis only; parts untested, prices unverified) |
| [handband_and_costume_layers.md](handband_and_costume_layers.md) | Idea for review: hand-band + costume layers and show sections; Light Dance Pro review |
| [autonomous_session_report.md](autonomous_session_report.md) | 30 Oct 2026 software session: what changed, what was verified, what the owner needs to do (branch `lumacue/autonomous-session`, not pushed) |
| [session_report_2026-12-05_mac_setup.md](session_report_2026-12-05_mac_setup.md) | 5 Dec 2026: repo set up on a Mac, **first ESP32 compile**; costume **segments with their own LED counts and GPIO pins** (11-segment LED suit template, compiles); next: flash and run on a real ESP32 |
| [../firmware/esp32/](../firmware/esp32/README.md) | ESP32 + ESP-NOW costume and base sketches, same protocol as the bench. **Compiles (5 Dec 2026), not yet flashed** |
| [../firmware/bench_sync_test/](../firmware/bench_sync_test/README.md) | Base + test-costume firmware, wiring, test plan T1–T11. Compiles for Nano; **not yet run on hardware** |

## Not started (created when the work is actually done)
research_report.md · technical_design.md · bom_and_cost_estimate.csv · prototype_build_plan.md · show_programming_workflow.md · market_validation_and_business_model.md · risk_register.md · software_product_requirements.md · software_landscape_and_competitor_review.md · software_mvp_roadmap.md · software_test_plan.md · timeline/show-mode wireframe
