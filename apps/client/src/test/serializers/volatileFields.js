/**
 * Custom snapshot serializers para campos volátiles (change
 * `ci-snapshot-test-optimization`, D5).
 *
 * Strippea ids/timestamps/random keys en serialization time para reducir la
 * dependencia de fixture freezing. Solo elimina valores con forma volátil
 * (UUID, timestamp ISO, clave aleatoria larga); los ids deterministas como
 * `radix-:r0:` se conservan para no cambiar snapshots existentes.
 */
export const VOLATILE_PLACEHOLDER = '<volatile>';

const VOLATILE_OBJECT_KEYS = new Set([
  'id',
  'uuid',
  'requestId',
  'sessionId',
  'traceId',
  'createdAt',
  'updatedAt',
  'timestamp',
  'randomKey',
]);

const VOLATILE_ATTRIBUTES = new Set([
  'id',
  'data-id',
  'data-uuid',
  'data-timestamp',
  'data-created-at',
  'data-updated-at',
  'data-random-key',
]);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/;
const LONG_HEX_PATTERN = /^[0-9a-f]{16,}$/i;
const RANDOM_KEY_PATTERN = /^random[-_][\w-]+$/i;

/** `true` si el valor tiene forma de dato volátil (no determinista). */
export function isVolatileValue(value) {
  if (typeof value !== 'string') return false;
  return (
    UUID_PATTERN.test(value) ||
    ISO_TIMESTAMP_PATTERN.test(value) ||
    LONG_HEX_PATTERN.test(value) ||
    RANDOM_KEY_PATTERN.test(value)
  );
}

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasVolatileObjectValue(value) {
  return Object.entries(value).some(
    ([key, fieldValue]) =>
      VOLATILE_OBJECT_KEYS.has(key) && isVolatileValue(fieldValue)
  );
}

function sanitizeObject(value) {
  const copy = { ...value };
  for (const key of Object.keys(copy)) {
    if (VOLATILE_OBJECT_KEYS.has(key) && isVolatileValue(copy[key])) {
      copy[key] = VOLATILE_PLACEHOLDER;
    }
  }
  return copy;
}

function stripVolatileAttributes(root) {
  const nodes = [root, ...root.querySelectorAll('*')];
  for (const node of nodes) {
    for (const attr of [...node.attributes]) {
      if (VOLATILE_ATTRIBUTES.has(attr.name) && isVolatileValue(attr.value)) {
        node.removeAttribute(attr.name);
      }
    }
  }
  return root;
}

function isDomElement(value) {
  return Boolean(value && typeof value === 'object' && value.nodeType === 1);
}

function hasVolatileDomAttribute(element) {
  return [...element.attributes].some(
    (attr) => VOLATILE_ATTRIBUTES.has(attr.name) && isVolatileValue(attr.value)
  );
}

function test(value) {
  if (isPlainObject(value)) return hasVolatileObjectValue(value);
  if (isDomElement(value)) return hasVolatileDomAttribute(value);
  return false;
}

function serialize(value, config, indentation, depth, refs, printer) {
  if (isPlainObject(value)) {
    return printer(sanitizeObject(value), config, indentation, depth, refs);
  }
  const clone = value.cloneNode(true);
  stripVolatileAttributes(clone);
  return printer(clone, config, indentation, depth, refs);
}

const serializer = { test, serialize };

export { test, serialize };
export default serializer;
