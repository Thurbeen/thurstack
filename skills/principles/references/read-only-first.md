# read-only-first

**Rule.** Look before touching. Use read-only means first: read state, logs, signals and history
before proposing any change. Live writes are gates, not defaults.

**Why.** Reading cannot make an incident worse. A change made before the situation is understood
often adds a second problem to the first.

**Check.**

- The diagnosis or plan cites what was read.
- Every live write was approved at a gate, and nothing was written while still investigating.
