// Read-only catalog check. Pass the unpack directory containing the game's
// ItemRegistryResource and ItemInfo JSON directories. Never reads player saves.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import items from '../data/items.json' with { type: 'json' };

const root = process.argv[2];
if (!root) throw new Error('Usage: node scripts/check-item-registry.mjs <unpack-directory>');
const read = (kind, file) => JSON.parse(fs.readFileSync(path.join(root, kind, file), 'utf8'));
const files = kind => fs.readdirSync(path.join(root, kind)).filter(file => file.endsWith('.json'));
const registries = files('ItemRegistryResource');
assert.equal(registries.length, 1, 'Use a clean export from a single build.');
const { itemRefs } = read('ItemRegistryResource', registries[0]);
assert.ok(itemRefs.length > 0, 'Empty game registry');
const info = new Map();
for (const file of files('ItemInfo')) {
  const guid = file.split('_')[0];
  assert.ok(!info.has(guid), 'Duplicate ItemInfo descriptor ' + guid);
  info.set(guid, file);
}

const seen = new Set();
const mismatches = [];
const fields = ['maxStack', 'category', 'slot', 'rarity', 'minLevel', 'maxLevel'];
for (const guid of itemRefs) {
  assert.ok(info.has(guid), 'Incomplete export, missing ' + guid);
  const source = read('ItemInfo', info.get(guid));
  const id = source.itemId.value;
  assert.ok(Number.isInteger(id) && !seen.has(id), 'Invalid or duplicate item ID ' + id);
  seen.add(id);
  const entry = items[id];
  if (!entry || entry.legacy) {
    mismatches.push({ id, item: source.debugName, problem: entry ? 'Marked legacy' : 'Missing from editor' });
    continue;
  }
  const current = {
    maxStack: source.maxStackSize, category: source.category, slot: source.equipment.slot,
    rarity: source.rarity, minLevel: source.itemLevelRange.minLevel, maxLevel: source.itemLevelRange.maxLevel,
  };
  for (const field of fields) {
    if (entry[field] !== current[field]) {
      mismatches.push({ id, item: entry.en || entry.debug, field, editor: entry[field], game: current[field] });
    }
  }
}
for (const [id, entry] of Object.entries(items)) {
  if (!seen.has(Number(id)) && !entry.legacy) {
    mismatches.push({ id, item: entry.en || entry.debug, problem: 'Missing from game registry' });
  }
}
console.log(JSON.stringify({ registered: seen.size, mismatches }, null, 2));
if (mismatches.length) process.exitCode = 1;
