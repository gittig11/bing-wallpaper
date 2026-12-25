/**
 * 必应壁纸接口访问层：拉取每日壁纸列表。
 * 只依赖 Node.js 20+ 内置的 fetch，无第三方依赖；不下载图片，README 直接引用必应图床。
 */

export const BING_HOST = 'https://www.bing.com';
export const DEFAULT_MKT = 'zh-CN';
/** 必应 HPImageArchive 单次最多返回 8 条（n 最大 8） */
export const MAX_COUNT = 8;
/** 表格预览缩略图宽度（必应 th 接口支持 &w= 按宽缩放） */
export const THUMB_WIDTH = 1920;

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';

const REQUEST_TIMEOUT_MS = 20_000;

/**
 * 拼接必应壁纸列表接口地址。
 * @param {{ mkt?: string, count?: number, idx?: number }} [options]
 */
export function buildApiUrl({ mkt = DEFAULT_MKT, count = MAX_COUNT, idx = 0 } = {}) {
  const n = Math.min(Math.max(1, Math.trunc(count)), MAX_COUNT);
  const params = new URLSearchParams({
    format: 'js',
    idx: String(Math.max(0, Math.trunc(idx))),
    n: String(n),
    mkt,
  });
  return `${BING_HOST}/HPImageArchive.aspx?${params.toString()}`;
}

/**
 * 把必应返回的 startdate（YYYYMMDD）转成 YYYY-MM-DD；非法日期返回 null。
 * @param {unknown} raw
 * @returns {string | null}
 */
export function parseBingDate(raw) {
  const s = String(raw ?? '').trim();
  if (!/^\d{8}$/.test(s)) return null;
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(4, 6));
  const d = Number(s.slice(6, 8));
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

/**
 * 从 url / urlbase 推导不带尺寸后缀的基准地址，例如 /th?id=OHR.LittleReindeer_ZH-CN2132257653
 * @param {any} raw
 * @returns {string | null}
 */
export function resolveUrlBase(raw) {
  const urlbase = typeof raw?.urlbase === 'string' ? raw.urlbase.trim() : '';
  if (urlbase) return urlbase.split('&')[0].replace(/_UHD\.jpg$/i, '');
  const url = typeof raw?.url === 'string' ? raw.url.trim() : '';
  if (!url) return null;
  // /th?id=OHR.XXX_ZH-CN123_1920x1080.jpg&rf=...&pid=hp -> /th?id=OHR.XXX_ZH-CN123
  return url
    .split('&')[0]
    .replace(/_(?:1920x1080|1366x768|UHD|768x1366|1080x1920)\.jpg$/i, '');
}

/** 绝对值化必应站内相对路径 */
function absolute(pathOrUrl) {
  if (!pathOrUrl) return '';
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${BING_HOST}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

/**
 * 把接口返回的单条记录规范化为内部结构；日期非法或缺图时返回 null。
 * 所有链接均指向必应图床，仓库不落盘任何图片。
 * @param {any} raw
 */
export function normalizeImage(raw) {
  const date = parseBingDate(raw?.startdate);
  const urlbase = resolveUrlBase(raw);
  if (!date || !urlbase) return null;
  const title = String(raw?.title ?? '').trim() || '必应壁纸';
  const copyright = String(raw?.copyright ?? '').replace(/\s+/g, ' ').trim();
  const copyrightLink = absolute(String(raw?.copyrightlink ?? '').trim());
  const imageUrl = `${BING_HOST}${urlbase}_1920x1080.jpg`;
  const uhdUrl = `${BING_HOST}${urlbase}_UHD.jpg`;
  return { date, title, copyright, copyrightLink, urlbase, imageUrl, uhdUrl, thumbUrl: makeThumbUrl(imageUrl) };
}

/** 由 1080P 原图地址派生缩略图地址（必应 th 接口按 w 缩放，约 10 KB） */
export function makeThumbUrl(imageUrl, width = THUMB_WIDTH) {
  return `${imageUrl}${imageUrl.includes('?') ? '&' : '?'}w=${Math.max(1, Math.trunc(width))}`;
}

/** 带重试的文本请求（3 次，递增退避） */
async function fetchText(url, { retries = 3, label = 'request' } = {}) {
  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'application/json,text/plain,*/*',
          'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
      return await res.text();
    } catch (err) {
      lastErr = err;
      console.warn(`[warn] ${label} 第 ${attempt}/${retries} 次失败：${err?.message ?? err}`);
      if (attempt < retries) await sleep(attempt * 1500);
    }
  }
  throw new Error(`${label} 失败：${lastErr?.message ?? lastErr}`);
}

/**
 * 拉取必应每日壁纸列表（按日期倒序，去重）。
 * @param {{ mkt?: string, count?: number }} [options]
 * @returns {Promise<ReturnType<typeof normalizeImage>[]>}
 */
export async function fetchBingImages({ mkt = DEFAULT_MKT, count = MAX_COUNT } = {}) {
  const url = buildApiUrl({ mkt, count });
  const text = await fetchText(url, { label: '拉取必应壁纸列表' });
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error(`必应接口返回的不是合法 JSON：${text.slice(0, 120)}`);
  }
  const list = Array.isArray(payload?.images) ? payload.images : [];
  if (list.length === 0) throw new Error('必应接口未返回任何壁纸（images 为空）');

  const seen = new Set();
  const items = [];
  for (const raw of list) {
    const item = normalizeImage(raw);
    if (!item || seen.has(item.date)) continue;
    seen.add(item.date);
    items.push(item);
  }
  items.sort((a, b) => b.date.localeCompare(a.date));
  return items;
}

/** @param {number} ms */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
