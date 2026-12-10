// Load exactly the browser artifact the package exports, using its lazy ModuleLoader contract.
// An empty React table suffices to inspect pure functions; it cannot render or run a hook.
// Only client-render.test supplies the real React from its verified DSH installation.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const packageUrl = new URL('../../../package.json', import.meta.url)
const manifest = JSON.parse(readFileSync(packageUrl, 'utf8'))
const clientUrl = new URL(manifest.exports['./client'], packageUrl)
const source = readFileSync(clientUrl, 'utf8')

export function loadClient ({ react = Object.freeze({}), globals = {} } = {}) {
  const registered = []
  const requested = []
  vm.runInNewContext(source, {
    window: { __ModuleLoader__: { load: descriptor => registered.push(descriptor) } },
    console: { error () {}, warn () {}, log () {} },
    ...globals,
  }, { filename: clientUrl.pathname })
  assert.deepEqual(registered.map(({ id }) => id), [manifest.name])
  const exports = registered[0].factory(id => {
    requested.push(id)
    assert.equal(id, 'react', `Unexpected browser module: ${id}`)
    return react
  })
  return { exports, requested }
}
