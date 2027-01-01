# Third-party tools and attribution

BloodGauge's harness and neutral sample workloads are independently authored. No upstream benchmark implementation or runtime/compiler binary is vendored. The following separately obtained tools are required or optional; their own licenses apply to those separate distributions:

- [Blood / Anomaly](https://github.com/anomalyco/blood), MIT; official checksum-pinned releases. Review each toolchain's LICENSE and THIRD-PARTY-NOTICES in its own distribution.
- [Node.js](https://github.com/nodejs/node/blob/main/LICENSE), separately installed.
- [LLVM/Clang](https://github.com/llvm/llvm-project/blob/main/llvm/LICENSE.TXT), separately installed.
- [GCC](https://gcc.gnu.org/onlinedocs/gcc/Copying.html) or another C compiler, separately installed.
- [Python](https://docs.python.org/3/license.html), independently installed oracle runtime.
- GitHub Actions [checkout v5.0.0](https://github.com/actions/checkout/tree/08c6903cd8c0fde910a37f88322edcfb5dd907a8), [setup-node v5.0.0](https://github.com/actions/setup-node/tree/a0853c24544627f65ddf259abe73b1d18a591444), referenced by full commit in CI, not distributed in this repository.

Related projects acknowledged in README: upstream bbench, blood-benchmarks, Hyperfine. No affiliation or code reuse is claimed.
