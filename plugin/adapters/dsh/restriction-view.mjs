// Read the agent's registry view without this plugin's own restriction.
// DSH exposes only post-restriction public reads. This narrowly scoped
// adapter mirrors its view algorithm and never removes a mask
// to inspect the registry: other plugins' restrictions must remain effective.
import { DomainError } from '../../domain/index.mjs';

// Contribution-style registries resolve registrations apart from the root entries:
// Core 0.4 names that read `getRegistration`, the 0.2.3 Alpha line `registered`.
// Older hosts (0.2.2) expose `view()` / `selectExecutor()` and answer through `get()`.
function registrationReaderOf(tools) {
  if (typeof tools?.getRegistration === 'function') return 'getRegistration';
  if (typeof tools?.registered === 'function') return 'registered';
  return null;
}

export function isContributionRegistry(tools) {
  return registrationReaderOf(tools) !== null;
}

// These private APIs are required before installing any provider-owned hooks.
export function assertRestrictionHost(tools, log = () => {}) {
  const required = {
    'layers.chainLayers': tools?.layers?.chainLayers,
    'layers.peek': tools?.layers?.peek,
    'layers.global.tools.entries': tools?.layers?.global?.tools?.entries,
    restrict: tools?.restrict,
    ...(isContributionRegistry(tools) ? {
      'layers.global.candidates': tools?.layers?.global?.candidates,
      'layers.global.includes.isEmpty': tools?.layers?.global?.includes?.isEmpty,
      names: tools?.names,
      read: tools?.read,
      visible: tools?.visible,
    } : { selectExecutor: tools?.selectExecutor, view: tools?.view }),
  };
  const missing = Object.entries(required).filter(([, value]) => typeof value !== 'function').map(([name]) => name);
  if (missing.length === 0) return;
  log('restriction:incompatible-host', { missing });
  throw new DomainError('INCOMPATIBLE_COMPOSITION', `Provider-owned tool registry APIs are unavailable: ${missing.join(', ')}`);
}

export function registeredTool(tools, name, scope) {
  const reader = registrationReaderOf(tools);
  return reader === null ? tools.get(name, scope) : tools[reader](name, scope);
}

export function restrictableToolNames(tools, scope) {
  return isContributionRegistry(tools) ? tools.names(scope).restrictable : tools.view(scope)?.restrictableNames;
}

export function toolView(tools, scope) {
  if (!isContributionRegistry(tools)) return tools.view(scope);
  return registryView(tools, scope, new Set());
}

export function viewWithoutRestriction(tools, scope, ignoredRestriction) {
  const ignored = ignoredRestriction instanceof Set ? ignoredRestriction : new Set([ignoredRestriction]);
  if (isContributionRegistry(tools)) return registryView(tools, scope, ignored);
  const layers = tools?.layers;
  if (typeof layers?.chainLayers !== 'function' || typeof layers?.peek !== 'function'
    || typeof layers?.global?.tools?.entries !== 'function') {
    throw new Error('Unsupported host tool registry: restriction-safe catalog unavailable');
  }
  const chain = layers.chainLayers(scope);
  const own = layers.peek(scope);
  const inherited = new Map(layers.global.tools.entries());
  for (const layer of chain) {
    if (layer === own) continue;
    for (const [name, registration] of layer.tools.entries()) inherited.set(name, registration);
  }
  const visible = new Map();
  const registrations = new Map();
  const knownNames = new Set();
  const restrictableNames = new Set();
  for (const [name, registration] of inherited) {
    knownNames.add(name);
    restrictableNames.add(name);
    let admitted = true;
    for (const layer of chain) {
      if (typeof layer.restrictions?.values !== 'function') throw new Error('Unsupported host restriction table');
      for (const filter of layer.restrictions.values()) {
        if (ignored.has(filter)) continue;
        if ((filter.allow !== undefined && !filter.allow.has(name)) || filter.deny?.has(name)) admitted = false;
      }
    }
    if (admitted) {
      visible.set(name, registration.definition);
      registrations.set(name, registration);
    }
  }
  if (own !== undefined) {
    for (const [name, registration] of own.tools.entries()) {
      knownNames.add(name);
      visible.set(name, registration.definition);
      registrations.set(name, registration);
    }
  }
  return { visible, registrations, knownNames, restrictableNames };
}

// Contribution registries' roots expose entries, while restrictions apply only to contributions.
// Use the host's candidate resolution (including live inclusions and shadowing).
// An ambiguous name has no single resolvable definition and stays out of the catalog.
function registryView(tools, scope, ignored) {
  const { known: knownNames, restrictable: restrictableNames } = tools.names(scope);
  const candidates = ignored.size === 0 ? tools.visible(scope) : tools.read(() => {
    const layers = tools.layers;
    const chain = layers.chainLayers(scope);
    const own = layers.peek(scope);
    const inherited = layers.global.candidates(scope);
    for (const layer of chain) {
      if (layer === own) continue;
      for (const [name, candidate] of layer.candidates(scope)) inherited.set(name, candidate);
    }
    const visible = new Map();
    for (const [name, candidate] of inherited) {
      if (chain.every(layer => admits(layer, name, ignored))) visible.set(name, candidate);
    }
    for (const [name, candidate] of own?.candidates(scope) ?? []) visible.set(name, candidate);
    return visible;
  });
  const visible = new Map([...candidates].filter(([name, definition]) => definition?.name === name));
  return { visible, registrations: visible, knownNames, restrictableNames };
}

function admits(layer, name, ignored) {
  for (const filter of layer.restrictions.values()) {
    if (!ignored.has(filter) && ((filter.allow !== undefined && !filter.allow.has(name)) || filter.deny?.has(name))) return false;
  }
  return true;
}
