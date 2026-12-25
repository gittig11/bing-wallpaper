/**
 * Markdown 渲染层：README.md 与按月归档 archive/YYYY-MM.md。
 * 纯函数，不触碰文件系统；图片全部引用必应图床（表格用缩略图，大图用 1080P 原图）。
 */
import { makeThumbUrl, THUMB_WIDTH } from './bing.js';

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 北京时间展示用的日期时间格式：2026-12-25 08:10 */
export function formatBeijingTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/** 2026-12-25 -> 周五 */
export function weekdayCN(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  if (!y || !m || !d) return '';
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? '';
}

/** 2026-12-25 -> 2026-12 */
export function monthKey(date) {
  return String(date).slice(0, 7);
}

/** 2026-12 -> { label: '2026 年 12 月', year: '2026', month: '12' } */
export function monthLabel(key) {
  const [year, month] = key.split('-');
  return { label: `${year} 年 ${Number(month)} 月`, year, month };
}

/** 表格单元格转义：竖线会破坏列结构，换行压成空格 */
export function escapeCell(text) {
  return String(text ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

function itemTitle(item) {
  return item.title || '必应壁纸';
}

function itemCopyright(item) {
  return item.copyright || '© Bing';
}

/** 兼容旧数据（未存 thumbUrl 时按原图地址现推） */
function itemThumb(item) {
  return item.thumbUrl || makeThumbUrl(item.imageUrl);
}

function monthGroups(items) {
  const map = new Map();
  for (const item of items) {
    const key = monthKey(item.date);
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(item);
  }
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
}

/**
 * 渲染 README.md。
 * @param {{ items: import('./store.js').WallpaperItem[], updatedAt: string | null, recentCount?: number, archiveDir?: string }} params
 */
export function renderReadme({ items, updatedAt, recentCount = 30, archiveDir = 'archive' }) {
  const sorted = [...items].sort((a, b) => b.date.localeCompare(a.date));
  const latest = sorted[0];
  if (!latest) return renderEmptyReadme();

  const recent = sorted.slice(0, recentCount);
  const groups = monthGroups(sorted);
  const updated = updatedAt ? formatBeijingTime(updatedAt) : latest.date;

  const lines = [];
  lines.push('# 必应每日壁纸', '');
  lines.push(
    '> 每天自动抓取 [必应](https://www.bing.com) 首页壁纸并按日期归档。' +
      `最后更新：${updated}（北京时间）｜已收录 ${sorted.length} 张`,
    '',
  );

  // 最新一张：大图 + 信息
  lines.push(`## 最新壁纸 · ${latest.date}`.trim(), '');
  lines.push(`![${latest.date} ${itemTitle(latest)}](${latest.imageUrl})`, '');
  lines.push(`**标题**：${escapeCell(itemTitle(latest))}  `);
  lines.push(`**版权**：${escapeCell(itemCopyright(latest))}  `);
  const links = [`[1080P 原图](${latest.imageUrl})`, `[4K UHD](${latest.uhdUrl})`];
  if (latest.copyrightLink) links.push(`[了解这张图](${latest.copyrightLink})`);
  lines.push(`**下载**：${links.join(' · ')}`, '');

  // 最近 N 天缩略图表格（预览走 &w=1920 缩略图，单张约 10 KB）
  lines.push(`## 最近 ${recent.length} 天`, '');
  lines.push('| 日期 | 预览 | 标题 | 版权 |');
  lines.push('| --- | --- | --- | --- |');
  for (const it of recent) {
    const alt = escapeCell(itemTitle(it));
    lines.push(
      `| ${it.date} | <img src="${itemThumb(it)}" width="${THUMB_WIDTH}" alt="${alt}" loading="lazy"> | ${alt} | ${escapeCell(itemCopyright(it))} |`,
    );
  }
  lines.push('');

  // 按月归档索引
  lines.push('## 历史归档', '');
  if (sorted.length > recent.length) {
    lines.push(`最近表格只展示最近 ${recent.length} 天，更早的壁纸按月份归档：`, '');
  }
  for (const [key, list] of groups) {
    const { label } = monthLabel(key);
    lines.push(`- [${label}](${archiveDir}/${key}.md) · ${list.length} 张`);
  }
  lines.push('');

  lines.push(...renderFooter());
  return `${lines.join('\n').trimEnd()}\n`;
}

function renderEmptyReadme() {
  return [
    '# 必应每日壁纸',
    '',
    '> 每天自动抓取必应首页壁纸并按日期归档。',
    '',
    '## 暂无壁纸',
    '',
    '尚未抓取到任何壁纸，请手动触发 workflow 或本地执行 `npm run dev`。',
    '',
    ...renderFooter(),
    '',
  ].join('\n');
}

function renderFooter() {
  return [
    '<details>',
    '<summary>关于本项目 / 如何自动更新</summary>',
    '',
    '- 数据来源：必应首页壁纸接口 `HPImageArchive.aspx`，每天由 GitHub Actions 定时抓取。',
    '- 图片不落盘：全部直接引用必应官方图床（表格预览用 `w=1920` 缩略图，最新壁纸用 1080P 原图），仓库只保留本文件、`archive/` 月归档与 `data/wallpapers.json` 索引（记录日期、标题、版权与图片链接）。',
    '- 本文件与 `archive/` 下的归档均由脚本生成，请勿手改。',
    '- 想在自己的仓库里跑：Fork / 推送本仓库 → Settings → Actions → General → Workflow permissions 勾选 **Read and write permissions** → 在 Actions 页手动运行一次 `Update Bing Wallpaper` 即可。',
    '- 本地运行：`npm run dev`（需要 Node.js 20+，无第三方依赖）；试跑加 `DRY_RUN=1`，可调 `BING_MKT` / `BING_COUNT` / `RECENT_COUNT`。',
    '',
    '</details>',
  ];
}

/**
 * 渲染某个月的归档页。
 * @param {{ items: import('./store.js').WallpaperItem[], month: string }} params
 */
export function renderArchive({ items, month }) {
  const list = items
    .filter((it) => monthKey(it.date) === month)
    .sort((a, b) => b.date.localeCompare(a.date));
  const { label } = monthLabel(month);

  const lines = [];
  lines.push(`# 必应壁纸 · ${label}`, '');
  lines.push(`[← 返回首页](../README.md) · 本月共 ${list.length} 张`, '');
  if (list.length === 0) {
    lines.push('本月暂无壁纸。', '');
    return `${lines.join('\n')}\n`;
  }
  lines.push('| 日期 | 预览 | 标题 | 版权 | 下载 |');
  lines.push('| --- | --- | --- | --- | --- |');
  for (const it of list) {
    const alt = escapeCell(itemTitle(it));
    const links = [`[1080P](${it.imageUrl})`];
    if (it.uhdUrl) links.push(`[UHD](${it.uhdUrl})`);
    lines.push(
      `| ${it.date} | <img src="${itemThumb(it)}" width="${THUMB_WIDTH}" alt="${alt}" loading="lazy"> | ${alt} | ${escapeCell(itemCopyright(it))} | ${links.join(' · ')} |`,
    );
  }
  lines.push('');
  return `${lines.join('\n')}\n`;
}

/**
 * 需要渲染归档的月份列表（倒序）。
 * @param {import('./store.js').WallpaperItem[]} items
 * @returns {string[]}
 */
export function listMonths(items) {
  const set = new Set(items.map((it) => monthKey(it.date)));
  return [...set].sort().reverse();
}
