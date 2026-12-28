// VAR <-> Sound operator signal relay. Zero dependencies: `node server.js`
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 5050;
const ROOT = __dirname;
const clients = new Set(); // { res, role }
let seq = 0;
let last = null; // last signal, replayed to nobody — only kept for the log

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
};

function send(client, event, data) {
  client.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function presence() {
  const count = { var: 0, sound: 0 };
  for (const c of clients) if (count[c.role] !== undefined) count[c.role]++;
  for (const c of clients) send(c, 'presence', count);
}

function findSound(name) {
  for (const ext of ['.mp3', '.wav', '.ogg', '.m4a']) {
    const p = path.join(ROOT, 'sounds', name + ext);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');

  if (url.pathname === '/events') {
    const role = url.searchParams.get('role') === 'var' ? 'var' : 'sound';
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write('retry: 1000\n\n');
    const client = { res, role };
    clients.add(client);
    presence();
    req.on('close', () => {
      clients.delete(client);
      presence();
    });
    return;
  }

  if (url.pathname === '/signal' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > 1000) req.destroy();
    });
    req.on('end', () => {
      let type;
      try {
        type = JSON.parse(body).type;
      } catch {}
      if (!['correct', 'wrong', 'clear'].includes(type)) {
        res.writeHead(400).end();
        return;
      }
      last = { type, id: ++seq, at: Date.now() };
      let delivered = 0;
      for (const c of clients) {
        send(c, 'signal', last);
        if (c.role === 'sound') delivered++;
      }
      console.log(`${new Date().toLocaleTimeString('en-GB')}  ${type.padEnd(7)} -> ${delivered} sound screen(s)`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, delivered, id: last.id }));
    });
    return;
  }

  // /sounds/correct or /sounds/wrong -> custom file if the user dropped one in sounds/
  const m = url.pathname.match(/^\/sounds\/(correct|wrong)(?:\.mp3)?$/);
  if (m) {
    const p = findSound(m[1]);
    if (!p) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)], 'Cache-Control': 'no-cache' });
    fs.createReadStream(p).pipe(res);
    return;
  }

  if (['/', '/var', '/sound', '/index.html', '/var.html', '/sound.html'].includes(url.pathname)) {
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
    fs.createReadStream(path.join(ROOT, 'index.html')).pipe(res);
    return;
  }

  res.writeHead(404).end('not found');
});

// keep SSE connections alive through idle phones / routers
setInterval(() => {
  for (const c of clients) c.res.write(': ping\n\n');
}, 15000);

server.listen(PORT, '0.0.0.0', () => {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) ips.push(i.address);
  console.log('\n  VAR / Sound signal server is running\n');
  console.log(`  This PC:   http://localhost:${PORT}`);
  for (const ip of ips) console.log(`  Phones:    http://${ip}:${PORT}`);
  console.log('\n  VAR opens   /var     Sound operator opens   /sound');
  console.log('  Keep this window open. Ctrl+C to stop.\n');
});
