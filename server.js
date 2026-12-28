// Offline fallback: serves the same pages and relays messages on the local Wi-Fi.
// Zero dependencies: `node server.js`
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 5050;
const ROOT = __dirname;
const PAGES = { '/': 'index.html', '/var': 'var.html', '/sound': 'sound.html', '/screen': 'screen.html', '/mc': 'mc.html' };
const FILES = ['index.html', 'var.html', 'sound.html', 'screen.html', 'mc.html', 'link.js', 'cue.js', 'cup.css', 'logo.svg', 'questions.json'];
const ASSET = /^\/(img\/[a-z0-9-]+\.webp|fonts\/alexandria-(arabic|latin)\.woff2|sounds\/(correct|wrong)\.mp3)$/;
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.json': 'application/json; charset=utf-8',
};

// room = the secret key from the links; without it there is nothing to listen to or send into
const rooms = new Map(); // room -> { clients: Set<{res, topics}>, retained: Map<topic, json> }
const ROOM = /^[\w-]{22}$/, TOPIC = /^[sdupm]$/;
const roomOf = (name) => {
  if (!rooms.has(name)) {
    if (rooms.size > 50) for (const [k, r] of rooms) if (!r.clients.size) rooms.delete(k);
    rooms.set(name, { clients: new Set(), retained: new Map() });
  }
  return rooms.get(name);
};
const write = (c, m, retained) => c.res.write(`data: {"retained":${retained},"m":${m}}\n\n`);

function lanIps() {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal && /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(i.address)) ips.push(i.address);
  return ips;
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
    res.end(JSON.stringify({ urls: lanIps().map((ip) => `http://${ip}:${PORT}/`) }));
    return;
  }

  const asset = ASSET.test(url.pathname);
  const name = asset ? url.pathname.slice(1) : PAGES[url.pathname] || url.pathname.slice(1);
  if (!asset && !FILES.includes(name)) { res.writeHead(404).end('not found'); return; }
  const file = path.join(ROOT, name);
  fs.stat(file, (err, st) => {
    if (err) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)], 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
});

// keep the connections alive through idle phones / routers
setInterval(() => { for (const r of rooms.values()) for (const c of r.clients) c.res.write(': ping\n\n'); }, 10000).unref();

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n  ITEEE CUP IV: offline server is running\n');
  console.log(`  Control panel, on this PC:   http://localhost:${PORT}/var`);
  console.log('  The links for the screen and the sound operator are inside it ("الروابط").');
  console.log('  Keep this window open. Ctrl+C to stop.\n');
});
