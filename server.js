// Usage: npm install && node server.js @your_tiktok_username   (you must be LIVE)
const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const { TikTokLiveConnection, WebcastEvent } = require('tiktok-live-connector');

const user = (process.argv[2] || process.env.TIKTOK_USER || '').replace('@', '');
const PORT = process.env.PORT || 3000;
let status = user ? 'connecting to @' + user + '...' : 'no username given (test mode)';

const srv = http.createServer((req, res) => {
  fs.readFile(path.join(__dirname, 'index.html'), (e, d) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(d);
  });
});
const wss = new WebSocketServer({ server: srv });
const send = o => wss.clients.forEach(c => c.readyState === 1 && c.send(JSON.stringify(o)));
const setStatus = s => { status = s; console.log(s); send({ t: 'status', text: s }); };
wss.on('connection', c => c.send(JSON.stringify({ t: 'status', text: status })));

// Field names differ a bit between library versions, so read them defensively.
function who(d) {
  const u = d.user || d;
  const p = u.profilePictureUrl || (u.profilePicture && (u.profilePicture.url || (u.profilePicture.urls || [])[0])) || '';
  return { user: u.nickname || u.uniqueId || 'viewer', pic: p };
}

const RETRY = +process.env.RETRY_MS || 30000;
function start() {
  const conn = new TikTokLiveConnection(user);
  conn.on(WebcastEvent.CHAT, d => send({ t: 'chat', msg: d.comment, ...who(d) }));
  conn.on(WebcastEvent.GIFT, d => {
    if (d.giftType === 1 && !d.repeatEnd) return; // streak still running: count it once at the end
    const g = d.giftDetails || d;
    send({ t: 'gift', gift: g.giftName || 'Gift', value: (g.diamondCount || 1) * (d.repeatCount || 1), ...who(d) });
  });
  let dead = false;
  const retry = why => { if (dead) return; dead = true; setStatus('○ ' + why + ' — retrying'); setTimeout(start, RETRY); };
  conn.on('disconnected', () => retry('disconnected'));
  conn.on('streamEnd', () => retry('stream ended'));
  conn.connect().then(() => setStatus('● LIVE: @' + user)).catch(e => retry('not live yet (' + e.message + ')'));
}
if (user) start();
srv.listen(PORT, () => console.log('Open http://localhost:' + PORT));
