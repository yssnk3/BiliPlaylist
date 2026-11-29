#!/usr/bin/env node
// BiliPlaylist 本地桥接服务：让 file:// 页面自动读取任意平台歌单。
// 接口与 GoMusic 原项目一致（POST /api/v1/songlists），但增加浏览器直连所需
// 的 CORS 头。线上 music.unmeta.cn 拒绝任何带 Origin 的请求，这里是本机
// 无 Origin 转发，所以浏览器只要能连到 127.0.0.1 就能自动读取。
//
// 用法：
//   node bridge.mjs                 默认监听 127.0.0.1:8787
//   node bridge.mjs 9000            自定义端口
//   保持运行，工具页面的歌单识别会自动走这里

import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const execFileAsync = promisify(execFile);

const PORT = Number(process.argv[2] || 8787);
const GOMUSIC = 'https://music.unmeta.cn/api/v1/songlists';
const UPSTREAM_TIMEOUT_MS = 120000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function sendJson(res, status, obj) {
  res.writeHead(status, { ...CORS, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

async function fetchUpstream(urlStr) {
  const bodyFile = path.join(os.tmpdir(), 'bp_bridge_' + Date.now() + '_' + Math.random().toString(36).slice(2) + '.json');
  fs.writeFileSync(bodyFile, JSON.stringify({ url: urlStr, detailed: true }));
  try {
    const { stdout } = await execFileAsync('curl', [
      '-sS', '-m', String(Math.ceil(UPSTREAM_TIMEOUT_MS / 1000)), '-X', 'POST', GOMUSIC,
      '-H', 'Content-Type: application/json',
      '--data-binary', '@' + bodyFile,
    ], { maxBuffer: 20 * 1024 * 1024 });
    return stdout;
  } finally {
    fs.rmSync(bodyFile, { force: true });
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/health' || u.pathname === '/healthz') {
    sendJson(res, 200, { ok: true, status: 'ok', service: 'BiliPlaylist bridge' });
    return;
  }
  // 与 GoMusic 原项目同名的接口，方便以后切换到自托管 GoMusic
  if (u.pathname === '/api/songlist' || u.pathname === '/api/v1/songlists' || u.pathname === '/songlist') {
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 64 * 1024) {
        sendJson(res, 413, { code: 0, msg: 'request too large' });
        return;
      }
    }
    let payload;
    try { payload = JSON.parse(body || '{}'); } catch {
      sendJson(res, 400, { code: 0, msg: 'invalid json' });
      return;
    }
    let urlStr = payload.url;
    if (!urlStr && u.searchParams.get('url')) urlStr = u.searchParams.get('url');
    if (!urlStr || typeof urlStr !== 'string') {
      sendJson(res, 400, { code: 0, msg: 'missing url' });
      return;
    }
    try {
      const text = await fetchUpstream(urlStr);
      let j;
      try { j = JSON.parse(text); } catch {
        sendJson(res, 502, { code: 0, msg: 'upstream returned invalid json' });
        return;
      }
      if (j.code !== 1) sendJson(res, 502, j);
      else sendJson(res, 200, j);
      console.log(`[${new Date().toLocaleTimeString()}] ${urlStr} → HTTP ${j.code} ${text.length}B`);
    } catch (e) {
      sendJson(res, 502, { code: 0, msg: e.message });
      console.log(`[${new Date().toLocaleTimeString()}] ERROR ${e.message}`);
    }
    return;
  }
  res.writeHead(404, CORS);
  res.end('not found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`BiliPlaylist bridge started: http://127.0.0.1:${PORT}`);
  console.log('Endpoints: GET /health | POST /api/v1/songlists (alias: /api/songlist, /songlist)');
});
