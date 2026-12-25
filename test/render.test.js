import assert from 'node:assert/strict';
import test from 'node:test';

import { THUMB_WIDTH } from '../src/bing.js';

import {
  escapeCell,
  formatBeijingTime,
  listMonths,
  monthKey,
  monthLabel,
  renderArchive,
  renderReadme,
  weekdayCN,
} from '../src/render.js';

function item(date, extra = {}) {
  return {
    date,
    title: '标题',
    copyright: '某地 (© 作者)',
    copyrightLink: 'https://www.bing.com/search?q=x',
    urlbase: `/th?id=OHR.${date}`,
    imageUrl: `https://www.bing.com/th?id=OHR.${date}_1920x1080.jpg`,
    uhdUrl: `https://www.bing.com/th?id=OHR.${date}_UHD.jpg`,
    thumbUrl: `https://www.bing.com/th?id=OHR.${date}_1920x1080.jpg&w=${THUMB_WIDTH}`,
    ...extra,
  };
}

test('日期工具函数', () => {
  assert.equal(weekdayCN('2026-12-25'), '周五');
  assert.equal(weekdayCN('2026-12-24'), '周四');
  assert.equal(monthKey('2026-12-25'), '2026-12');
  assert.deepEqual(monthLabel('2026-12'), { label: '2026 年 12 月', year: '2026', month: '12' });
  assert.equal(formatBeijingTime('2026-12-25T00:10:00.000Z'), '2026-12-25 08:10');
  assert.equal(formatBeijingTime('not-a-date'), '');
});

test('escapeCell 转义竖线并压平换行', () => {
  assert.equal(escapeCell('a | b\nc'), 'a \\| b c');
  assert.equal(escapeCell(undefined), '');
});

test('renderReadme 全部使用远程图床链接，不出现本地 picture 路径', () => {
  const items = [item('2026-12-25', { title: '节日快乐！' }), item('2026-12-24'), item('2026-11-30'), item('2026-10-01')];
  const md = renderReadme({ items, updatedAt: '2026-12-25T00:10:00.000Z', recentCount: 2 });

  assert.match(md, /^# 必应每日壁纸/);
  assert.match(md, /最后更新：2026-12-25 08:10（北京时间）｜已收录 4 张/);
  assert.match(md, /## 最新壁纸 · 2026-12-25/);
  assert.match(md, /!\[2026-12-25 节日快乐！\]\(https:\/\/www\.bing\.com\/th\?id=OHR\.2026-12-25_1920x1080\.jpg\)/);
  assert.match(md, /\[4K UHD\]\(https:\/\/www\.bing\.com\/th\?id=OHR\.2026-12-25_UHD\.jpg\)/);
  assert.ok(!md.includes('./picture/'));
  assert.ok(!md.includes('picture/'));

  // 最近 2 天表格：缩略图走 &w=1920 且懒加载
  assert.match(md, /## 最近 2 天/);
  assert.match(
    md,
    /\| 2026-12-25 \| <img src="https:\/\/www\.bing\.com\/th\?id=OHR\.2026-12-25_1920x1080\.jpg&w=1920" width="1920" alt="节日快乐！" loading="lazy">/,
  );
  assert.ok(md.includes('| 2026-12-24 |'));
  assert.ok(!md.includes('| 2026-11-30 '));

  // 归档按月倒序、张数正确
  assert.match(md, /- \[2026 年 12 月\]\(archive\/2026-12\.md\) · 2 张/);
  assert.match(md, /- \[2026 年 11 月\]\(archive\/2026-11\.md\) · 1 张/);
  assert.ok(md.indexOf('2026-12.md') < md.indexOf('2026-10.md'));
});

test('renderReadme 兼容旧数据：缺 thumbUrl 时按 imageUrl 推导', () => {
  const legacy = item('2026-12-25');
  delete legacy.thumbUrl;
  const md = renderReadme({ items: [legacy], updatedAt: null });
  assert.ok(md.includes('src="https://www.bing.com/th?id=OHR.2026-12-25_1920x1080.jpg&w=1920"'));
});

test('renderReadme 对空数据输出占位内容', () => {
  const md = renderReadme({ items: [], updatedAt: null });
  assert.match(md, /## 暂无壁纸/);
  assert.ok(!md.includes('## 最新壁纸'));
});

test('renderReadme 转义标题与版权中的竖线', () => {
  const md = renderReadme({ items: [item('2026-12-25', { title: 'A | B', copyright: 'x | y' })], updatedAt: null });
  const row = md.split('\n').find((l) => l.startsWith('| 2026-12-25 | <img'));
  assert.ok(row);
  const unescaped = row.replace(/\\\|/g, '').split('|').length - 2;
  assert.equal(unescaped, 4);
  assert.ok(row.includes('A \\| B'));
  assert.ok(row.includes('x \\| y'));
});

test('renderArchive 仅包含当月条目，图片与下载均走远程地址', () => {
  const items = [item('2026-12-25'), item('2026-12-24'), item('2026-11-30')];
  const md = renderArchive({ items, month: '2026-12' });
  assert.match(md, /^# 必应壁纸 · 2026 年 12 月/);
  assert.match(md, /\[← 返回首页\]\(\.\.\/README\.md\) · 本月共 2 张/);
  assert.match(md, /<img src="https:\/\/www\.bing\.com\/th\?id=OHR\.2026-12-25_1920x1080\.jpg&w=1920" width="1920"/);
  assert.match(md, /\[1080P\]\(https:\/\/www\.bing\.com\/th\?id=OHR\.2026-12-25_1920x1080\.jpg\)/);
  assert.ok(!md.includes('picture/'));
  assert.ok(!md.includes('2026-11-30'));
  assert.ok(md.indexOf('2026-12-25') < md.indexOf('2026-12-24'));
});

test('renderArchive 空月份输出提示', () => {
  const md = renderArchive({ items: [item('2026-12-25')], month: '2026-01' });
  assert.match(md, /本月暂无壁纸/);
});

test('listMonths 去重并倒序', () => {
  assert.deepEqual(listMonths([item('2026-12-25'), item('2026-12-01'), item('2026-10-01'), item('2025-12-31')]), [
    '2026-12',
    '2026-10',
    '2025-12',
  ]);
});
