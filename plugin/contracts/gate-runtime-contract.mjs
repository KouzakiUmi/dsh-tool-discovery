// Historical CLI path, current product tests: run with `node plugin/contracts/gate-runtime-contract.mjs`.
// Each gate mounts the actual adapter in a real Loader; only the provider and its tools are fixtures.
// Do not maintain a second implementation of model entries or infer provider wire from these tests.
import '../tests/composition/gate-adapter.test.mjs'
import '../tests/composition/gate-adapter-lifecycle.test.mjs'
import '../tests/composition/gate-rc1-native-restriction.test.mjs'
import '../tests/composition/gate-terminal-load-result.test.mjs'
