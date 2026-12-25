import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { emptyStore, loadStore, mergeIncoming, saveStore, writeIfChanged } from '../src/store.js';

function item(date, extra = {}) {
  return {
    date,
    title: `t-${date}`,
    copyright: `c-${date}`,
    copyrightLink: '',
    urlbase: `/th?id=OHR.${date}`,
    imageUrl: `https://www.bing.com/th?id=OHR.${date}_1920x1080.jpg`,
    uhdUrl: `https://www.bing.com/th?id=OHR.${date}_UHD.jpg`,
    thumbUrl: `https://www.bing.com/th?id=OHR.${date}_1920x1080.jpg&w=1920`,
    ...extra,
  };
}

test('mergeIncoming 去重、倒序，且仅在新增时刷新 updatedAt', () => {
  const first = new Date('2026-12-23T00:10:00.000Z');
  const res1 = mergeIncoming(emptyStore(), [item('2026-12-23'), item('2026-12-22')], { now: first });
  assert.deepEqual(res1.added.map((it) => it.date), ['2026-12-23', '2026-12-22']);
  assert.deepEqual(res1.store.items.map((it) => it.date), ['2026-12-23', '2026-12-22']);
  assert.equal(res1.store.updatedAt, first.toISOString());
  assert.equal(res1.added[0].imageUrl, 'https://www.bing.com/th?id=OHR.2026-12-23_1920x1080.jpg');

  const second = new Date('2026-12-25T00:10:00.000Z');
  const res2 = mergeIncoming(res1.store, [item('2026-12-25'), item('2026-12-23')], { now: second });
  assert.deepEqual(res2.added.map((it) => it.date), ['2026-12-25']);
  assert.deepEqual(res2.skipped, ['2026-12-23']);
  assert.deepEqual(res2.store.items.map((it) => it.date), ['2026-12-25', '2026-12-23', '2026-12-22']);
  assert.equal(res2.store.updatedAt, second.toISOString());

  // 无新增：updatedAt 保持不变（幂等，不产生空提交）
  const res3 = mergeIncoming(res2.store, [item('2026-12-25')], { now: new Date('2026-12-26T00:10:00.000Z') });
  assert.equal(res3.added.length, 0);
  assert.equal(res3.store.updatedAt, second.toISOString());
  assert.deepEqual(res3.store, res2.store);
});

test('mergeIncoming 不修改入参仓储', () => {
  const store = emptyStore();
  const res = mergeIncoming(store, [item('2026-12-23')], { now: new Date('2026-12-23T00:10:00.000Z') });
  assert.equal(store.items.length, 0);
  assert.equal(store.updatedAt, null);
  assert.equal(res.store.items.length, 1);
});

test('saveStore / loadStore 往返，内容未变不写盘，损坏文件降级为空仓储', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bw-'));
  try {
    const store = { updatedAt: '2026-12-25T00:10:00.000Z', items: [item('2026-12-24'), item('2026-12-23')] };
    assert.equal(await saveStore(root, store), true);
    const loaded = await loadStore(root);
    assert.deepEqual(loaded.items.map((it) => it.date), ['2026-12-24', '2026-12-23']);
    assert.equal(loaded.updatedAt, store.updatedAt);
    assert.equal(await saveStore(root, store), false);

    await writeFile(join(root, 'data', 'wallpapers.json'), '{ not json', 'utf8');
    assert.deepEqual(await loadStore(root), emptyStore());
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('writeIfChanged 仅在内容变化时写入', async () => {
  const root = await mkdtemp(join(tmpdir(), 'bw-'));
  try {
    const file = join(root, 'README.md');
    assert.equal(await writeIfChanged(file, 'a\n'), true);
    assert.equal(await writeIfChanged(file, 'a\n'), false);
    assert.equal(await writeIfChanged(file, 'b\n'), true);
    assert.equal(await readFile(file, 'utf8'), 'b\n');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
