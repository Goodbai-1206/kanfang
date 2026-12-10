// 每日房源更新：从 Claude 专用 Chrome（已登录贝壳）读 8 个小区的整租列表，
// 合并进 listings.json（新增 / 下架 / 调价），重建 index.html 并推送到 GitHub。
//
// 上线前三问（2026-12-10）：
// 1. 静默失败怎么发现：页面首页写着“房源更新于 X”，超过 36 小时没更新会变成橙色提醒；
//    每次运行在 update.log 追加一行结果，status.json 记最近一次成功和失败。
// 2. 最便宜的一次验证：node update.mjs --dry（只抓取和比对，不写文件不推送）。
// 3. 数据层谁看门：本脚本。任何一个小区页没正常打开（跳登录、验证码、列表容器缺失）就整轮放弃；
//    抓到的在租数不到上次的一半也放弃。放弃时不改 listings.json，所以不会把房源误标成下架。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { connectClaudeChrome, openBackgroundPage } from 'file:///D:/Weekly_report/lib/dap_auth.js';

const ROOT = 'D:/kanfang';
const DRY = process.argv.includes('--dry');
const MAX_PRICE = 7000, KEEP_OFF_DAYS = 45;
const pad = n => String(n).padStart(2, '0');
const d0 = new Date();
const TODAY = `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}`;
const STAMP = `${TODAY} ${pad(d0.getHours())}:${pad(d0.getMinutes())}`;
const log = msg => { const line = `[${STAMP}] ${msg}`; console.log(line); if (!DRY) fs.appendFileSync(path.join(ROOT, 'update.log'), line + '\n', 'utf8'); };
const readJson = (f, def) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch { return def; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const XQ = readJson('xq.json', null);
if (!XQ) { log('失败：读不到 xq.json'); process.exit(1); }
const db = readJson('listings.json', {});
const status = readJson('status.json', {});

// 在列表页里执行：只取结果区的房源（推荐位不带目标小区名，后面按小区名过滤）
const EXTRACT = () => {
  const list = document.querySelector('.content__list');
  const items = [...document.querySelectorAll('.content__list--item')].map(i => {
    const t = (i.querySelector('.content__list--item--title')?.textContent || '').trim();
    const des = (i.querySelector('.content__list--item--des')?.textContent || '').replace(/\s+/g, '');
    const code = ((i.querySelector('a')?.getAttribute('href') || '').match(/SH\d+/) || [''])[0];
    const im = i.querySelector('img');
    const m = des.match(/-([^-\/]+)\/([\d.]+)㎡\/([^\/]*)\/([^\/]*)\/(.*)$/);
    return m && code ? {
      id: code, whole: t.startsWith('整租'), xq: m[1], area: Math.round(+m[2]), orient: m[3], hx: m[4],
      floor: m[5].replace('（', ' ').replace('）', ''),
      tags: (i.querySelector('.content__list--item--bottom')?.textContent || '').replace(/\s+/g, ' ').trim(),
      brand: (i.querySelector('.content__list--item--brand')?.textContent || '').replace(/\s+/g, ' ').trim().replace(/\s*\S*维护$/, ''),
      price: parseInt(i.querySelector('.content__list--item-price')?.textContent),
      img: (im && (im.getAttribute('data-src') || im.getAttribute('src'))) || '',
    } : null;
  }).filter(Boolean);
  return { host: location.host, path: location.pathname, hasList: !!list, total: parseInt(document.querySelector('.content__title--hl')?.textContent) || 0, items };
};
const fixImg = u => (!u || !u.startsWith('http') || u.includes('/default/')) ? '' : u.replace('.250x182.jpg', '.500x364.jpg');

let browser, page;
try {
  browser = await connectClaudeChrome();
  page = await openBackgroundPage(browser);
  const found = {};
  for (const name of Object.keys(XQ)) {
    for (let pg = 1; pg <= 3; pg++) {
      const url = `https://sh.zu.ke.com/zufang/${pg > 1 ? 'pg' + pg : ''}rs${encodeURIComponent(name)}/`;
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await sleep(5000);
      const r = await page.evaluate(EXTRACT);
      if (r.host !== 'sh.zu.ke.com' || !r.path.startsWith('/zufang')) throw new Error(`贝壳没正常打开（${name}，落在 ${r.host}），多半是登录过期或弹了验证，需要在 Claude 专用 Chrome 里重新登录贝壳`);
      if (!r.hasList) throw new Error(`${name} 的列表区没出现，页面结构可能变了`);
      const mine = r.items.filter(x => x.xq === name);
      mine.forEach(x => { found[x.id] = x; });
      if (pg * 30 >= r.total || mine.length < 30) break;
    }
  }
  const got = Object.values(found).filter(x => x.whole);
  const prevActive = Object.values(db).filter(x => !x.off).length;
  if (prevActive && got.length < prevActive * 0.5) throw new Error(`只抓到 ${got.length} 套，不到上次在租 ${prevActive} 套的一半，疑似抓取异常，本轮不更新`);

  let added = 0, off = 0, back = 0, repriced = 0;
  const seen = new Set();
  for (const x of got) {
    const old = db[x.id];
    if (!old) { if (x.price > MAX_PRICE) continue; db[x.id] = { ...x, img: fixImg(x.img), first: TODAY, last: TODAY }; delete db[x.id].whole; added++; seen.add(x.id); continue; }
    seen.add(x.id);
    if (old.off) { back++; delete old.off; }
    if (x.price && x.price !== old.price) { old.prev = old.price; old.pchg = TODAY; old.price = x.price; repriced++; }
    Object.assign(old, { area: x.area, orient: x.orient, hx: x.hx, floor: x.floor, tags: x.tags, brand: x.brand, last: TODAY });
    const im = fixImg(x.img); if (im) old.img = im;
  }
  for (const [id, x] of Object.entries(db)) {
    if (seen.has(id)) continue;
    if (!x.off) { x.off = TODAY; off++; }
    else if ((d0 - new Date(x.off)) / 864e5 > KEEP_OFF_DAYS) delete db[id];
  }
  const active = Object.values(db).filter(x => !x.off).length;
  const summary = `在租 ${active} 套：新增 ${added}，下架 ${off}，重新上架 ${back}，调价 ${repriced}`;
  if (DRY) { console.log('[dry] ' + summary); process.exit(0); }

  fs.writeFileSync(path.join(ROOT, 'listings.json'), JSON.stringify(db, null, 1), 'utf8');
  execFileSync('py', ['-3', '-X', 'utf8', 'build.py', STAMP], { cwd: ROOT, stdio: 'pipe' });
  const git = (...a) => execFileSync('git', ['-C', ROOT, ...a], { stdio: 'pipe' }).toString();
  git('add', 'index.html', 'listings.json');
  if (git('status', '--porcelain', 'index.html', 'listings.json').trim()) {
    git('commit', '-q', '-m', `每日房源更新 ${TODAY}：${summary}`);
    git('push', '-q');
  }
  status.lastOk = STAMP; status.lastSummary = summary;
  fs.writeFileSync(path.join(ROOT, 'status.json'), JSON.stringify(status, null, 1), 'utf8');
  log('成功：' + summary);
} catch (e) {
  const msg = String(e && e.message || e).split('\n')[0];
  if (!DRY) { status.lastErr = STAMP; status.lastErrMsg = msg; fs.writeFileSync(path.join(ROOT, 'status.json'), JSON.stringify(status, null, 1), 'utf8'); }
  log('失败：' + msg);
  process.exitCode = 1;
} finally {
  if (page) await page.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
}
