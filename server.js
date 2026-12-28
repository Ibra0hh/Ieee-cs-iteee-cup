// Offline fallback: serves the same pages and relays messages on the local Wi-Fi.
// Zero dependencies: `node server.js`. Plan-B.bat runs it with PLANB=1: two laptops and one cable, and the second one only types ADDRESS/screen.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PORT = process.env.PORT || 5050;
const ROOT = __dirname;
const PAGES = { '/': 'index.html', '/var': 'var.html', '/sound': 'sound.html', '/screen': 'screen.html', '/mc': 'mc.html', '/judge': 'judge.html' };
const FILES = ['index.html', 'var.html', 'sound.html', 'screen.html', 'mc.html', 'judge.html', 'link.js', 'cue.js', 'pads.js', 'cup.css', 'logo.svg', 'questions.json'];
const ASSET = /^\/(img\/[a-z0-9-]+\.webp|fonts\/alexandria-(arabic|latin)\.woff2|sounds\/(correct|wrong)\.mp3|video\/[a-z0-9-]+\.mp4)$/;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.json': 'application/json; charset=utf-8',
};

// room = the secret key from the links; without it there is nothing to listen to or send into
const rooms = new Map(); // room -> { clients: Set<{res, topics}>, retained: Map<topic, json> }
const ROOM = /^[\w-]{22}$/, TOPIC = /^[sdupmq]$/;
// plan B: one key for this computer, handed out by the short addresses; kept outside this folder so it is never committed
let KEY = null;
if (process.env.PLANB === '1') {
  const f = path.join(os.tmpdir(), 'iteee-cup-plan-b.key');
  try { KEY = fs.readFileSync(f, 'utf8').trim(); } catch {}
  if (!ROOM.test(KEY || '')) { KEY = crypto.randomBytes(16).toString('base64url'); try { fs.writeFileSync(f, KEY); } catch {} }
}
const roomOf = (name) => {
  if (!rooms.has(name)) {
    if (rooms.size > 50) for (const [k, r] of rooms) if (!r.clients.size) rooms.delete(k);
    rooms.set(name, { clients: new Set(), retained: new Map() });
  }
  return rooms.get(name);
};
const write = (c, m, retained) => c.res.write(`data: {"retained":${retained},"m":${m}}\n\n`);

function lanIps() { // the cable first (169.254.* is what two laptops give themselves with nothing between them)
  const ips = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (/vEthernet|WSL|VirtualBox|VMware|Tailscale|Hamachi|Bluetooth/i.test(name)) continue;
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal && /^(169\.254|192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(i.address)) ips.push({ ip: i.address, cable: /^169\.254\./.test(i.address) || /ethernet/i.test(name) });
  }
  return ips.sort((a, b) => b.cable - a.cable).map((x) => x.ip);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const room = url.searchParams.get('room') || '';

  if (url.pathname === '/events' && ROOM.test(room)) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' });
    res.write('retry: 1000\n\n');
    const r = roomOf(room);
    const client = { res, topics: (url.searchParams.get('topics') || '').split(',').filter((t) => TOPIC.test(t)) };
    r.clients.add(client);
    for (const t of client.topics) if (r.retained.has(t)) write(client, r.retained.get(t), true);
    req.on('close', () => r.clients.delete(client));
    return;
  }

  if (url.pathname === '/pub' && req.method === 'POST' && ROOM.test(room)) {
    const topic = url.searchParams.get('topic');
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { body += c; if (body.length > 1500000) req.destroy(); }); // room for one picture
    req.on('end', () => {
      let m;
      try { m = JSON.stringify(JSON.parse(body)); } catch {}
      if (!m || !TOPIC.test(topic)) { res.writeHead(400).end(); return; }
      const r = roomOf(room);
      if (url.searchParams.has('retain')) r.retained.set(topic, m);
      for (const c of r.clients) if (c.topics.includes(topic)) write(c, m, false);
      res.writeHead(204).end();
    });
    return;
  }

  if (url.pathname === '/info') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ urls: lanIps().map((ip) => `http://${ip}:${PORT}/`), planb: !!KEY }));
    return;
  }

  if (KEY && url.pathname !== '/' && PAGES[url.pathname]) {
    const here = /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || '');
    if (!here && /^\/(var|judge)$/.test(url.pathname)) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end('هاي الصفحة بتفتح من لابتوب الكنترول نفسه'); return; }
    res.writeHead(302, { Location: '/' + PAGES[url.pathname] + '#k=' + KEY, 'Cache-Control': 'no-store' }).end();
    return;
  }

  const asset = ASSET.test(url.pathname);
  const name = asset ? url.pathname.slice(1) : PAGES[url.pathname] || url.pathname.slice(1);
  if (!asset && !FILES.includes(name)) { res.writeHead(404).end('not found'); return; }
  const file = path.join(ROOT, name);
  fs.stat(file, (err, st) => {
    if (err) { res.writeHead(404).end('not found'); return; }
    const part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''); // a video asks for pieces
    if (part && +part[1] < st.size) {
      const start = +part[1], end = part[2] ? Math.min(+part[2], st.size - 1) : st.size - 1;
      res.writeHead(206, { 'Content-Type': MIME[path.extname(file)], 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${st.size}`, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' });
      fs.createReadStream(file, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)], 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
});

// keep the connections alive through idle phones / routers
setInterval(() => { for (const r of rooms.values()) for (const c of r.clients) c.res.write(': ping\n\n'); }, 10000).unref();

server.on('error', (e) => { console.log(e.code === 'EADDRINUSE' ? `\n  Already running: open http://localhost:${PORT}/var` : e.message); process.exit(1); });
server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  ITEEE CUP IV: offline server is running\n');
  console.log(`  Control panel, on this PC:   http://localhost:${PORT}/var`);
  if (KEY) console.log(`  Audience screen, second PC:  ${(lanIps()[0] || 'plug the cable, then see the control page')}:${PORT}/screen`);
  console.log('  The links for the screen and the sound operator are inside it ("الروابط").');
  console.log('  Keep this window open. Ctrl+C to stop.\n');
});
