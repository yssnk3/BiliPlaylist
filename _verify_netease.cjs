// 网易云补捞逻辑可复现验证：自行抓取接口，不依赖任何缓存文件
// 用法: node _verify_netease.cjs
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const TMP = path.join(os.tmpdir(), 'bp_verify_' + Date.now());

const sh = (cmd) => execSync(cmd, { encoding: 'utf8', maxBuffer: 1 << 28 });

try {
  if (!fs.existsSync(TMP)) fs.mkdirSync(TMP, { recursive: true });

  // ① v3 detail（旧代码的 /api/playlist/detail 已返回 20001）
  sh(`curl -s -m 25 "https://music.163.com/api/v3/playlist/detail?id=7519761600&n=1000" -o "${TMP}/pl.json"`);
  const pl = JSON.parse(fs.readFileSync(`${TMP}/pl.json`, 'utf8')).playlist;
  const ids = (pl.trackIds || []).map(t => t.id);
  let tracks = pl.tracks || [];
  console.log(`歌单: ${pl.name} (code=200)`);
  console.log(`直接拿到 tracks: ${tracks.length} | trackIds: ${ids.length}`);

  // ② trackIds 补捞（GET ?c=JSON，200 首/片）—— 与 BiliPlaylist.html 中逻辑同构
  const byId = new Map();
  tracks.forEach(t => byId.set(t.id, t));
  const CHUNK = 200;
  for (let i = 0; i < ids.length; i += CHUNK) {
    const slice = ids.slice(i, i + CHUNK).filter(x => !byId.has(x)).map(x => ({ id: x }));
    if (!slice.length) continue;
    const c = encodeURIComponent(JSON.stringify(slice)).replace(/%20/g, '+');
    sh(`curl -s -m 30 "https://music.163.com/api/v3/song/detail?c=${c}" -o "${TMP}/sd.json"`);
    const sd = JSON.parse(fs.readFileSync(`${TMP}/sd.json`, 'utf8'));
    if (Array.isArray(sd.songs)) sd.songs.forEach(s => byId.set(s.id, s));
  }
  tracks = ids.map(x => byId.get(x)).filter(Boolean);
  console.log(`补捞后: ${tracks.length} 首`);

  console.log('--- 校验 1/7/80/160 ---');
  for (const n of [1, 7, 80, 160]) {
    const t = tracks[n - 1];
    console.log(` ${n}. ${t.name} - ${(t.ar || []).map(a => a.name).join(' / ')}`);
  }
  console.log(tracks.length === 160 ? '✅ PASS: 160 首全量恢复' : `❌ FAIL: 只得 ${tracks.length}`);

  // ③ 端到端：生成的歌单文本过项目自身的清洗/拆分
  const src = fs.readFileSync(__dirname + '/BiliPlaylist.html', 'utf8');
  const lines = src.split('\n');
  const s = lines.findIndex(l => l.startsWith('function cleanSongLine'));
  const e = lines.findIndex(l => l.startsWith('function escapeHtml'));
  fs.writeFileSync(path.join(TMP, 'seg.cjs'), lines.slice(s, e + 5).join('\n') + '\nmodule.exports={cleanSongLine,findSep,isSeparatorLine};');
  const { cleanSongLine, findSep, isSeparatorLine } = require(path.join(TMP, 'seg.cjs'));

  const txtLines = tracks.map((t, i) => `${i + 1}. ${t.name} - ${(t.ar || []).map(a => a.name).join(' / ')}`);
  const tasks = [];
  for (const line of txtLines) {
    const c = cleanSongLine(line);
    if (!c || isSeparatorLine(line)) continue;
    let term = c, author = '';
    const i2 = findSep(c);
    if (i2 > 0) { term = c.slice(0, i2).trim(); author = c.slice(i2 + 1).trim().replace(/^[-–—]\s*/, '').trim(); }
    if (term) tasks.push({ term, author });
  }
  console.log(`--- TXT 端到端: ${txtLines.length} 行 → ${tasks.length} 任务, 含歌手 ${tasks.filter(t => t.author).length}`);
  console.log(tasks.length === 160 && tasks.every(t => t.author)
    ? '✅ PASS: 端到端闭环 160/160, 歌手全部拆分'
    : '⚠️ 见上方输出');
} finally {
  fs.rmSync(TMP, { recursive: true, force: true });
}