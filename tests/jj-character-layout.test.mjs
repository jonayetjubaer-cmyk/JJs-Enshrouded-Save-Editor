import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import * as sv2c from '../shared/sv2c-web.mjs';
import { parseCharacter, buildCharacter, unknownItemsUnchanged } from '../shared/character.mjs';
import { addGemSocket, writeSocket } from '../src/editor-model.mjs';

const items=JSON.parse(fs.readFileSync(new URL('../data/items.json',import.meta.url),'utf8'));
const skills=JSON.parse(fs.readFileSync(new URL('../data/skills.json',import.meta.url),'utf8'));
const wearable=new Set(['Armour_Head','Armour_UpperBody','Armour_Arms','Armour_LowerBody','Armour_Feet','Armour_Ring','Shield','HookShot','Glider','Backpack']);
const read=(bytes,version)=>parseCharacter(bytes,id=>!!items[id],id=>!!skills.nodes[id],id=>wearable.has(items[id]?.slot),version);
const outfits=[['Armour_LowerBody',8],['Armour_UpperBody',6],['Armour_Head',5]].map(([kind,bit])=>({bit,id:Number(Object.keys(items).find(id=>items[id].slot===kind))}));
const skillIds=Object.keys(skills.nodes).slice(0,3).map(Number);
function compact(count){
  const chosen=outfits.slice(0,count).sort((a,b)=>a.bit-b.bit);
  const mask=chosen.reduce((m,e)=>m|(1<<e.bit),0),mid=Buffer.alloc(12,0xa7);mid.writeUInt32LE(mask,mid.length-4);
  return {level:1,xp:5,skills:[],equipment:chosen.map((e,slot)=>({slot,itemId:e.id,count:1})),
    main:[{slot:0,itemId:1457307757,count:1,level:1},{slot:16,itemId:2818493303,count:3}],extra:[],
    _equipCount:count,_equipMask:mask,_equipFree:0,
    _raw:{head:Buffer.alloc(0x3a,0xa7),mid,between:Buffer.from([5,2,0,0]),tail:Buffer.alloc(22,0)} };
}

for(let count=0;count<=3;count++)test(`compact save with ${count} equipped pieces opens and round-trips exactly`,()=>{
  const original=buildCharacter(compact(count)),character=read(original);
  assert.equal(character.equipment.length,count);
  assert.equal(character.main.length,2);
  assert.equal(character._raw.between.length,4);
  assert.deepEqual(buildCharacter(character),original);
});

test('adding and filling a weapon socket preserves adjacent inventory and opaque character bytes', () => {
  const fixture = compact(3);
  fixture.main[0] = { ...fixture.main[0], durability: 73, maxDurability: 150, maxUpgrades: 5, upgrades: 2, appearance: 'aabbccdd' };
  const original = buildCharacter(fixture), character = read(original);
  const empty = addGemSocket(character.main[0], items);
  for (const socket of [empty.socket, writeSocket(3663511234, 55)]) {
    const expectedWeapon = { ...empty, socket, flags: character.main[0].flags | 0x20 };
    const bytes = buildCharacter({ ...character, main: [expectedWeapon, character.main[1]] });
    const after = read(bytes);
    assert.equal(bytes.length, original.length + 5);
    assert.deepEqual(after.main[0], expectedWeapon);
    assert.deepEqual(after.main[1], character.main[1]);
    assert.deepEqual(after._raw, character._raw);
    assert.deepEqual(after.equipment, character.equipment);
    assert.deepEqual(after.skills, character.skills);
    assert.deepEqual(buildCharacter(after), bytes);
  }
  assert.deepEqual(buildCharacter(character), original);
});

test('dye stacks round-trip in the main inventory and backpack without extra weapon fields', () => {
  const fixture = compact(3);
  const palettes = Object.keys(items).filter(id => items[id].category === 'ColorPalette').map(Number);
  const dyes = palettes.map((itemId, slot) => ({ slot, itemId, count: items[itemId].maxStack, flags: 0 }));
  fixture.main = dyes.slice(0, 40);
  fixture.extra = dyes.slice(40).map((entry, slot) => ({ ...entry, slot }));
  fixture._raw.between[2] = 5;
  const bytes = buildCharacter(fixture), character = read(bytes);
  assert.deepEqual(character.main, fixture.main);
  assert.deepEqual(character.extra, fixture.extra);
  assert.deepEqual(character._raw.head, fixture._raw.head);
  assert.deepEqual(character._raw.mid, fixture._raw.mid);
  assert.deepEqual(character._raw.tail, fixture._raw.tail);
  assert.deepEqual(buildCharacter(character), bytes);
});

test('removing the last compact equipment piece preserves the inventory header and contents',()=>{
  const original=buildCharacter(compact(1)),character=read(original);
  const result=read(buildCharacter({...character,equipment:[]}));
  assert.equal(result.equipment.length,0);
  assert.equal(result._equipMask,0);
  assert.deepEqual(result.main,character.main);
  assert.deepEqual(result._raw.between,character._raw.between);
  assert.deepEqual(buildCharacter(character),original);
});

test('adding and refunding skill records moves compact equipment and inventory without losing bytes',()=>{
  const character=read(buildCharacter(compact(1)));
  const learned=read(buildCharacter({...character,skills:skillIds.map(id=>({id,level:1}))}));
  const refunded=read(buildCharacter({...learned,skills:learned.skills.map(s=>({...s,level:0}))}));
  assert.deepEqual(learned.skills,skillIds.map(id=>({id,level:1})));
  assert.deepEqual(refunded.skills,skillIds.map(id=>({id,level:0})));
  for(const c of [learned,refunded]){
    assert.deepEqual(c.equipment,character.equipment);
    assert.deepEqual(c.main,character.main);
    assert.deepEqual(c._raw,character._raw);
  }
});

test('short equipment layouts with mismatched mask counts are refused',()=>{
  const fixture=compact(2);fixture._raw.mid.writeUInt32LE(1<<8,fixture._raw.mid.length-4);
  assert.throws(()=>read(buildCharacter(fixture)),/não encontrado/);
});

test('ambiguous empty equipment layouts are refused rather than guessed',()=>{
  const fixture=compact(0);
  fixture._raw.tail=Buffer.from([0,0,0,0,5,0,0,0,0,0,0,0,0,0,0,0]);
  assert.throws(()=>read(buildCharacter(fixture)),/ambíguo/);
});

const UNKNOWN=0xfefefefe;
const knownItem=id=>!!items[id];
function withUnknown(prefix=0,container='main'){
  const c=compact(3);
  c.main=[0,1,2].map(slot=>({slot,itemId:1457307757,count:slot+1,level:1}));
  c[container].push({slot:3,itemId:UNKNOWN,count:32769,level:1});
  if(container==='extra')c._raw.between[2]=1;
  if(prefix){
    c.equipment.push({slot:3,itemId:Number(Object.keys(items).find(id=>items[id].slot==='Armour_Feet')),count:1});
    c._equipCount=4;c._equipMask|=1<<9;c._raw.mid.writeUInt32LE(c._equipMask,c._raw.mid.length-4);
    c._raw.between=Buffer.concat([Buffer.from([9,0]),c._raw.between]);
  }
  return c;
}

for(const prefix of [0,2])for(const container of ['main','extra'])test(`catalogue misses in ${container}, prefix ${prefix}: exact preservation and supported edits`,()=>{
  const bytes=buildCharacter(withUnknown(prefix,container)),c=read(bytes);
  assert.deepEqual(buildCharacter(c),bytes);
  assert.equal(c[container].find(e=>e.itemId===UNKNOWN).count,32769);
  const next={...c,xp:c.xp+1,main:c.main.map(e=>e.itemId===1457307757?{...e,count:e.count+2}:e)};
  assert.equal(unknownItemsUnchanged(c,next,knownItem),true);
  const back=read(buildCharacter(next));
  assert.equal(back.xp,next.xp);
  assert.deepEqual(back[container].find(e=>e.itemId===UNKNOWN),c[container].find(e=>e.itemId===UNKNOWN));
});

test('unknown entries cannot be modified, replaced, moved, deleted, duplicated or created',()=>{
  const c=read(buildCharacter(withUnknown())),entry=c.main.find(e=>e.itemId===UNKNOWN);
  const changes=[
    {...c,main:c.main.map(e=>e===entry?{...e,count:1}:e)},
    {...c,main:c.main.map(e=>e===entry?{...e,level:2}:e)},
    {...c,main:c.main.map(e=>e===entry?{...e,slot:4}:e)},
    {...c,main:c.main.filter(e=>e!==entry)},
    {...c,main:[...c.main,{...entry,slot:4}]},
    {...c,main:c.main.filter(e=>e!==entry),extra:[entry]},
    {...c,main:c.main.map(e=>e===entry?{...e,itemId:1457307757}:e)},
    {...c,main:[...c.main,{...entry,itemId:UNKNOWN-1,slot:4}]},
    {...c,main:[...c.main,{slot:entry.slot,itemId:1457307757,count:1}]},
  ];
  for(const next of changes)assert.equal(unknownItemsUnchanged(c,next,knownItem),false);
  assert.equal(unknownItemsUnchanged(c,structuredClone(c),knownItem),true);
});

test('catalogue miss fallback refuses unknown flags, duplicate slots, unsorted slots and unanchored headers',()=>{
  for(const change of [
    c=>{c.main[3].slot=1;},
    c=>{c._raw.between=Buffer.concat([Buffer.alloc(8,0xa7),c._raw.between]);},
  ]){
    const c=withUnknown();change(c);
    const bytes=buildCharacter(c);
    assert.throws(()=>read(bytes));
  }
  const fixture=withUnknown(),unsorted=buildCharacter(fixture),start=unsorted.length-fixture._raw.tail.length-36;
  const first=Buffer.from(unsorted.subarray(start,start+9));
  unsorted.copy(unsorted,start,start+9,start+18);first.copy(unsorted,start+9);
  assert.throws(()=>read(unsorted));
  const bytes=buildCharacter(withUnknown()),offset=bytes.indexOf(Buffer.from([0xfe,0xfe,0xfe,0xfe]));
  bytes[offset+6]=0x80;
  assert.throws(()=>read(bytes));
});

test('a catalogue miss does not permit an inventory of arbitrary unrecognised IDs',()=>{
  const c=withUnknown();c.main=c.main.map(e=>({...e,itemId:UNKNOWN}));
  assert.throws(()=>read(buildCharacter(c)));
});

// One effect, four worn pieces and two references to the hotbar. Durability 5
// places a false "05 00 00 00" inventory header after the unrecognised item.
function decemberCharacter() {
  const c = withUnknown(2);
  c._equipMask |= 0x50000;
  const mid = Buffer.alloc(4 + 22 + 6 + 4, 0xa7);
  mid.writeUInt32LE(1);
  mid.writeUInt16LE(0x0d, 4 + 20);
  mid.writeUInt32LE(c._equipMask, mid.length - 4);
  c._raw.mid = mid;
  c.main = [
    { ...c.main[3], slot: 0 },
    { slot: 16, itemId: 1434284689, count: 1, level: 35, durability: 5, maxDurability: 300, socket: '0000000000' },
    { ...c.main[2], slot: 21 },
  ];
  c.extra = [{ slot: 31, itemId: 2818493303, count: 4 }];
  c._raw.between = Buffer.from([16, 0, 21, 0, 5, 3, 4, 1]);
  c._raw.tail = Buffer.alloc(30, 0x8e);
  c._raw.tail.writeUInt32LE(0x00030002);
  return c;
}

test('v4 metadata and v6 inventory survive an XP edit with an unknown item and a false empty header', async () => {
  await sv2c.init();
  const header = Buffer.alloc(0x30);
  header.write('SV2C');
  header.writeUInt32LE(2, 4);
  const section = (name, type, version, payload) => {
    const head = Buffer.alloc(14);
    head.write('S2BH');
    head.writeUInt32LE(2, 4);
    head[8] = type;
    head[9] = 1;
    head.writeUInt32LE(version, 10);
    return { name, head, compressed: true, changed: true, payload };
  };
  const payload = buildCharacter(decemberCharacter());
  const blocks = [section('character_data', 10, 4, Buffer.alloc(22)), section('player_character', 9, 6, payload)];
  const original = await sv2c.parse(await sv2c.build({ header, blocks }, zstdCompressSync), zstdDecompressSync);
  const [metadata, body] = original.blocks;
  const c = read(body.payload, body.head.readUInt32LE(10));
  assert.deepEqual(c.main.map(e => e.itemId), [UNKNOWN, 1434284689, 1457307757]);
  assert.equal(c.extra[0].slot, 31);
  assert.deepEqual(buildCharacter(c), payload);
  const changed = { ...body, changed: true, payload: buildCharacter({ ...c, xp: 12345 }) };
  const result = await sv2c.build({ header: original.header, blocks: [metadata, changed] }, zstdCompressSync);
  const reopened = await sv2c.parse(result, zstdDecompressSync);
  assert.deepEqual(reopened.blocks[0].raw, metadata.raw);
  assert.deepEqual(reopened.blocks[1].head, body.head);
  const expected = Buffer.from(payload);
  expected.writeUInt32LE(12345, 0x3e);
  assert.deepEqual(reopened.blocks[1].payload, expected);
});

for (const version of [5, 6]) test(`v${version} preserves both hotbar references when removing a worn item`, () => {
  const fixture = decemberCharacter();
  if (version === 5) {
    fixture._raw.mid = fixture._raw.mid.subarray(-8);
    fixture._raw.tail = fixture._raw.tail.subarray(0, 22);
  }
  const c = read(buildCharacter(fixture), version);
  const next = read(buildCharacter({ ...c, equipment: c.equipment.slice(1) }), version);
  assert.equal(next._equipMask, c._equipMask & ~(1 << 5));
  assert.deepEqual(next._raw.between, fixture._raw.between);
  assert.deepEqual(next._raw.tail, fixture._raw.tail);
  assert.deepEqual(next.main, c.main);
  assert.deepEqual(next.extra, c.extra);
});

test('v6 accepts a new character with no active effects, no equipment and no backpack', () => {
  const c = compact(0);
  c._raw.mid = Buffer.alloc(8);
  c._raw.tail = decemberCharacter()._raw.tail;
  const bytes = buildCharacter(c);
  const opened = read(bytes, 6);
  assert.equal(opened.equipment.length, 0);
  assert.equal(opened.main.length, 2);
  assert.deepEqual(buildCharacter(opened), bytes);
});

test('v6 preserves older counts, new full stacks and seasonal equipment when editing XP', () => {
  const c = decemberCharacter();
  c.equipment[1].itemId = 2401761590;
  c.main = [{ itemId: 2283229289, count: 100, slot: 0 }, { itemId: 2088950950, count: 50, slot: 16 },
    { itemId: 227143323, count: 100, slot: 21 }];
  c.extra = [{ itemId: 2992740264, count: 1000, slot: 31 }];
  const original = buildCharacter(c);
  const readBack = read(original, 6);
  const edited = { ...readBack, xp: readBack.xp + 1 };
  const editable = id => items[id] && !items[id].preserveOnly;
  assert.ok(unknownItemsUnchanged(readBack, edited, editable));
  assert.ok(!unknownItemsUnchanged(readBack, { ...edited, equipment: edited.equipment.slice(2) }, editable));
  const expected = Buffer.from(original);
  expected.writeUInt32LE(edited.xp, 0x3e);
  assert.deepEqual(buildCharacter(edited), expected);
  assert.deepEqual(readBack.main.map(e => e.count), [100, 50, 100]);
  assert.equal(readBack.extra[0].count, 1000);
});

test('v6 does not scan past damaged effects, masks, inventory counts or trailers', () => {
  const fixture = decemberCharacter();
  const bytes = buildCharacter(fixture);
  const header = bytes.indexOf(fixture._raw.between);
  assert.ok(header > 0);
  for (const change of [
    b => b.writeUInt32LE(0xffffffff, 0x46),
    b => b.writeUInt16LE(0x20, 0x46 + 4 + 20),
    b => b.writeUInt32LE(fixture._equipMask ^ 1, 0x46 + fixture._raw.mid.length - 4),
    b => b.writeUInt32LE(fixture._equipMask ^ 0x10000, 0x46 + fixture._raw.mid.length - 4),
    b => b.fill(0, header + 5, header + 8),
    b => b.writeUInt32LE(0, b.length - 30),
  ]) {
    const bad = Buffer.from(bytes);
    change(bad);
    assert.throws(() => read(bad, 6), /não encontrado/);
  }
  assert.throws(() => read(bytes.subarray(0, -1), 6), /não encontrado/);
});
