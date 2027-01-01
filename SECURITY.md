# Security policy

This candidate is not a sandbox. A trusted manifest can run arbitrary local programs under the current account; it is therefore inappropriate to execute untrusted code or manifests on a sensitive machine. Use a separate disposable environment with independently enforced filesystem, network, CPU/memory, and privilege restrictions. Never place secrets in manifests or arguments. Included synthetic workloads use no network. The only network-dependent setup is fetching the official pinned toolchain.

Validation alone never executes programs. Run/replay require explicit --execute-trusted; the runner uses argv with shell disabled, curated environment, capture and file-size caps, case/total timeout, and ordinary subprocess-group kill on timeout/interrupt. A deliberately escaped process group or hostile workload cannot be contained by these controls. SHA-256 identities and report reconciliation detect accidental inconsistencies, not malicious falsification or a compromised compiler.

The compiler is pre-alpha; no production-security or TLS claim is made. Linux-x86-64 testing is limited to the versions documented. No public support policy or warranty currently exists.

Use GitHub private vulnerability reporting if enabled. If it is not enabled, request a private reporting channel through a generic issue without including any sensitive details; do not publish a secret, sensitive path, vulnerable machine details, or a live exploit in an issue. Report the runner version, minimized synthetic manifest and safe reproduction steps. Ordinary bugs can use the bug template.
