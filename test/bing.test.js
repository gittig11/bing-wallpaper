import assert from 'node:assert/strict';
import test from 'node:test';

import { buildApiUrl, makeThumbUrl, normalizeImage, parseBingDate, resolveUrlBase, THUMB_WIDTH } from '../src/bing.js';

const RAW = {
  startdate: '20261224',
  fullstartdate: '202612241600',
  enddate: '20261225',
  url: '/th?id=OHR.LittleReindeer_ZH-CN2132257653_1920x1080.jpg&rf=LaDigue_1920x1080.jpg&pid=hp',
  urlbase: '/th?id=OHR.LittleReindeer_ZH-CN2132257653',
  copyright: '冬日里的驯鹿，拉普兰大区，芬兰 (© Oliver Borchert/Shutterstock)',
  copyrightlink: 'https://www.bing.com/search?q=%E5%9C%A3%E8%AF%9E%E8%8A%82&form=hpcapt&mkt=zh-cn',
  title: '节日快乐！',
};

test('parseBingDate 解析合法日期', () => {
  assert.equal(parseBingDate('20261224'), '2026-12-24');
  assert.equal(parseBingDate('20240229'), '2024-02-29');
});

test('parseBingDate 拒绝非法日期与脏数据', () => {
  assert.equal(parseBingDate('20260230'), null);
  assert.equal(parseBingDate('20261301'), null);
  assert.equal(parseBingDate('2026-12-24'), null);
  assert.equal(parseBingDate(undefined), null);
  assert.equal(parseBingDate(''), null);
});

test('resolveUrlBase 优先取 urlbase，缺失时从 url 推导', () => {
  assert.equal(resolveUrlBase(RAW), '/th?id=OHR.LittleReindeer_ZH-CN2132257653');
  assert.equal(
    resolveUrlBase({ url: '/th?id=OHR.SantaStockings_ZH-CN9883648008_1920x1080.jpg&rf=LaDigue_1920x1080.jpg&pid=hp' }),
    '/th?id=OHR.SantaStockings_ZH-CN9883648008',
  );
  assert.equal(resolveUrlBase({ url: '/th?id=OHR.X_ZH-CN1_UHD.jpg&pid=hp' }), '/th?id=OHR.X_ZH-CN1');
  assert.equal(resolveUrlBase({}), null);
});

test('normalizeImage 生成 1080P、UHD 与缩略图地址', () => {
  const item = normalizeImage(RAW);
  assert.equal(item.date, '2026-12-24');
  assert.equal(item.title, '节日快乐！');
  assert.equal(item.imageUrl, 'https://www.bing.com/th?id=OHR.LittleReindeer_ZH-CN2132257653_1920x1080.jpg');
  assert.equal(item.uhdUrl, 'https://www.bing.com/th?id=OHR.LittleReindeer_ZH-CN2132257653_UHD.jpg');
  assert.equal(item.thumbUrl, `${item.imageUrl}&w=${THUMB_WIDTH}`);
  assert.equal(item.copyrightLink, RAW.copyrightlink);
});

test('normalizeImage 不产生本地图片字段，缺标题时兜底', () => {
  const item = normalizeImage({ ...RAW, title: '   ' });
  assert.equal(item.title, '必应壁纸');
  assert.equal('image' in item, false);
  assert.equal(normalizeImage({ ...RAW, startdate: '' }), null);
});

test('makeThumbUrl 按需拼接参数并限制宽度为正整数', () => {
  assert.equal(makeThumbUrl('https://www.bing.com/th?id=A_1920x1080.jpg'), `https://www.bing.com/th?id=A_1920x1080.jpg&w=${THUMB_WIDTH}`);
  assert.equal(makeThumbUrl('https://www.bing.com/th?id=A_1920x1080.jpg', 320), `https://www.bing.com/th?id=A_1920x1080.jpg&w=320`);
  assert.equal(makeThumbUrl('https://x.test/a.jpg', 0), 'https://x.test/a.jpg?w=1');
  assert.equal(makeThumbUrl('https://x.test/a.jpg?x=1', 100), 'https://x.test/a.jpg?x=1&w=100');
});

test('buildApiUrl 限制条数并带市场参数', () => {
  const url = new URL(buildApiUrl({ mkt: 'en-US', count: 99 }));
  assert.equal(url.origin + url.pathname, 'https://www.bing.com/HPImageArchive.aspx');
  assert.equal(url.searchParams.get('n'), '8');
  assert.equal(url.searchParams.get('format'), 'js');
  assert.equal(url.searchParams.get('mkt'), 'en-US');
  assert.equal(new URL(buildApiUrl({ count: 0 })).searchParams.get('n'), '1');
});
