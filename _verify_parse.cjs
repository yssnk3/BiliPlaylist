// 从 BiliPlaylist.html 抽取纯函数段，验证 TXT 清洗/歌手拆分逻辑（离线可复现）
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
const lines = fs.readFileSync(path.join(ROOT, 'BiliPlaylist.html'), 'utf8').split('\n');
const start = lines.findIndex(l => l.startsWith('function cleanSongLine'));
const end = lines.findIndex(l => l.startsWith('function escapeHtml'));
const seg = lines.slice(start, end + 5).join('\n');
fs.writeFileSync(path.join(ROOT, '_seg.cjs'), seg + '\nmodule.exports = { cleanSongLine, isSeparatorLine, findSep };\n');

const { cleanSongLine, isSeparatorLine, findSep } = require('./_seg.cjs');

const tests = [
  '[03:24] 夜曲 - 周杰伦',
  '1. 青花瓷.mp3',
  '02、稻香 (Official Video) - 周杰伦',
  '《起风了》- 买辣椒也用券',
  'LYRIC VIDEO｜Something Just Like This',
  '---歌单分隔---',
  '演员 - 薛之谦 [4K]',
  '5: 富士山下',
  '明明就 周杰伦',
  '《晴天》- 周杰伦 [Hi-Res]',
  '20. 平凡之路 (Live) - 朴树',
];

for (const t of tests) {
  const c = cleanSongLine(t);
  const s = isSeparatorLine(t);
  let term = c, author = '';
  const i = findSep(c);
  if (i > 0) { term = c.slice(0, i).trim(); author = c.slice(i + 1).trim().replace(/^[-–—]\s*/, '').trim(); }
  console.log(JSON.stringify({ in: t, sep: s, term, author }));
}