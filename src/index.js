#!/usr/bin/env node
/**
 * 入口：抓取必应壁纸 -> 合并去重（仅记录链接，不下载图片）-> 生成 README.md 与按月归档。
 *
 * 环境变量：
 *   BING_MKT      市场/语言，默认 zh-CN
 *   BING_COUNT    本次拉取条数（1~8），默认 8（可回补最近若干天）
 *   RECENT_COUNT  README 表格展示的最近天数，默认 30
 *   DRY_RUN       1 / true 时只打印计划，不写任何文件
 *   BING_ROOT     仓库根目录，默认当前工作目录
 */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { DEFAULT_MKT, MAX_COUNT, fetchBingImages } from './bing.js';
import { ARCHIVE_DIR, README_PATH, STORE_PATH, loadStore, mergeIncoming, saveStore, writeIfChanged } from './store.js';
import { listMonths, renderArchive, renderReadme } from './render.js';

function readConfig(env = process.env) {
  const int = (value, fallback, min, max) => {
    const n = Number.parseInt(String(value ?? ''), 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(Math.max(n, min), max);
  };
  const dryRun = /^(1|true|yes)$/i.test(String(env.DRY_RUN ?? '').trim());
  return {
    root: env.BING_ROOT || process.cwd(),
    mkt: String(env.BING_MKT ?? '').trim() || DEFAULT_MKT,
    count: int(env.BING_COUNT, MAX_COUNT, 1, MAX_COUNT),
    recentCount: int(env.RECENT_COUNT, 30, 1, 365),
    dryRun,
  };
}

/**
 * 主流程，返回本次运行结果摘要。
 * @param {ReturnType<typeof readConfig>} config
 */
export async function run(config, { log = console.log } = {}) {
  const { root, mkt, count, recentCount, dryRun } = config;
  log(`[start] root=${root} mkt=${mkt} count=${count} dryRun=${dryRun}`);

  const store = await loadStore(root);
  log(`[store] 已收录 ${store.items.length} 张${store.updatedAt ? `，上次更新 ${store.updatedAt}` : ''}`);

  const incoming = await fetchBingImages({ mkt, count });
  log(`[bing] 接口返回 ${incoming.length} 条：${incoming.map((it) => it.date).join(', ')}`);

  const { store: nextStore, added, skipped } = mergeIncoming(store, incoming);
  for (const it of added) log(`[new] ${it.date} ${it.title} -> ${it.imageUrl}`);

  const changedFiles = [];
  if (!dryRun) {
    if (await saveStore(root, nextStore)) changedFiles.push(STORE_PATH);

    const readme = renderReadme({ items: nextStore.items, updatedAt: nextStore.updatedAt, recentCount });
    if (await writeIfChanged(join(root, README_PATH), readme)) changedFiles.push(README_PATH);

    for (const month of listMonths(nextStore.items)) {
      const rel = `${ARCHIVE_DIR}/${month}.md`;
      const md = renderArchive({ items: nextStore.items, month });
      if (await writeIfChanged(join(root, rel), md)) changedFiles.push(rel);
    }
  }

  log(
    `[done] 新增 ${added.length} 张${added.length ? `（${added.map((it) => it.date).join(', ')}）` : ''}，` +
      `已存在 ${skipped.length} 张`,
  );
  log(dryRun ? '[done] dry-run 模式未写入任何文件' : `[done] 变更文件：${changedFiles.length ? changedFiles.join(', ') : '无'}`);

  return { total: nextStore.items.length, added, skipped, changedFiles, dryRun };
}

const isMain = process.argv[1] ? import.meta.url === pathToFileURL(process.argv[1]).href : false;
if (isMain) {
  run(readConfig()).catch((err) => {
    console.error(`[fatal] ${err?.stack ?? err}`);
    process.exitCode = 1;
  });
}
