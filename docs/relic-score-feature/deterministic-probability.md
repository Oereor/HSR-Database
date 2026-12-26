# Deterministic relic probability

The reference population is one natural level-15 five-star relic conditioned on its legal slot and main stat. Main-stat drop frequency cancels under conditioning. The probability config and compiled upstream affixes supply selection weights, reveal and enhancement policies, and grade counts.

Start with mass 1 on the empty subset. For every retained subset T, move a fraction wᵢ / Σⱼ∉T wⱼ of its mass to T ∪ {i}. Both sums exclude the main stat if it can be a substat. Stop at size four. The fourth stat of a three-line drop uses the same weighted sampling rule, so both starting cases have the same final subset distribution. Each of the four stats generates once before any stat is eligible for upgrades.

For a chosen set S, convolve its four single-roll distributions to get A. Average the same four single-roll distributions to get B. Apply B once per upgrade, using four upgrades after the reveal for three-line drops and five for four-line drops. Mix the branches using their configured probabilities and mix the conditional results using the subset masses.

A roll has utility (base + grade × step) × effective weight / (base + max grade × step). Decode decimal input as rational numbers and place every coefficient on a common exact integer lattice. This also handles identical values across different roll sequences. Observed affixes use the actual rarity's base and step and the five-star denominator. This retains substat normalization for partially upgraded and lower-rarity pieces. The percentile includes probability at the observed value. It is 1 at zero in the all-zero case.

The reference implementation materializes sparse maps by convolution. Probability arithmetic is binary64 while utility arithmetic is exact. The ordered-selection test checks all exclusion classes. A separate two-grade model enumerates individual grade outcomes and checks against rational masses on a common denominator, including queries immediately before and at each atom. The offline Monte Carlo check uses the existing independent natural generator and a Dvoretzky–Kiefer–Wolfowitz simultaneous bound. Run it with `pnpm exec tsx scripts/relic-score/probability-reference-check.ts`.

At one million samples per case, the maximum CDF differences were 0.000394 (CRIT DMG main) and 0.000420 (Outgoing Healing main), within the simultaneous bound of 0.002037. At the first atom with CDF at least 0.999, the respective exact-support tails were 0.000989 and 0.001000. Sampling produced 0.000971 and 0.001009.

## Factored CDF

Condition on the four upgrade counts, whose joint masses are multinomial. Given those counts, grade draws are independent. The grade sum for a stat with n rolls is the n-fold convolution of its single-roll grade distribution. Across a pair of stats, merge equal exact sums, sort the support and keep prefix masses. For each left atom, include the right prefix at or below the residual threshold. Both supports are sorted, so the right index only moves down. Comparisons use binary64 coordinates only where their error intervals establish the order. Overlapping intervals and overflowing coordinates fall back to exact integer comparisons.

For the current 12-stat, two-step model, the positive-probability sums and products use fewer than 4,096 rounding steps along any contributing arithmetic path, counting the selection, grade, pair, allocation and subset fan-ins. The standard binary64 product bound γ₄₀₉₆ is below 4.6×10⁻¹³. Allowing for normalization by rounded totals and rounding the config probabilities gives a conservative absolute CDF bound of 2×10⁻¹². The reference test checks exact observed atoms across three exclusions against that tolerance. The bound concerns probability arithmetic. Utility has no grid or rounding error.

Run `node --expose-gc --import tsx scripts/relic-score/probability-benchmark.ts` after data generation. Seven Windows/Node 24.21.0 runs used the same eight-character Enka fixture. Input load and decoding took 8.8 ms. Memory is the largest sampled increase in heap plus ArrayBuffers after the cold scan, including transient allocations.

| Query set | Cold median / p95 (ms) | Cache hit median / p95 (ms) | Sampled increase (MiB) |
| --- | ---: | ---: | ---: |
| One character, sparse | 64.3 / 70.8 | 0.13 / 0.15 | 9.3 |
| One character, equal | 91.0 / 99.3 | 0.18 / 0.30 | 43.5 |
| One character, dense | 84.2 / 89.3 | 0.28 / 0.40 | 15.1 |
| Eight characters, live weights | 560.2 / 568.5 | 0.92 / 1.15 | 60.9 |
