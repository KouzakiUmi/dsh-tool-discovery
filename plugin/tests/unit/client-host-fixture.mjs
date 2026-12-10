// Host-only seam shared by metadata round-trip and real React tests.
import { dshModule } from '../../contracts/install-resolver.mjs'
import { buildConfig, publishToolChoices } from '../../adapters/dsh/config.mjs'

export const Schema = (await import(dshModule('@deepseek-ai/schemastery'))).default
export const rehydrate = serialized => new Schema(serialized)

export function realSchemaEnvelope (choices) {
  const config = buildConfig(Schema)
  publishToolChoices(config, choices)
  return config.toJSON()
}

// Only the save controller and upstream notifications are fixtures; use a real schema envelope.
export function fakeCtx (schemaEnvelope, selected, mutate) {
  const value = { alwaysVisible: selected }
  const formState = { status: 'ready', value, revision: 1, writable: true }
  const makeMirror = revision => ({ view: { namespaces: [
    { ns: 'tool-search', schema: schemaEnvelope, value, revision, writable: true },
  ] } })
  let current = makeMirror(1)
  const ctx = {
    configForms: {
      describe: () => ({ getSnapshot: () => current, subscribe: () => () => {} }),
      get: () => ({ getSnapshot: () => formState, subscribe: () => () => {}, mutate }),
    },
    settingsSchema: { rehydrate },
  }
  return { ctx, setMirror: rev => { current = makeMirror(rev) } }
}
