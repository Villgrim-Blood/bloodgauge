# Measurement and reproducibility

BloodGauge answers a narrow question: did the exact same trusted seeded workload produce the independently expected answer, and how were the measured durations and process memory distributed?

## Workload, warmup, and metrics

The default histogram fixture uses deterministic integer values. Blood and JavaScript perform the same scan and histogram/median computation; independent Python sorts the generated values and uses a binary search for thresholds. Multiple seeds and six fixture sizes/seeds expose errors that a single dataset could hide. All outputs include exact count, sum, thresholds, median twice (integer representation) and warmup/timed checksums.

Each measured and discarded warmup is a fresh process. The runner rotates engine order for each sample. Warmup runs can warm filesystem caches; they do not preserve JIT state across process invocations. The example independently warms its own compute loop ten times per subprocess, then measures the same repeated calculation. Generation, internal warmup and final serialization are excluded from compute_ns but included in wall time.

Linux optional C launcher uses monotonic time and wait4 for wall duration and target-process peak RSS; units are nanoseconds and KiB. RSS is not whole-tree memory; it includes the target executable and its language runtime, and cannot prove leak freedom. Missing measurement is unknown, not zero. The wall-only default uses Node monotonic time. A launcher cannot be compared to wall-only measurements. Self-reported compute_ns is not independently timed.

The report contains min, median, nearest-rank P90, max and all raw samples. Median changes above a configurable threshold signal a possible regression. A changing Node control indicates environmental drift; do not automatically attribute an observed threshold crossing to the Blood compiler. Repeat suspicious results on the same quiet host. No formal statistical confidence interval, CPU affinity, fixed-frequency controls, cache reset or cycle counters are claimed. Use more samples and controlled host settings for scientific performance claims.

## Reproducible local inputs

The example's Blood 0.0.29 and 0.0.30 release archives are pinned using official release checksums:

| Version and release | Linux x86-64 SHA-256 |
|---|---|
| [0.0.29](https://github.com/anomalyco/blood/releases/tag/v0.0.29) | 9b79537d6096747979ea1d63d92a14aacd4a041ab8e1b4c6e8e74329ab421083 |
| [0.0.30](https://github.com/anomalyco/blood/releases/tag/v0.0.30) | 634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab |

The bootstrap stages only local copies, checks the archive, and never updates automatically. It requires a separately installed compiler. The build script uses version-specific source copy/cache and release optimization level 2; compiler details and executable hash are recorded. Node control code and binary hashes are recorded. No claim of bit-for-bit binary reproducibility across platforms.

To reproduce a report keep the same local host, power/load conditions, runner code/version, Node runtime, engine order, case manifest, build flags, wall/RSS measurement method and launcher binary. Supply a stable host_label to distinguish otherwise identical machine models. The recorded environmental data are descriptive; matching them does not guarantee identical actual hardware or load. The tool will refuse incompatible recorded environments.

Cross-version reports answer a runtime question about compiled workloads, not compiler build speed. Actual version-pair correctness and report comparison were locally tested for 0.0.29 and 0.0.30. No general ranking against other languages follows from this one neutral workload.
