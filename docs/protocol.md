# Manifest and output protocol (v1)

A manifest is a JSON object. Duplicate keys, malformed JSON, excessive depth/size, non-integer numeric tokens, unknown fields, duplicate IDs and out-of-bounds limits are rejected. Validation is read-only. Paths and arguments must not contain secrets.

## Example

~~~json
{
  "schema": 1,
  "suite": "small-check",
  "host_label": "my-linux-host",
  "repeats": 7,
  "warmups": 1,
  "timeout_ms": 10000,
  "suite_timeout_ms": 120000,
  "engines": [
    {"id":"blood","version":"0.0.30","argv":["./blood-histogram-0.0.30"]},
    {"id":"node","version":"v24.24.0","argv":["node","histogram.cjs"],"artifact_paths":["histogram.cjs"]}
  ],
  "cases": [
    {
      "id":"tiny","seed":5,"args":["1","5","3"],
      "expected":{"count":1,"sum":109,"above":0,"median_twice":218,"warm_checksum":16660,"round_checksum":4998}
    }
  ]
}
~~~

The included histogram template is the actual working multi-case example; its generated versioned manifests record compiler build details and actual Node version.

- IDs: 1–64 ASCII characters, start with a letter, then letters, digits, underscore, dot or hyphen. Unique engines and cases.
- 2–16 engines; 1–128 cases; 3–100 measured samples; 0–20 discarded warmups per engine-case. No more than 10,000 total invocations.
- timeout_ms: 100–3,600,000; suite_timeout_ms is optional (100–3,600,000; default 600,000 ms). Timeouts use monotonic clocks for suite budgeting and process measurement.
- engine argv: actual executable first; remaining elements passed literally with no automatic shell or interpolation. Command plus case argument arrays are passed together. Explicitly starting a shell is possible only by trusting a manifest that names one; never do so for unreviewed input.
- version is a declared engine version; build optional explanatory text; artifact_paths optional list of at most 8 relative ordinary files underneath the manifest directory. Symlink escapes rejected. Executables and listed artifacts are SHA-256 hashed before and after execution. This is a consistency check, not a sandbox or attestation.
- case seed optional nonnegative safe integer label; expected is exact JSON; args are strings passed unchanged.
- Maximum JSON file 32 MiB; expected-result and report payload bounds apply. Ordinary local file inputs are required; symlink and special-file JSON inputs are refused on Linux.

Each executable writes a single JSON object to stdout:

~~~json
{"result":{"count":4,"sum":7},"compute_ns":14500}
~~~

compute_ns is optional, positive safe integer, self-reported. It must measure the same region across implementations for a meaningful comparison. Missing is null in reports. Keep diagnostics on stderr, not stdout. Output caps: stdout 1 MiB, stderr 64 KiB, native metadata 1 KiB. Numbers use integer lexical forms only, within JavaScript's exact safe range; larger integers can be represented as canonical decimal strings in all implementations. Float tolerances are not supported by v1. Object-key order is irrelevant; array order matters. Duplicate keys are invalid even if spelled differently with escapes.

Incorrect result, malformed JSON, timeout, signal, failed child or mutated fingerprinted artifact aborts the benchmark and does not create a passing report. Reproduce a failure with the replay command printed as an argument array (not a shell script).

## Report compatibility

A report stores raw result, wall_ns, compute_ns and peak RSS (KiB) for each sample, complete manifest, measured environment, engine identity and fingerprints. Statistics are recomputed from raw samples. The fingerprint fields are SHA-256 of canonical workload, environment, engine identities and runner code. They detect inconsistency and incompatible configurations, but are not signatures. Verification alone does not prove who generated the report.

The workload fingerprint covers the ordered engine IDs, suite, cases/seeds/args/expected, timeout and sampling policy. Compared reports must have matching workload, runner and environmental fingerprints. Engine version, build descriptor and binary/artifact identities may change, and the comparison reports the changes. It refuses a different engine order so scheduling remains comparable. Version labels are user declarations, supported by the example's checksummed toolchain/bootstrap and recorded compiler hash.
