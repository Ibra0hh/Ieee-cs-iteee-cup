/* Link between the three sides: control -> audience screen + sound operator.
 *
 * Every message goes out on all available paths at once and duplicates are dropped by id,
 * so the fastest path wins and one dead path does not stop the show:
 *   - same browser (control + screen on one laptop): BroadcastChannel, works with no network
 *   - online (GitHub Pages): three public MQTT brokers; the third is on port 443, for networks that block the other ports
 *   - offline (server.js on the same Wi-Fi): the local relay
 *
 * This repo is public, so nothing in it can act as a password. The control page makes a random key;
 * it travels only in the links it hands out (after #, which is never sent to a server).
 * Online messages are AES-GCM encrypted with it: without the link nobody can read or forge them.
 */
(() => {
  const qs = new URLSearchParams(location.search);
  const LAN = !qs.has('online') && !/github\.io$/.test(location.hostname) && location.protocol !== 'file:';
  // [address, name]: shiftr's open broker wants its published name "public" as user and password
  const BROKERS = [['wss://broker.hivemq.com:8884/mqtt'], ['wss://broker.emqx.io:8084/mqtt'], ['wss://public.cloud.shiftr.io/', 'public']];
  const FRESH_MS = 5000; // a verdict older than this is shown, but not flashed or played
  const enc = new TextEncoder(), dec = new TextDecoder();
  const rid = (n = 9) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  /* ---------- key ---------- */
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  };
  const hashKey = () => (location.hash.match(/k=([\w-]{22})(?:&|$)/) || [])[1];
  function getKey(create) {
    let k = hashKey();
    if (k) {
      store.set('cup_key', k);
      // keep the key off the address bar: this window may be on the projector
      history.replaceState(null, '', location.pathname + location.search);
      return k;
    }
    k = store.get('cup_key');
    if (!k && create) { k = rid(16); store.set('cup_key', k); }
    return k;
  }
  // pasting a new link into a tab that is already open changes only the hash
  addEventListener('hashchange', () => { if (hashKey()) location.reload(); });

  /* ---------- encryption (online only) ---------- */
  async function sealer(key) {
    const h = (s) => crypto.subtle.digest('SHA-256', enc.encode(s));
    const aes = await crypto.subtle.importKey('raw', await h('cup-enc:' + key), 'AES-GCM', false, ['encrypt', 'decrypt']);
    const room = [...new Uint8Array(await h('cup-room:' + key))].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('');
    return {
      room,
      async seal(o) {
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, enc.encode(JSON.stringify(o))));
        const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
        return out;
      },
      async open(b) {
        try { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, aes, b.slice(12)))); } catch { return null; }
      },
    };
  }

  /* ---------- paths: each is { up, send(topic, message, retain) } ---------- */
  function localPath(key, topics, onMsg) {
    const ch = new BroadcastChannel('cup-' + key);
    ch.onmessage = (e) => topics.includes(e.data.topic) && onMsg(e.data.m, false);
    return { up: false, send(topic, m) { ch.postMessage({ topic, m }); } };
  }

  function lanPath(key, topics, onMsg, onChange) {
    const path = {
      up: false,
      send(topic, m, retain) {
        fetch(`/pub?room=${key}&topic=${topic}${retain ? '&retain=1' : ''}`, { method: 'POST', body: JSON.stringify(m), keepalive: topic !== 'p' }).catch(() => {});
      },
    };
    const es = new EventSource(`/events?room=${key}&topics=${topics.join(',')}`);
    es.onopen = () => { path.up = true; onChange(); };
    es.onerror = () => { path.up = false; onChange(); if (es.readyState === 2) setTimeout(() => location.reload(), 3000); };
    es.onmessage = (e) => { const d = JSON.parse(e.data); onMsg(d.m, d.retained); };
    return path;
  }

  // Minimal MQTT 3.1.1 client over WebSocket: connect, subscribe, publish QoS 0, ping.
  function mqttPath([url, name], topics, box, onMsg, onChange) {
    const base = 'iteeecup/' + box.room + '/';
    const str = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
    const pkt = (head, body) => {
      const len = []; let n = body.length;
      do { const d = n % 128; n = Math.floor(n / 128); len.push(n ? d | 128 : d); } while (n);
      const out = new Uint8Array(1 + len.length + body.length);
      out[0] = head; out.set(len, 1); out.set(body, 1 + len.length);
      return out;
    };
    const path = {
      up: false,
      async send(topic, m, retain) {
        if (!path.up) return;
        const data = await box.seal(m);
        if (name && data.length > 65000) return; // it would close the connection
        const t = str(base + topic), body = new Uint8Array(t.length + data.length);
        body.set(t); body.set(data, t.length);
        if (path.up && ws.readyState === 1) ws.send(pkt(retain ? 0x31 : 0x30, body));
      },
    };
    let ws, tick, stale, heard = 0, buf = new Uint8Array(0);
    function packet(head, body, conn) {
      heard = Date.now();
      const type = head >> 4;
      if (type === 2) {
        if (body[1] !== 0) return conn.close();
        conn.send(pkt(0x82, [0, 1, ...topics.flatMap((t) => [...str(base + t), 0])]));
      } else if (type === 9) { path.up = true; onChange(true); }
      else if (type === 3) {
        const tl = (body[0] << 8) | body[1];
        box.open(body.slice(2 + tl)).then((m) => m && onMsg(m, !!(head & 1)));
      }
    }
    function open() {
      const conn = ws = new WebSocket(url, 'mqtt');
      conn.binaryType = 'arraybuffer'; buf = new Uint8Array(0); heard = Date.now();
      let done = false;
      const down = () => { if (done) return; done = true; clearInterval(tick); path.up = false; onChange(false); setTimeout(open, 1000); };
      stale = (ms) => { if (Date.now() - heard > ms) { try { conn.close(); } catch {} down(); return true; } };
      conn.onopen = () => conn.send(pkt(0x10, [...str('MQTT'), 4, name ? 194 : 2, 0, 90, ...str('cup' + rid(9)), ...(name ? [...str(name), ...str(name)] : [])]));
      conn.onmessage = (e) => {
        const add = new Uint8Array(e.data), all = new Uint8Array(buf.length + add.length);
        all.set(buf); all.set(add, buf.length); buf = all;
        for (;;) {
          let i = 1, len = 0, mul = 1, d;
          do { if (i >= buf.length) return; d = buf[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
          if (buf.length < i + len) return;
          const head = buf[0], body = buf.slice(i, i + len); buf = buf.slice(i + len);
          packet(head, body, conn);
        }
      };
      conn.onclose = down;
      // a dropped Wi-Fi leaves the socket "open": if nothing comes back, drop it and reconnect
      tick = setInterval(() => {
        if (stale(15000)) return;
        if (conn.readyState === 1 && path.up) conn.send(pkt(0xc0, []));
      }, 5000);
    }
    open();
    // back from a locked phone or a lost network: do not wait for the timer
    const wake = () => { if (document.visibilityState === 'visible') stale(7000); };
    document.addEventListener('visibilitychange', wake); addEventListener('online', wake); addEventListener('pageshow', wake);
    return path;
  }

  function connect(key, topics, onMsg, onChange) {
    const seen = new Set(), paths = [];
    const receive = (m, retained) => {
      if (!m || !m.i || seen.has(m.i)) return;
      seen.add(m.i); if (seen.size > 400) seen.delete(seen.values().next().value);
      onMsg(m, retained);
    };
    if ('BroadcastChannel' in self) paths.push(localPath(key, topics, receive));
    if (LAN) paths.push(lanPath(key, topics, receive, onChange));
    else sealer(key).then((box) => { for (const u of BROKERS) paths.push(mqttPath(u, topics, box, receive, onChange)); });
    return {
      up: () => paths.some((p) => p.up),
      send(topic, m, retain) { m.i = rid(); seen.add(m.i); for (const p of paths) p.send(topic, m, retain); },
    };
  }

  /* Topics: s = current state (retained), d = control -> others, u = others -> control,
     p = pictures (retained), m = the question with its answer, for the MC and the judge (retained),
     q = the whole list with its answers, for the judge (retained). A picture is sent once, ahead of time; the state only names it, so a verdict stays tiny. */

  // Turn the sound of a side on or off: say it again until its answer shows it did.
  const asker = (net) => {
    const timers = {};
    return (to, mute, done) => {
      clearInterval(timers[to]); let n = 0;
      const go = () => { if (n > 7 || (n && done())) return clearInterval(timers[to]); n++; net.send('d', { t: 'set', to, mute }); };
      timers[to] = setInterval(go, 600); go();
    };
  };

  // Audience screen and sound operator.
  // onState(state, fresh, skew): fresh = this verdict happened just now, skew = control's clock minus ours (ms). onControl(bool): is control alive.
  function listen(role, key, { onState, onPic, onCard, onSet, onCue, onPeer, onList, onControl = () => {}, extra = () => ({}) }) {
    const id = rid(6);
    let v = 0, offset = null, last = 0, alive = false;
    const pong = () => net.send('u', { t: 'pong', role, id, v, ...extra() });
    const net = connect(key, ['s', 'd', ...(onPic ? ['p'] : []), ...(onPeer ? ['u'] : []), ...(onCard ? ['m'] : []), ...(onList ? ['q'] : [])], (m, retained) => {
      if (m.t === 'pic') return onPic(m.id, m.p);
      if (m.t === 'mc') return onCard && onCard(m.c);
      if (m.t === 'list') return onList && onList(m.l);
      if (m.t === 'set' || m.t === 'cue') { if (m.to === role) { if (m.t === 'set') onSet(m.mute); else onCue && onCue(m.type); pong(); } return; }
      if (m.t === 'pong') return onPeer && onPeer(m);
      if (!retained && m.now) { offset = m.now - Date.now(); last = Date.now(); if (!alive) onControl(alive = true); }
      if (m.t === 'ping') return pong(); // carries our v: if it is behind, control sends the state again
      if (m.t !== 'state' || !(m.s.v > v)) return;
      v = m.s.v;
      const at = m.s.verdict && m.s.verdict.at;
      onState(m.s, !!at && offset !== null && Date.now() + offset - at < FRESH_MS, offset || 0);
      if (!retained) pong();
    }, (came) => { if (came !== false && net.up()) net.send('u', { t: 'hello', role, id }); });
    net.send('u', { t: 'hello', role, id });
    setInterval(() => { if (alive && Date.now() - last > 12000) onControl(alive = false); }, 2000);
    return { pong, up: net.up, need: (pic) => net.send('u', { t: 'need', id: pic }), ask: asker(net), cue: (to, type) => net.send('d', { t: 'cue', to, type }), ping: () => net.send('d', { t: 'ping' }), judge: (type, qid, n) => net.send('u', { t: 'judge', type, qid, n }) };
  }

  // Control panel. publish(state) sends it; onPeer({role,id,v,...}) fires for every answer from a side.
  function control(key, { getState, getCard, getList, onJudge, onPeer, onNet, onTakeover, onNeed }) {
    let resentAt = 0;
    const sendState = () => { net.send('s', { t: 'state', s: getState(), now: Date.now() }, true); net.send('m', { t: 'mc', c: getCard() }, true); };
    const ping = () => net.send('d', { t: 'ping', v: getState().v, now: Date.now() });
    const resend = () => { if (Date.now() - resentAt > 400) { resentAt = Date.now(); sendState(); } };
    const sendList = () => net.send('q', { t: 'list', l: getList() }, true);
    const net = connect(key, ['s', 'u'], (m) => {
      if (m.t === 'hello') { resend(); ping(); if (m.role === 'judge') sendList(); }
      else if (m.t === 'judge') onJudge(m);
      else if (m.t === 'pong') { onPeer(m); if (m.v < getState().v) resend(); }
      else if (m.t === 'need') onNeed(m.id);
      else if (m.t === 'state' && m.s.v > getState().v) onTakeover(m.s); // another control device is driving
    }, (came) => { onNet(net.up()); if (came !== false && net.up()) { ping(); sendList(); } });
    ping(); setInterval(ping, 3000);
    return { ask: asker(net), publish: sendState, list: sendList, pic: (id, p) => net.send('p', { t: 'pic', id, p }, true), up: net.up };
  }

  async function keepAwake() { try { await navigator.wakeLock.request('screen'); } catch {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(); });

  // Load the Arabic + Latin glyphs up front so the first question does not wait for a font.
  const fonts = () => document.fonts ? Promise.all([400, 600, 700].map((w) => document.fonts.load(w + ' 20px Slide', 'سؤال Question 123 ؟'))).catch(() => {}) : Promise.resolve();

  self.Cup = { LAN, getKey, newKey: () => { const k = rid(16); store.set('cup_key', k); return k; }, listen, control, store, rid, keepAwake, fonts };
})();
