# Seconds-Normalized L0 Player Archetypes (`B0`, `A1`–`A5`)

Example experiment and grid configurations exercising `SFVSecondsPolicyRule` (`SFV_ARCHETYPE_PRESETS`) and the `jung_2025` and `hunt_then_watch` swipe models on the 2 s AOM CTC per-title catalogues (`SVT-AV1` and `x265`, unrolled 3× via `"content_loops": 3` so rapid zapping sessions do not exhaust the 17-clip feed).

## Archetypes

| Archetype | Role | Active + Preload | Lookahead Staircase | Gate / Preempt | ABR Law & Ceilings |
|---|---|---|---|---|---|
| `B0_Legacy` | Seconds-normalized no-prefetch baseline | `4 + 0 s` | None (`0`) | `0 / 0 s` (`C = 2`, unpaced) | `goodput_stock` (`0.90`) |
| `A1_Zapper` | Aggressive feed zapper | `6 + 16 s` | `[4, 4, 4, 2, 2] s` (`BF`) | `0 / 0 s` (`C = 3`, `M_pre = 2`) | `goodput_ttfb` (`0.85`, `V_pre <= 75`) |
| `A2_Quality` | Quality-first viewer | `10 + 2 s` | `[2] s` (`DF`) | `6.0 / 2.5 s` (`C = 2`) | `quality_greedy` (`V_cold <= 82`) |
| `A3_FastStart` | Two-phase startup | `8 + 6 s` | `[2, 2, 2] s` (`DF`) | `2.0 / 1.5 s` (`C = 2`) | `hybrid_vmaf` (`seg 0` lowest rung) |
| `A4_Eco` | Cellular data-saver | `6 + 2 s` | `[2] s` (`DF`) | `4.0 / 2.0 s` (`C = 1`) | `hybrid_vmaf` (`V_act <= 70`, `V_pre <= 58`) |
| `A5_Balanced` | Calibrated staircase reference | `8 + 14 s` | `[6, 4, 2, 2] s` (`DF`) | `4.0 / 2.0 s` (`C = 2`) | `hybrid_vmaf` (`V_cold <= 65`) |

## Running single experiments and grids

```bash
# Fast two-UE constant-rate comparison (A1_Zapper vs A2_Quality under skip streaks)
uv run capcsp run configs/experiments/l0-archetypes/constant-rate-a1-vs-a2-htw.json

# Single closed-loop 5G run on contested cell M04 (A5_Balanced)
uv run capcsp run configs/experiments/l0-archetypes/m04-a5-balanced-htw.json

# Core-4 closed-loop 5G grid (5 cells x 2 codecs x 4 archetypes x 2 swipe models x 3 seeds = 240 cells)
uv run capcsp grid configs/grids/l0-archetypes-core4-5g.json --jobs 12

# Full-6 closed-loop 5G grid (5 cells x 2 codecs x 6 archetypes x 2 swipe models x 3 seeds = 360 cells)
uv run capcsp grid configs/grids/l0-archetypes-full6-5g.json --jobs 12
```
