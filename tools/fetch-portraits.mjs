/**
 * 从维基共享资源抓取人物肖像原料(头像与星尘掩膜的上游)。
 * 这是将来有网络环境使用的安全版本:任何校验不通过都报错退出非 0,不再静默跳过或用缩略图冒充原图。
 *
 * 数据源: Wikidata P18 -> Commons imageinfo(原图尺寸/许可/哈希/文件页 revisionId) -> 1024 宽缩略图。
 * 校验规则:
 *   - 原图宽/高均须 >= 400px,下载缩略图须可解码且解码尺寸合理(不得靠放大缩略图冒充);
 *   - 许可必须在白名单内(public-domain / cc0 / cc-by / cc-by-sa),否则拒绝;
 *   - 身份证据: 文件名/描述/分类须与人物英文名或 wiki 标题词元匹配,并保留 description/credit/categories 证据;
 *   - 记录文件页 revisionId、原图 sha1、本地 SHA-256 与解码宽高;
 *   - 下载先写同目录临时文件,全部校验通过后才改名并写 credits;失败汇总后退出码 1,已有文件不变。
 * 兼容: 写入 credits.json 时保留 figure/file/url/license/artist 旧字段,并补齐 schema v2 字段。
 * 用法:node tools/fetch-portraits.mjs [--force] [--only=id1,id2]
 */
import { writeFileSync, readFileSync, existsSync, renameSync, unlinkSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeImage, sha256Hex } from './lib/portrait-v2.mjs';
import { classifyLicense } from './migrate-portrait-credits.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(root, 'assets', 'portrait-src');
const UA = 'MarxCloud-portrait-fetch/1.0 (educational demo; https://github.com/Luz7818/marx-cloud)';
const THUMB_WIDTH = 1024;
const MIN_ORIGINAL = 400;
const DELAY = 150;

const { figures } = await import('file://' + join(root, 'src/data/figures.js').replace(/\\/g, '/'));
const targets = figures.filter(f => f.wiki);
const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const onlyArg = args.find(a => a.startsWith('--only='));
const ONLY = onlyArg ? onlyArg.split('=')[1].split(',').map(s => s.trim()).filter(Boolean) : null;

mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const stripTags = (s) => String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

async function getJSON(url) {
  let lastErr = null;
  for (let t = 0; t < 3; t++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 20000);
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
      clearTimeout(timer);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (e) {
      lastErr = e;
      if (t === 2) throw e;
      await sleep(700 * (t + 1));
    }
  }
  throw lastErr;
}

/** enwiki 标题 -> Wikidata 实体(P18 文件名) */
async function resolveEntities(figs) {
  const map = new Map();
  for (let i = 0; i < figs.length; i += 20) {
    const batch = figs.slice(i, i + 20);
    const titles = batch.map(f => encodeURIComponent(f.wiki.replace(/ /g, '_'))).join('|');
    const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&sites=enwiki&titles=${titles}` +
      `&props=claims|sitelinks&format=json&formatversion=2`;
    const data = await getJSON(url);
    for (const ent of Object.values(data.entities || {})) {
      const en = ent.sitelinks && ent.sitelinks.enwiki;
      if (!en) continue;
      const p18 = ent.claims && ent.claims.P18 && ent.claims.P18[0];
      const file = p18 && p18.mainsnak && p18.mainsnak.snaktype === 'value' ? p18.mainsnak.datavalue.value : null;
      map.set(en.title, file);
    }
    await sleep(DELAY);
  }
  return map;
}

/** Commons 文件名 -> 原图/许可/revision/身份证据 */
async function imageInfos(files) {
  const out = {};
  for (let i = 0; i < files.length; i += 20) {
    const batch = files.slice(i, i + 20).filter(Boolean);
    if (!batch.length) continue;
    const titles = batch.map(f => 'File:' + f).join('|');
    const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2` +
      `&prop=imageinfo|revisions&iiprop=size|extmetadata|url|sha1&iiurlwidth=${THUMB_WIDTH}&rvprop=ids` +
      `&titles=${encodeURIComponent(titles)}`;
    const data = await getJSON(url);
    for (const page of (data.query && data.query.pages) || []) {
      const ii = page.imageinfo && page.imageinfo[0];
      if (!ii) continue;
      const md = ii.extmetadata || {};
      const pageTitle = page.title.replace(/^File:/, '');
      out[pageTitle] = {
        title: pageTitle,
        license: stripTags(md.LicenseShortName && md.LicenseShortName.value),
        artist: stripTags(md.Artist && md.Artist.value),
        description: stripTags(md.ImageDescription && md.ImageDescription.value),
        credit: stripTags(md.Credit && md.Credit.value),
        categories: stripTags(md.Categories && md.Categories.value),
        originalWidth: Number(ii.width) || 0,
        originalHeight: Number(ii.height) || 0,
        originalSha1: ii.sha1 || null,
        thumbUrl: ii.thumburl || null,
        fileUrl: ii.url || null,
        pageUrl: ii.descriptionurl || '',
        revisionId: (page.revisions && page.revisions[0] && page.revisions[0].revid) || null
      };
    }
    await sleep(DELAY);
  }
  return out;
}

const STOP = new Set(['the', 'and', 'van', 'von', 'der', 'del', 'della', 'de', 'la', 'le', 'di', 'of', 'in']);
function nameTokens(f) {
  const raw = `${f.en || ''} ${f.wiki || ''} ${f.name || ''}`;
  const toks = raw.toLowerCase().split(/[^a-z0-9\u4e00-\u9fff\u00c0-\u024f]+/).filter(t => t.length >= 3 && !STOP.has(t));
  return [...new Set(toks)];
}

function identityEvidence(f, info) {
  const hay = `${info.title} ${info.description} ${info.categories} ${info.artist} ${info.credit}`.toLowerCase();
  const toks = nameTokens(f);
  const hits = toks.filter(t => hay.includes(t));
  const evidence = [];
  if (hits.length) evidence.push(`metadata-name-hit:${hits.slice(0, 4).join('|')}`);
  if (info.description) evidence.push(`description:${info.description.slice(0, 120)}`);
  if (info.categories) evidence.push(`categories:${info.categories.slice(0, 120)}`);
  if (info.credit) evidence.push(`credit:${info.credit.slice(0, 80)}`);
  // 至少两类独立证据: 标题/描述词元命中 + 描述/分类/来源字段
  const ok = hits.length > 0 && evidence.length >= 2 && !!(info.description || info.categories);
  return { ok, evidence };
}

async function fetchWithRetry(url) {
  let lastErr = null;
  for (let t = 0; t < 3; t++) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: ctrl.signal });
      clearTimeout(timer);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      lastErr = e;
      if (t === 2) throw e;
      await sleep(800 * (t + 1));
    }
  }
  throw lastErr;
}

async function downloadValidated(id, url, dest) {
  const buf = await fetchWithRetry(url);
  if (buf.length < 1200) throw new Error(`文件过小 ${buf.length}B`);
  let img;
  try { img = decodeImage(buf); } catch (e) { throw new Error(`下载文件无法解码: ${e.message}`); }
  if (!(img.w > 0) || !(img.h > 0)) throw new Error('下载文件解码尺寸为 0');
  const tmp = dest + '.tmp-' + process.pid;
  writeFileSync(tmp, buf);
  return { buf, tmp, width: img.w, height: img.h };
}

console.log(`待处理 ${targets.length} 位(含 wiki 条目)`);
const entities = await resolveEntities(targets);
const fileNames = [...new Set([...entities.values()].filter(Boolean))];
console.log(`Wikidata P18 命中 ${fileNames.length} 张`);
const infos = await imageInfos(fileNames);

const creditsPath = join(OUT, 'credits.json');
const credits = existsSync(creditsPath) ? JSON.parse(readFileSync(creditsPath, 'utf8')) : {};
let ok = 0, skipped = 0;
const failures = [];
for (const f of targets) {
  if (ONLY && !ONLY.includes(f.id)) continue;
  const dest = join(OUT, `${f.id}.jpg`);
  if (!FORCE && (existsSync(dest) || existsSync(join(OUT, `${f.id}.png`)))) { skipped++; ok++; continue; }
  const file = entities.get(f.wiki);
  if (!file) { failures.push(`${f.id}: 无 Wikidata P18`); continue; }
  const info = infos[file];
  if (!info) { failures.push(`${f.id}: Commons imageinfo 未返回`); continue; }
  try {
    if (!(info.originalWidth >= MIN_ORIGINAL) || !(info.originalHeight >= MIN_ORIGINAL)) {
      throw new Error(`原图尺寸不足 ${info.originalWidth}x${info.originalHeight} (<${MIN_ORIGINAL})`);
    }
    const { licenseClass, licenseWhitelistOk } = classifyLicense(info.license);
    if (!licenseWhitelistOk) throw new Error(`许可不在白名单: "${info.license}"`);
    if (!info.revisionId) throw new Error('缺少文件页 revisionId');
    const idv = identityEvidence(f, info);
    if (!idv.ok) throw new Error(`身份证据不足: ${idv.evidence.join('; ') || 'none'}`);
    const url = info.thumbUrl;
    if (!url) throw new Error('缺少缩略图 URL');
    const dl = await downloadValidated(f.id, url, dest);
    const expectedW = Math.min(THUMB_WIDTH, info.originalWidth);
    if (dl.width < expectedW - 2) throw new Error(`缩略图解码宽 ${dl.width} < 期望 ${expectedW}`);
    if (dl.width > info.originalWidth + 2) throw new Error(`缩略图宽 ${dl.width} 超过原图 ${info.originalWidth}`);
    if (dl.height > info.originalHeight + 2) throw new Error(`缩略图高 ${dl.height} 超过原图 ${info.originalHeight}`);
    const localSha256 = sha256Hex(dl.buf);
    renameSync(dl.tmp, dest);
    credits[f.id] = {
      figure: f.name,
      file,
      url: info.pageUrl || `https://commons.wikimedia.org/wiki/${encodeURIComponent('File:' + file).replace(/%2F/gi, '/')}`,
      license: info.license,
      artist: info.artist || '',
      revisionId: info.revisionId,
      licenseClass,
      licenseWhitelistOk: true,
      originalWidth: info.originalWidth,
      originalHeight: info.originalHeight,
      originalSha1: info.originalSha1,
      localFile: `${f.id}.jpg`,
      localWidth: dl.width,
      localHeight: dl.height,
      localSha256,
      provenance: 'commons-fetch',
      status: 'verified',
      identityEvidence: idv.evidence,
      identityCheckedBy: 'tools/fetch-portraits.mjs commons-metadata-cross-check',
      notes: '抓取时已校验原图尺寸/许可白名单/revisionId/身份元数据;正式入库前仍需人工复核身份与许可'
    };
    ok++;
    console.log(`  ✓ ${f.id} <- ${file} (${dl.width}x${dl.height}, 原图 ${info.originalWidth}x${info.originalHeight}, ${licenseClass}, rev ${info.revisionId})`);
    await sleep(DELAY);
  } catch (e) {
    failures.push(`${f.id}: ${e.message}`);
    console.log(`  × ${f.id} ${e.message}`);
  }
}

// 原子写回 credits.json(成功项才写入)
if (ok > 0 || failures.length === 0) {
  const tmp = creditsPath + '.tmp-' + process.pid;
  writeFileSync(tmp, JSON.stringify(credits, null, 2) + '\n');
  renameSync(tmp, creditsPath);
}
console.log(`\n完成 ${ok}/${targets.length}(跳过 ${skipped});失败 ${failures.length}${failures.length ? ' → ' + failures.join(' | ') : ''}`);
if (failures.length) {
  console.error('抓取存在失败项,退出码 1;已成功的文件与 credits 已保留,失败项未写半成品');
  process.exitCode = 1;
}
console.log('下一步:node tools/migrate-portrait-credits.mjs && node tools/make-portraits.mjs');
