# BloodGauge

**Correctness before speed.** A small, unofficial benchmark harness for Blood and other languages. Pin the workload, verify each result against an independent oracle, measure fresh-process execution, then compare versions using auditable raw reports.

This is an experimental public release candidate (0.1.0-rc.1). It is independent of, and not affiliated with, the Blood language project or Anomaly. Blood remains experimental; this tool does not establish that Blood is safe for production.

## Why this exists

A faster program is not an improvement if its answer is wrong. BloodGauge focuses on a defined independent result for each seeded case, repeatable local manifests, exact failure replay, and compatibility-aware comparison of reports across compiler versions. All implementations must match the oracle, even if they agree with each other.

Related tools are excellent alternatives: [Blood's bbench](https://github.com/anomalyco/blood/blob/dev/apps/bbench/README.md) offers native benchmarking facilities, [blood-benchmarks](https://github.com/anomalyco/blood-benchmarks) provides an upstream benchmark corpus, and [Hyperfine](https://github.com/sharkdp/hyperfine) is a mature general-purpose command benchmark. This project is not the first cross-language benchmark; its narrow focus is a simple independent-oracle and reproducible version-comparison workflow.

The harness uses Node.js built-ins and an optional tiny Linux C launcher; the first workload is implemented in native Blood and JavaScript, and a third implementation in Python acts as oracle. No npm runtime dependencies, commercial datasets, or bundled compiler binaries.

## Quick start

Locally verified: **Linux x86-64**, Node.js 24.24.0, Blood 0.0.29 and 0.0.30, Clang 19, GCC 14, Python 3. Requires Node 20+, Clang 16+ (19 recommended), C compiler, Python 3, Bash, curl, tar and sha256sum. Use a fresh extraction; no global install.

~~~sh
# One command: unit/process tests, independent oracle, pinned compiler,
# native/VM tests, binary build, complete benchmark and report verification.
bash scripts/verify.sh --version 0.0.30
~~~

Use an already-downloaded official release archive:

~~~sh
bash scripts/verify.sh --version 0.0.30 /path/to/blood-0.0.30-linux-x86_64.tar.gz
~~~

The report is written to build/verified-0.0.30.report.json. An optional official archive is checked with the same pinned SHA-256. The bootstrap refuses an existing toolchain directory. If this version is already built, rerun benchmarks with a new report filename rather than repeating installation.

~~~sh
node bloodgauge.cjs --help
node bloodgauge.cjs validate examples/histogram/manifest-0.0.30.json
node bloodgauge.cjs replay examples/histogram/manifest-0.0.30.json large blood --execute-trusted --rss-launcher ../../build/measure
node bloodgauge.cjs run examples/histogram/manifest-0.0.30.json run-new.json --execute-trusted --rss-launcher ../../build/measure
node bloodgauge.cjs verify run-new.json
~~~

The launcher path is relative to the manifest, not the shell directory. Without it, wall-only mode records RAM as unknown. Native memory measurement is Linux-only, and this release makes no macOS or Windows validation claim. A manifest is a list of trusted local executable commands, not downloaded code. See [security boundaries](SECURITY.md) before running one.

## Compare compiler versions

Both supported Blood versions are pinned and built in their own working directory and cache. The commands below use one identical fixture and the same Node control runtime; they do not modify either compiler.

~~~sh
bash scripts/verify.sh --version 0.0.29
# If not already installed/built:
bash scripts/verify.sh --version 0.0.30
node bloodgauge.cjs compare build/verified-0.0.29.report.json build/verified-0.0.30.report.json --threshold 10 --out version-diff.json
~~~

The comparison first checks configuration, runner and environment fingerprints; it exposes changed executable and artifact hashes. A nonzero performance difference does not indicate incorrect results. Exit 3 flags at least one threshold crossing (including the unchanged Node control), so repeat runs under controlled load before diagnosing compiler regressions. Absolute timings from unlike machines are not comparable.

## Use your own benchmark

1. Copy and read examples/histogram/manifest.template.json.
2. Specify trusted executable/argument arrays and exact expected outputs derived from an independent implementation or specification. Use multiple seeds and sizes. Optionally list relative artifact files for SHA-256 tracking (the executable itself is always fingerprinted).
3. Implement a program emitting one JSON object containing result and optional integer compute_ns. The expected result protocol supports exact safe integers, strings, booleans, null, arrays, and dictionaries; decimal or exponential numeric tokens in results are rejected.
4. Validate the manifest before running it; validation never executes commands. Run using the explicit --execute-trusted acknowledgement, inspect the raw report, and retain it for later comparisons.

See [protocol details](docs/protocol.md), [measurement and compatibility](docs/methodology.md), [contributing](CONTRIBUTING.md), and [security](SECURITY.md).

## Exit codes and evidence

| Exit | Meaning |
|---|---|
| 0 | Requested command completed and each measured/warmup result checked |
| 2 | Invalid input, incompatible reports, failed benchmark, or execution/I/O limit |
| 3 | Comparable reports; one or more measured medians exceeded the regression threshold |

No passing report is written for incorrect results. A mismatch reports engine ID, fixture ID, seed, exact result path and expected/observed values, and a replay argument array. Reports do not overwrite existing files. Verification checks internal consistency, not cryptographic authenticity or trust in the workload.

Initial local validation includes two actual Blood compilers, six independent deterministic cases (multiple seeds; up to one million values), Node unit/process tests, native and VM tests, and actual report generation/comparison. Performance figures are deliberately not advertised as universal language rankings. See the methodology for limitations.

## License

Released under the [MIT License](LICENSE).
