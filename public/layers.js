export const baseId = 'base';
export const maxLayers = 64;
export const layerOf = item => item.layerId ?? baseId;
export const layerKey = id => 'layer:' + id;
export const isLayerKey = key => key.startsWith('layer:');
const baseLayer = Object.freeze({id: baseId, name: 'Base', order: 0, visible: true, locked: false});

export function layersOf(board) {
  return board.layers?.length ? board.layers : [baseLayer];
}

export function validLayerId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id);
}

export function validateLayer(layer) {
  if (!layer || !validLayerId(layer.id) || typeof layer.name !== 'string' ||
      !layer.name.trim() || layer.name.length > 64 || !Number.isSafeInteger(layer.order) ||
      layer.order < 0 || typeof layer.visible !== 'boolean' || typeof layer.locked !== 'boolean' ||
      (layer.id === baseId ? layer.order !== 0 : layer.order === 0)) {
    throw Error('Invalid board layer.');
  }
  return layer;
}

export function validateLayers(layers, items) {
  if (!Array.isArray(layers) || !layers.length || layers.length > maxLayers) {
    throw Error('A board must contain between 1 and 64 layers.');
  }
  const ids = new Set(layers.map(layer => validateLayer(layer).id));
  if (!ids.has(baseId) || ids.size !== layers.length || items.some(item => !ids.has(layerOf(item)))) {
    throw Error('The board contains a duplicate or missing layer.');
  }
}

export function compareLayers(a, b) {
  return a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function visibleItems(board) {
  const buckets = new Map(layersOf(board).filter(layer => layer.visible)
    .sort(compareLayers).map(layer => [layer.id, []]));
  for (const item of board.items) buckets.get(layerOf(item))?.push(item);
  return [...buckets.values()].flat();
}

export function writableLayer(board, id) {
  return layersOf(board).some(layer => layer.id === id && layer.visible && !layer.locked);
}
