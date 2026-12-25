import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const manifest = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'))
test('DSH compatibility declarations use lower-only gates, including known npm peer tuples', () => {
  assert.equal(manifest.engines.dsh, '>=0.2.2-rc.1')
  const peers = Object.entries(manifest.peerDependencies).filter(([id]) =>
    id === '@deepseek-ai/dsh' || id.startsWith('@deepseek-ai/dsh-'))
  assert.equal(peers.length, 4)
  for (const [id, range] of peers) {
    assert.match(range, /^>=0\.2\.2-rc\.1(?: \|\| >=\d+\.\d+\.\d+-0)*$/, id)
    assert.match(range, / \|\| >=0\.4\.0-0$/, id)
  }
  assert.equal(manifest.dsh.compatibility.dshReleases['0.2.1-alpha.2'], 'incompatible')
})
