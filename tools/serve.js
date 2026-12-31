/* 腰旗小将 · 本地静态服务器（给本机或同一 Wi-Fi 开一个网址，不需要联网，不传任何数据）
 * 用法：node tools/serve.js [--port 8765] [--open] [--lan]
 *   --open  启动后自动打开浏览器
 *   --lan   允许同一 Wi-Fi 下的平板/手机访问（默认只有本机能开）
 * 按 Ctrl+C 或关掉窗口即停止。
 */
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { exec } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const PORT = Number(arg('--port', process.env.PORT || 8765));
const LAN = argv.includes('--lan');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
const url = 'http://127.0.0.1:' + PORT + '/';

// 启停与异常日志（用于长期收藏夹实测排查「服务怎么又停了」）
const LOG_FILE = path.join(ROOT, 'tools', 'server-8765.log');
function logLine(s) { try { fs.appendFileSync(LOG_FILE, '[' + new Date().toISOString() + '] ' + s + '\n'); } catch (err) { /* 日志写不进不影响服务 */ } }
process.on('exit', (code) => logLine('process exit code=' + code + ' pid=' + process.pid));
process.on('uncaughtException', (err) => logLine('uncaughtException: ' + ((err && err.stack) || err)));

const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (err) { res.writeHead(400); return res.end(); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(ROOT, p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('找不到：' + p); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
});
server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? '端口 ' + PORT + ' 已被占用：游戏可能已经开着了，直接打开 ' + url : '启动失败：' + e.message);
  process.exit(1);
});
server.listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', () => {
  logLine('listening on port ' + PORT + ' bind=' + (LAN ? '0.0.0.0' : '127.0.0.1') + ' pid=' + process.pid + ' ppid=' + process.ppid);
  console.log('腰旗小将已开好。关掉这个窗口（或按 Ctrl+C）就停止。');
  console.log('  本机打开：' + url);
  if (LAN) {
    console.log('  同一 Wi-Fi 的平板/手机打开下面的网址（第一次运行 Windows 若弹“防火墙”提示，只在自己信任的 Wi-Fi 下点“允许”）：');
    let n = 0;
    for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) { n++; console.log('    http://' + a.address + ':' + PORT + '/'); }
    if (!n) console.log('    （没找到 Wi-Fi/网卡地址，请确认电脑已联网后重开）');
  }
  if (argv.includes('--open')) {
    const cmd = process.platform === 'win32' ? 'start "" "' + url + '"' : process.platform === 'darwin' ? 'open "' + url + '"' : 'xdg-open "' + url + '"';
    exec(cmd, (e) => { if (e) console.log('没能自动打开浏览器，请手动打开：' + url); });
  }
});
