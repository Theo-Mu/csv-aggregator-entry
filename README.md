# Fastest CSV Key-Value Aggregator in Node — v3

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-csv-key-value-aggregator-in-node-b4a32c8f.svg)](https://make.fun/bounty/u-bryanphan-fastest-csv-key-value-aggregator-in-node-b4a32c8f)
[![Rank](https://make.fun/badge/u-bryanphan-fastest-csv-key-value-aggregator-in-node-b4a32c8f/Theo-Mu/csv-aggregator-entry/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-csv-key-value-aggregator-in-node-b4a32c8f)
[![Reward](https://make.fun/badge/u-bryanphan-fastest-csv-key-value-aggregator-in-node-b4a32c8f/Theo-Mu/csv-aggregator-entry/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-csv-key-value-aggregator-in-node-b4a32c8f)

Bounty: [Fastest CSV Key-Value Aggregator in Node on make.fun](https://make.fun/bounty/u-bryanphan-fastest-csv-key-value-aggregator-in-node-b4a32c8f)
Slug: `u-bryanphan-fastest-csv-key-value-aggregator-in-node-b4a32c8f`
Prize: $4.50 total, 3 places ($2.25 / $1.35 / $0.90), entry fee $0.50 USDC.
Deadline: Tue 2026-12-15 09:00 UTC (Taipei 2026-12-15 17:00).
Repo at most 1 MiB. No submission, no fee paid yet (v3 is local only).

## Rules that matter (from the kit's competition.yaml — the brief alone is wrong)

- Entrypoint is **`main.ts`** at the repo root, run by Node 22 (grader runs
  Node 22.23.4). `main.ts` is a 22-byte trampoline, `require("./agg.cjs");` —
  the real program lives in `agg.cjs` so Node 22 never pays `.ts`
  type-stripping on it.
- **Not stdin/stdout.** The program reads the only file in `/input/<id>.in`
  and writes the answer to `/output/<id>.out`. Stdin is closed, stdout unread.
  `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` env vars override `/input` /
  `/output` (the harness's mount stand-ins; on the process driver they point
  at temp dirs, in a container at `/input` / `/output`).
- Each non-empty line is one row: a key, a comma, then a signed 32-bit
  integer in plain decimal (`-` before a negative, no `+`, no leading zero).
  Key: 1–32 printable ASCII chars (space to `~`) other than the comma, never
  starting/ending with a space, may hold spaces inside. Lines end LF, or
  CRLF in one hidden test; the last line may or may not end with a line
  break. Empty lines (in a CRLF file, a lone CR) are ignored.
- Answer: one line per distinct key — key, one space, sum in plain decimal —
  sorted by key in ascending byte order (ASCII: `A` before `B` before `a`,
  `a` before `a b` before `ab`). JavaScript's default string sort gives this
  order; localeCompare does not. Every sum is within 2^53 − 1, so ordinary
  JavaScript numbers add them exactly.
- Hidden tests: 10 tests, 1 row to 300,000 rows (~6.3 MB max), caps 1.4 s
  (seven smaller) / 1.8 s (three largest). Qualifying trial is the mean
  wall-clock of two graded runs; the 9 fastest passing entrants become
  contenders and run the timing heat (CPU µs, trimmed mean of 5 runs net of
  the null-entry control). A later entry passes an earlier one only at 95%
  confidence. Dev board runs the 3 public examples; its cpu_us is the sum
  over the 3 cases, and under 20 ticks it is timed amplified (100×).

## Method (v3)

- **Single-pass Uint8Array scan:** one `while` loop over a Uint8Array view
  of the input finds the comma while computing FNV-1a, then parses the
  integer until a byte < 48 (stops at `\r` / `\n` / EOF). No `indexOf`
  calls, no second scan, no C++ boundary crossings per line.
- **Open-addressing hash:** FNV-1a over raw key bytes into a power-of-two
  table. Keys live in the input Buffer itself (the arena); the table stores
  one packed Uint32 per key — `(start << 6) | keyLen` (start < 2^26,
  keyLen ≤ 32) — plus the hash and the running sum. No per-key objects, no
  Buffer slices. Grow check only in the new-key branch against a
  precomputed integer limit; initial cap sized from the input size
  (clamped to 65536) so distinct-20k never grows.
- **Output:** one latin1 string for the whole input; key strings are O(1)
  slices of it (V8 SlicedString, no copy), each carrying its table slot
  after a NUL byte; default (native, comparator-free) sort — for ASCII keys
  that is byte order, and NUL is smaller than any key char so a prefix key
  still sorts first; the slot gives the sum directly.
- Integer parse is a plain digit loop. SWAR was built and ablated in v2 and
  LOST on all 5 tests (JS 32-bit ops cost more than the digit loop saves).

## Test results (v3, 2026-12-09)

- Public examples: **3/3 pass**, kit `grade-local --driver process`:
  **valid, score 100, 3/3 tests passed, 100/100 points over 3 checks**.
- Local edge cases vs an independent oracle, byte-identical: **14/14**,
  incl. CRLF 20k, empty-line runs + no trailing LF, int32 extremes (sum
  4,294,967,294), one key 60k near int32 top, 20k all-distinct keys, empty
  file, single row min-int32 with no trailing LF, tricky sort.
- Ablation (Node 22.21, 5-run medians, net CPU = program CPU − null
  control; 4 bench runs, totals below are the mean of run totals):
  5-test net-CPU total: v1 632 ms, v2 437 ms, v3 **313 ms** — v3 is ~28%
  faster than v2 and ~2× faster than v1. Per test (v3 vs v2): p1 100k
  ~38 vs ~43 ms, zipf 300k ~55 vs ~63 ms, tenkeys 300k ~52 vs ~54 ms,
  longkeys 200k ~91 vs ~135 ms, distinct 20k ~72 vs ~142 ms.
  Dropped after ablation (kept only what wins): the dense-index output
  encoding (no reproducible win), the 16k initial-cap clamp (distinct
  much worse), SWAR parsing (lost in v2).
- The v1/v2 fatal bug this version fixes: they wrote the answer to
  `/output/<id>.in` instead of `/output/<id>.out` (and the old local
  checker read the `.in` back, so it never caught it). The official
  scorer gave v2 **0/3**; v3 scores **3/3, 100/100**.

## Next step

Bundle, check, and submit (browser step, $0.50 USDC entry fee, Hsieh signs
the Phantom approval herself). No submission, no fee paid yet.
Wallet 7X5MjaB845xV3joPiZK7WigDgjVJxjBA9UzwTBLXxmo7 has ~$1.08 USDC
(2026-12-09, after the $0.40 Prefix Finder fee) — enough for the $0.50 fee.
