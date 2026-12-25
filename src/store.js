/**
 * 数据仓储层：读写 data/wallpapers.json，按日期去重合并。
 * 不保存任何图片文件，条目只记录必应图床链接。
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** 仓库内的相对路径（统一用 / 分隔，便于写入 Markdown） */
export const STORE_PATH = 'data/wallpapers.json';
export const ARCHIVE_DIR = 'archive';
export const README_PATH = 'README.md';

/**
 * @typedef {Object} WallpaperItem
 * @property {string} date         YYYY-MM-DD（必应 startdate）
 * @property {string} title        标题
 * @property {string} copyright    版权/地点说明
 * @property {string} copyrightLink 必应介绍页
 * @property {string} urlbase      必应图片基准地址
 * @property {string} imageUrl     1920x1080 原图地址
 * @property {string} uhdUrl       4K UHD 地址
 * @property {string} thumbUrl     表格缩略图地址（&w=1920）
 */

const ITEM_FIELDS = ['date', 'title', 'copyright', 'copyrightLink', 'urlbase', 'imageUrl', 'uhdUrl', 'thumbUrl'];

/** @returns {{ updatedAt: string | null, items: WallpaperItem[] }} */
export function emptyStore() {
  return { updatedAt: null, items: [] };
}

/** 只保留白名单字段，顺带清掉旧版本遗留的 image 等字段 */
function pickItem(it) {
  /** @type {any} */
  const out = {};
  for (const key of ITEM_FIELDS) out[key] = typeof it?.[key] === 'string' ? it[key] : '';
  return out;
}

/** 读取数据文件；不存在或损坏时返回空仓储 */
export async function loadStore(root) {
  const file = join(root, STORE_PATH);
  if (!existsSync(file)) return emptyStore();
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    const items = Array.isArray(parsed?.items) ? parsed.items.filter((it) => it?.date) : [];
    items.sort((a, b) => b.date.localeCompare(a.date));
    return { updatedAt: typeof parsed?.updatedAt === 'string' ? parsed.updatedAt : null, items };
  } catch (err) {
    console.warn(`[warn] ${STORE_PATH} 解析失败，按空数据继续：${err?.message ?? err}`);
    return emptyStore();
  }
}

/** 写回数据文件（内容未变化时不落盘） */
export async function saveStore(root, store) {
  return writeIfChanged(join(root, STORE_PATH), `${JSON.stringify(store, null, 2)}\n`);
}

/** 仅当内容变化时写入文件，返回是否发生写入 */
export async function writeIfChanged(file, content) {
  const prev = existsSync(file) ? await readFile(file, 'utf8') : null;
  if (prev === content) return false;
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content, 'utf8');
  return true;
}

/**
 * 把接口拉到的壁纸合并进仓储（纯函数，无 IO）：
 * - 已有日期的记录直接跳过（去重，可重复执行）；
 * - 新日期按倒序加入，字段裁剪为白名单；
 * - 仅当有新条目加入时才刷新 updatedAt，保证无新增时输出稳定、不产生空提交。
 *
 * @param {{ items: WallpaperItem[], updatedAt: string | null }} store
 * @param {WallpaperItem[]} incoming 接口返回的壁纸（倒序）
 * @param {{ now?: Date }} [options]
 * @returns {{ store: { items: WallpaperItem[], updatedAt: string | null }, added: WallpaperItem[], skipped: string[] }}
 */
export function mergeIncoming(store, incoming, { now = new Date() } = {}) {
  const known = new Set(store.items.map((it) => it.date));
  /** @type {WallpaperItem[]} */
  const added = [];
  const skipped = [];

  for (const item of incoming) {
    if (!item?.date || known.has(item.date)) {
      if (item?.date) skipped.push(item.date);
      continue;
    }
    added.push(pickItem(item));
    known.add(item.date);
  }

  const items = [...store.items.map(pickItem), ...added].sort((a, b) => b.date.localeCompare(a.date));
  const updatedAt = added.length > 0 ? now.toISOString() : store.updatedAt;
  return { store: { updatedAt, items }, added, skipped };
}
