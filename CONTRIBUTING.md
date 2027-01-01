# Contributing

Contributions to this experimental release are welcome. Maintainer workflow:

1. Explain the reproducible problem or proposed independent workload.
2. Add independent expected results and multiple seeds/sizes; correctness is mandatory before performance.
3. Run node --test tests/core.test.cjs tests/runner.test.cjs, then bash scripts/verify.sh on a fresh Linux extraction. Do not commit generated toolchains, binaries, caches, reports with local identifiers, secrets, or real customer data.
4. When discussing performance, share the exact compiler/runtime versions, flags, hashes, machine/load policy, measurement scope and raw sample report. Avoid general language claims based on one benchmark.
5. Keep CI changes dependency-light. Pin any GitHub Action to its reviewed full commit SHA. Do not use pull_request_target to execute fork code, grant write permissions, or send secrets to benchmark subprocesses.

Protocol changes should bump the compatible runner/protocol version and add tests for old reports and exact failure handling. Keep source attribution for any third-party code introduced. A new workload must be original or properly licensed.

Security problems follow SECURITY.md, not public proof-of-concept execution.
