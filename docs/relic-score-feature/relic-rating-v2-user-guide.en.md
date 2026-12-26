# Relic rating V2

Production uses the deterministic Rating V2 model. Character 1505 uses an explicitly approved Physical sphere preference of 0.4, with its original missing source evidence preserved.

For variable slots, V2 combines main stat suitability and enhancement completion with a substat percentile. The highest applicable main preference within each slot has suitability 100%. Lesser preferences reduce only the main contribution. The default split is 35% main and 65% substats for these slots.

Head and hands use the substat percentile alone. Character 1506's sphere and rope have a separate explicit exemption with the same scoring formula. These pieces have no main stat suitability or completion percentage in the rating explanation.

Flat HP, ATK and DEF use 4/9 of the corresponding category preference. This is our rating policy, not a claim to reproduce an official formula. Positive weights can contribute utility even when the stat is not recommended. Effective occurrences count only recommended substats with reliable occurrence evidence.

The substat percentile is the probability that one random natural five-star +15 piece, conditioned on the same character, slot and actual main stat, has no greater substat utility. The browser computes this probability from the natural roll model. It is not a percentage of the theoretical maximum or a farming cost estimate. A wrong main stat retains its own substat distribution.

Build ratings retain existing slot weights and set integrity. The ordinary six-slot main/sub split is effectively 28/72 before the 95/5 stat/set combination. V2 does not use panel targets or breakpoints; panel synthesis failures do not invalidate readable relics.

The browser presentation uses version 3 and scoring algorithm version 3. Missing or blocked profiles give an unavailable score.
