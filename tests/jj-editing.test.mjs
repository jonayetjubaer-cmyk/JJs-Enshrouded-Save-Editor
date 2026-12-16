import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildCharacter, parseCharacter } from '../shared/character.mjs';
import { addCatalogItems, catalogFreeSlots, duplicateItem, moveItem, removeEquipment, setUpgrades, addGemSocket, readSocket, writeSocket, equipmentBits, compareRows } from '../src/editor-model.mjs';

const sample = () => ({ name: 'Fixture', level: 35, equipMask: (1 << 5) | (1 << 15),
  equipment: [{ slot: 0, itemId: 10, count: 1 }, { slot: 1, itemId: 20, count: 1 }],
  main: [{ slot: 0, itemId: 30, count: 2, level: 35, upgrades: 3, maxUpgrades: 5, socket: 'c2be5cda37', unknown: 'preserve' }],
  extra: [{ slot: 0, itemId: 40, count: 11 }], skills: [{ id: 50, level: 1 }], knowledge: [{ id: 60, value: 7 }] });
const layout = { all: ['main:0', 'main:1', 'extra:0', 'extra:1'] };

test('a batch fills distinct free slots across containers and preserves existing entries', () => {
  const original = sample(), snapshot = structuredClone(original);
  const catalog = { 30: {}, 40: {}, 100: { maxStack: 5 }, 200: { maxStack: 1 } };
  const make = (itemId, slot, quantity, _template, level) => ({ itemId, slot, count: Math.min(quantity, catalog[itemId].maxStack), level });
  const result = addCatalogItems(original, layout, new Map([[100, 3], [200, 1]]), catalog, make);
  assert.deepEqual(result.keys, ['main:1', 'extra:1']);
  assert.deepEqual(result.model.main, [original.main[0], { itemId: 100, slot: 1, count: 3, level: 35 }]);
  assert.deepEqual(result.model.extra, [original.extra[0], { itemId: 200, slot: 1, count: 1, level: 35 }]);
  assert.deepEqual(result.model.skills, original.skills);
  assert.deepEqual(original, snapshot);
});

test('a batch never overwrites locked entries or partially adds items when space runs out', () => {
  const original = sample(), locked = { itemId: 999, slot: 1, count: 0, level: 1 };
  original.main.push(locked);
  const snapshot = structuredClone(original), catalog = { 30: {}, 40: {}, 100: {}, 200: {} };
  const make = (itemId, slot, count) => ({ itemId, slot, count });
  assert.deepEqual(catalogFreeSlots(original, layout, catalog), ['extra:1']);
  assert.throws(() => addCatalogItems(original, layout, new Map([[100, 2], [200, 1]]), catalog, make), /not enough free slots/);
  assert.deepEqual(original, snapshot);
  const result = addCatalogItems(original, layout, new Map([[100, 2]]), catalog, make);
  assert.deepEqual(result.model.main, original.main);
  assert.deepEqual(result.model.extra.at(-1), { itemId: 100, slot: 1, count: 2 });
});

test('duplicating an inventory item preserves its socket, extras and both containers', () => {
  const before = sample(), snapshot = structuredClone(before);
  const result = duplicateItem(before, 'main:0', layout, { 30: { maxStack: 20 }, 40: {} });
  assert.equal(result.key, 'main:1');
  assert.deepEqual(result.model.main[1], { ...before.main[0], slot: 1 });
  assert.notEqual(result.model.main[1], before.main[0]);
  assert.deepEqual(result.model.extra, before.extra);
  assert.deepEqual(result.model.knowledge, before.knowledge);
  assert.deepEqual(before, snapshot);
});

test('duplicating an old stack caps only the copy and skips locked slots', () => {
  const catalog = JSON.parse(fs.readFileSync(new URL('../data/items.json', import.meta.url)));
  for (const [itemId, count, expected] of [[2088950950, 50, 1], [3737838005, 5, 1], [2283229289, 100, 100], [2283229289, 120, 100]]) {
    const before = { main: [{ slot: 0, itemId, count }, { slot: 1, itemId: 2401761590, count: 0 }], extra: [] };
    const result = duplicateItem(before, 'main:0', layout, catalog);
    assert.equal(result.key, 'extra:0');
    assert.deepEqual(result.model.extra, [{ slot: 0, itemId, count: expected }]);
    assert.deepEqual(result.model.main, before.main);
    assert.equal(before.main[0].count, count);
  }
});

test('stackable throwables cannot get a gem socket even at quantity one', () => {
  const catalog = JSON.parse(fs.readFileSync(new URL('../data/items.json', import.meta.url)));
  for (const [id, item] of Object.entries(catalog)) {
    if (item.category !== 'Weapons' || item.maxStack === 1) continue;
    assert.throws(() => addGemSocket({ itemId: Number(id), slot: 0, count: 1 }, catalog), /only be added/);
  }
});
test('moving into an occupied slot swaps containers without losing either item', () => {
  const before = sample(), snapshot = structuredClone(before);
  const after = moveItem(before, 'main:0', 'extra:0', layout);
  assert.deepEqual(after.main[0], { ...before.extra[0], slot: 0 });
  assert.deepEqual(after.extra[0], { ...before.main[0], slot: 0 });
  assert.deepEqual(before, snapshot);
  assert.throws(() => moveItem(before, 'main:0', 'extra:99', layout), /outside/);
  assert.throws(() => duplicateItem(before, 'main:0', { all: ['main:0', 'extra:0'] }, { 30: { maxStack: 20 }, 40: {} }), /no free/);
});
test('equipped backpack removal is refused until its contents are empty', () => {
  const before = sample();
  const catalog = { 20: { slot: 'Backpack' } };
  assert.throws(() => removeEquipment(before, 1, catalog), /contents would otherwise be lost/);
  const empty = { ...before, extra: [] };
  assert.equal(removeEquipment(empty, 1, catalog).equipment.length, 1);
});
test('removing equipment keeps original dense indices for the upstream serializer', () => {
  const before = sample(), after = removeEquipment(before, 0, {});
  assert.deepEqual(equipmentBits(after.equipMask), [5, 15]);
  assert.equal(after.equipment[0].slot, 1);
  assert.equal(before.equipment.length, 2);
});
test('changing upgrades or rarity adjusts effective level without wrapping a byte', () => {
  const entry = sample().main[0];
  assert.equal(setUpgrades(entry, 4).level, 36);
  const lower = setUpgrades(entry, 3, 2);
  assert.equal(lower.level, 34);
  assert.equal(lower.upgrades, 2);
  assert.equal(lower.maxUpgrades, 2);
  assert.equal(setUpgrades({ ...entry, level: 255 }, 5).level, 255);
});
test('editing a real gem socket preserves the little-endian ID and clamps its byte level', () => {
  assert.deepEqual(readSocket('c2be5cda37'), { itemId: 3663511234, level: 55 });
  assert.equal(writeSocket(3663511234, 55), 'c2be5cda37');
  assert.equal(writeSocket(3663511234, 999), 'c2be5cdaff');
  assert.equal(writeSocket(0, 55), '0000000000');
});

test('adding a gem socket preserves weapon properties and existing gem data', () => {
  const weapon = { slot: 7, itemId: 42, count: 1, level: 35, durability: 80, maxDurability: 150,
    appearance: 'deadbeef', upgrades: 2, maxUpgrades: 5 };
  const snapshot = structuredClone(weapon), catalog = { 42: { category: 'Weapons', maxStack: 1 }, 43: { category: 'Tools' } };
  const added = addGemSocket(weapon, catalog);
  assert.deepEqual(added, { ...weapon, socket: '0000000000' });
  assert.deepEqual(weapon, snapshot);
  const socketed = { ...weapon, socket: writeSocket(3663511234, 55) };
  assert.equal(addGemSocket(socketed, catalog), socketed);
  assert.throws(() => addGemSocket({ ...weapon, itemId: 43 }, catalog), /only be added to weapons/);
  assert.throws(() => addGemSocket({ ...weapon, itemId: 99 }, catalog), /only be added to weapons/);
});
test('table sorting compares counts numerically and names naturally in both directions', () => {
  const rows = [{ name: 'Item 10', count: 10 }, { name: 'Item 2', count: 2 }];
  assert.equal([...rows].sort((a, b) => compareRows(a, b, 'name'))[0].name, 'Item 2');
  assert.equal([...rows].sort((a, b) => compareRows(a, b, 'count', 'desc'))[0].count, 10);
});

test('level-only edits preserve every unrelated byte, including opaque state, for separate characters', () => {
  const catalog = JSON.parse(fs.readFileSync(new URL('../data/items.json', import.meta.url), 'utf8'));
  const slots = new Set(['Armour_Head', 'Armour_UpperBody', 'Armour_Arms', 'Armour_LowerBody', 'Armour_Feet', 'Armour_Ring', 'Shield', 'HookShot', 'Glider', 'Backpack']);
  const equippedIds = Object.keys(catalog).filter((id) => slots.has(catalog[id].slot)).slice(0, 6).map(Number);
  const fixture = (level, marker) => {
    const mid = Buffer.alloc(20, marker);
    mid.writeUInt32LE(0xff, mid.length - 4);
    return buildCharacter({ level, xp: 0, skills: [],
      equipment: equippedIds.map((itemId, slot) => ({ slot, itemId, count: 1 })),
      main: [], extra: [], _equipCount: 6, _equipMask: 0xff, _equipFree: 1,
      _raw: { head: Buffer.alloc(0x3a, marker), mid,
        between: Buffer.from([1, 0, marker, marker, 5, 0, 0, 0]), tail: Buffer.alloc(64, marker) },
    });
  };
  const firstBytes = fixture(35, 0xa7), secondBytes = fixture(1, 0x6b);
  const read = (bytes) => parseCharacter(bytes, (id) => !!catalog[id], () => false, (id) => slots.has(catalog[id]?.slot));
  const first = read(firstBytes), second = read(secondBytes);
  for (const [character, original] of [[first, firstBytes], [second, secondBytes]]) {
    const expected = Buffer.from(original);
    expected.writeUInt32LE(5, 0x3a);
    const edited = buildCharacter({ ...character, level: 5 });
    assert.deepEqual(edited, expected, 'Bytes outside the four-byte level field changed');
    assert.deepEqual(read(edited)._raw, character._raw, 'Opaque state changed');
    assert.deepEqual(buildCharacter(character), original, 'Source character was mutated');
  }
  assert.notDeepEqual(first._raw, second._raw, 'Fixtures must contain distinct opaque character data');
});
