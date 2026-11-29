#!/usr/bin/env node
// 用 GoMusic（music.unmeta.cn）公开接口把各平台歌单导出为 TXT
//
// 原理：POST https://music.unmeta.cn/api/v1/songlists
//       body {url, detailed:true} → code:1, data.tracks[{title, artists[]}], total_count
//       服务端无浏览器 Origin 头时才放行（带 Origin 返回 403），所以只能从 Node/curl 调用。
//
// 用法：
//   node export-playlist.mjs "https://music.163.com/playlist?id=7519761600"
//   node export-playlist.mjs <链接> -o 我的歌单.txt
//   node export-playlist.mjs <链接> --stdout       只打印不写文件

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const url = args.find(a => !a.startsWith('-'));
const outIdx = args.indexOf('-o');
const out = outIdx >= 0 ? args[outIdx + 1] : null;
const stdoutOnly = args.includes('--stdout');

if (!url) {
  console.error('用法: node export-playlist.mjs <歌单链接> [-o 输出.txt] [--stdout]');
  console.error('支持: 网易云 / QQ音乐 / 汽水 / 酷狗 / 酷我 / 咪咕 / 千千 / 波点');
  process.exit(1);
}

async function main() {
  console.log('[请求] ' + url);
  const r = await fetch('https://music.unmeta.cn/api/v1/songlists', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },  // 注意：不要加 Origin，服务端会 403
    body: JSON.stringify({ url, detailed: true }),
    signal: AbortSignal.timeout(120000),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status + '（带 Origin 的请求会被 403 拒绝，请从 Node 运行而非浏览器）');
  const j = await r.json();
  if (j.code !== 1 || !Array.isArray(j.data?.tracks)) {
    throw new Error('导出失败: code=' + j.code + ' msg=' + (j.msg || ''));
  }
  const tracks = j.data.tracks;
  const lines = tracks.map((t, i) => `${i + 1}. ${t.title} - ${(t.artists || []).join(' / ')}`);
  const text = lines.join('\n') + '\n';

  if (stdoutOnly) {
    process.stdout.write(text);
  } else {
    const file = out ? (path.isAbsolute(out) ? out : path.join(ROOT, out)) : path.join(ROOT, 'exported-playlist.txt');
    fs.writeFileSync(file, text, 'utf8');
    console.log(`[完成] ${tracks.length} 首 → ${file}`);
    console.log(lines.slice(0, 3).join('\n'));
    if (lines.length > 3) console.log('...');
  }
  console.log(`[统计] total_count=${j.data.total_count} tracks=${tracks.length}`);
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
