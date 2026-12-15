'use strict';
/*
 * Cheesy Chess multiplayer server — Node built-ins only, no dependencies.
 *
 *   node server.js          (PORT=8080 by default)
 *
 * Serves the game files over HTTP and runs automatic matchmaking over
 * WebSocket: press "Play Online" and two waiting players are paired
 * (White/Black assigned randomly) and moves are relayed within their
 * match. Any number of matches can run at the same time.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PORT = parseInt(process.env.PORT, 10) || 8080;
const ROOT = __dirname;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json'
};

/* ---------------- feedback & piece ideas ----------------
   Entries are kept in feedback.json next to this file (created on the first
   submission) and served at /api/feedback so every player on this server can
   read what others think and see suggested chess pieces.
   Entry shape: { id, name, type: 'feedback'|'idea'|'bug', message, rating, ts } */
const FEEDBACK_FILE = path.join(ROOT, 'feedback.json');
const FEEDBACK_TYPES = ['feedback', 'idea', 'bug'];
let feedbackEntries = [];
try {
  const parsed = JSON.parse(fs.readFileSync(FEEDBACK_FILE, 'utf8'));
  if (Array.isArray(parsed)) feedbackEntries = parsed;
} catch (e) { /* no feedback file yet — start empty */ }

function saveFeedback() {
  fs.writeFile(FEEDBACK_FILE, JSON.stringify(feedbackEntries, null, 2), (err) => {
    if (err) console.error('Could not save feedback:', err.message);
  });
}

function handleFeedback(req, res) {
  const sendJson = (status, obj) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(obj));
  };
  if (req.method === 'GET') {
    sendJson(200, { feedback: feedbackEntries });
    return;
  }
  if (req.method !== 'POST') { sendJson(405, { error: 'Method not allowed' }); return; }
  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > 16384) req.destroy(); // reject oversized submissions
  });
  req.on('end', () => {
    let data;
    try { data = JSON.parse(body || '{}'); } catch (e) { sendJson(400, { error: 'Invalid JSON' }); return; }
    const message = typeof data.message === 'string' ? data.message.trim().slice(0, 1000) : '';
    if (!message) { sendJson(400, { error: 'Message is required' }); return; }
    let rating = parseInt(data.rating, 10);
    if (!Number.isFinite(rating)) rating = 0;
    rating = Math.max(0, Math.min(5, rating));
    const entry = {
      id: Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex'),
      name: (typeof data.name === 'string' && data.name.trim())
        ? data.name.trim().slice(0, 40) : 'Anonymous',
      type: FEEDBACK_TYPES.includes(data.type) ? data.type : 'feedback',
      message,
      rating,
      ts: Date.now()
    };
    feedbackEntries.unshift(entry); // newest first
    if (feedbackEntries.length > 500) feedbackEntries.length = 500;
    saveFeedback();
    sendJson(201, { ok: true, entry });
  });
}

/* ---------------- static file server ---------------- */
const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  if (urlPath === '/api/feedback') { handleFeedback(req, res); return; }
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(ROOT, urlPath);
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
});

/* ---------------- WebSocket (minimal, built-ins only) ---------------- */
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function acceptKey(key) {
  return crypto.createHash('sha1').update(key + GUID).digest('base64');
}

function encodeFrame(payload, opcode) {
  const data = Buffer.from(payload, 'utf8');
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode; header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode; header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, data]);
}

function sendJson(socket, obj) {
  if (!socket.destroyed && socket.writable) {
    socket.write(encodeFrame(JSON.stringify(obj), 0x1));
  }
}

/* ---------------- Matchmaking ----------------
   Waiting players sit in a FIFO queue. As soon as two live players are
   queued they are paired into a match with randomly assigned colors and
   each is sent { type: 'match-found', color }. Matches are keyed
   internally by a numeric id that is never sent to clients, and any
   number of matches can run at the same time.
   Each client is in exactly one state: 'idle' | 'queue' | 'matched'. */
const matchQueue = [];     // clients with state 'queue', oldest first
const matches = new Map(); // matchId -> { white: client, black: client }
let nextMatchId = 1;

function removeFromQueue(client) {
  const i = matchQueue.indexOf(client);
  if (i >= 0) matchQueue.splice(i, 1);
}

function isLive(client) {
  return !!(client && client.socket && !client.socket.destroyed && client.socket.writable);
}

function tryMatchmaking() {
  while (matchQueue.length >= 2) {
    const a = matchQueue[0], b = matchQueue[1];
    if (!isLive(a)) { matchQueue.shift(); a.state = 'idle'; continue; }
    if (!isLive(b)) { matchQueue.splice(1, 1); b.state = 'idle'; continue; }
    matchQueue.splice(0, 2);
    const white = Math.random() < 0.5 ? a : b;
    const black = white === a ? b : a;
    const match = { id: nextMatchId++, white, black };
    matches.set(match.id, match);
    white.match = match; white.color = 'w'; white.state = 'matched';
    black.match = match; black.color = 'b'; black.state = 'matched';
    sendJson(white.socket, { type: 'match-found', color: 'w' });
    sendJson(black.socket, { type: 'match-found', color: 'b' });
  }
}

/* Ends client's match (if any) and notifies the opponent. Both players
   return to 'idle', so either can queue again right away. */
function dissolveMatch(client) {
  const match = client.match;
  if (!match) return;
  matches.delete(match.id);
  const peer = match.white === client ? match.black : match.white;
  for (const c of [match.white, match.black]) {
    c.match = null; c.color = null; c.state = 'idle';
  }
  if (peer && isLive(peer)) sendJson(peer.socket, { type: 'opponent-left' });
}

function handleMessage(client, text) {
  let msg;
  try { msg = JSON.parse(text); } catch (e) { return; }

  if (msg.type === 'find-match' || msg.type === 'queue') {
    if (client.state === 'matched') return; // already in a game
    if (client.state !== 'queue') {
      client.state = 'queue';
      matchQueue.push(client);
    }
    sendJson(client.socket, { type: 'searching' });
    tryMatchmaking();
  } else if (msg.type === 'cancel-matchmaking') {
    if (client.state !== 'queue') return;
    removeFromQueue(client);
    client.state = 'idle';
    sendJson(client.socket, { type: 'matchmaking-cancelled' });
  } else if (msg.type === 'leave') {
    // Leaving voluntarily (match or queue): the opponent, if any, is told.
    removeFromQueue(client);
    const wasMatched = client.state === 'matched';
    client.state = 'idle';
    if (wasMatched) dissolveMatch(client);
  } else if (msg.type === 'move') {
    const match = client.match;
    if (!match || client.state !== 'matched') return;
    const peer = match.white === client ? match.black : match.white;
    if (peer && isLive(peer)) sendJson(peer.socket, { type: 'move', move: msg.move });
  }
  // Unknown types are ignored.
}

function cleanup(client) {
  if (client.cleaned) return;
  client.cleaned = true;
  removeFromQueue(client);
  if (client.state === 'matched') dissolveMatch(client);
  client.state = 'idle';
  client.match = null;
  client.color = null;
}

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) { socket.destroy(); return; }
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    'Sec-WebSocket-Accept: ' + acceptKey(key) + '\r\n\r\n'
  );

  const client = { socket, state: 'idle', color: null, match: null, cleaned: false };
  let buffer = Buffer.alloc(0);
  let fragments = [];

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (buffer.length < 2) return;
      const fin = (buffer[0] & 0x80) !== 0;
      const opcode = buffer[0] & 0x0f;
      const masked = (buffer[1] & 0x80) !== 0;
      let len = buffer[1] & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buffer.length < offset + 2) return;
        len = buffer.readUInt16BE(offset); offset += 2;
      } else if (len === 127) {
        if (buffer.length < offset + 8) return;
        len = Number(buffer.readBigUInt64BE(offset)); offset += 8;
      }
      let maskKey = null;
      if (masked) {
        if (buffer.length < offset + 4) return;
        maskKey = buffer.slice(offset, offset + 4); offset += 4;
      }
      if (buffer.length < offset + len) return;
      let payload = buffer.slice(offset, offset + len);
      buffer = buffer.slice(offset + len);
      if (masked) {
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i % 4];
      }

      if (opcode === 0x8) { // close
        try { socket.write(encodeFrame('', 0x8)); } catch (e) { /* ignore */ }
        socket.end();
        cleanup(client);
        return;
      } else if (opcode === 0x9) { // ping -> pong
        if (socket.writable) socket.write(encodeFrame(payload.toString('utf8'), 0xa));
      } else if (opcode === 0x1 || opcode === 0x0) { // text / continuation
        fragments.push(payload);
        if (fin) {
          handleMessage(client, Buffer.concat(fragments).toString('utf8'));
          fragments = [];
        }
      }
      // binary frames ignored
    }
  });

  socket.on('close', () => cleanup(client));
  socket.on('error', () => cleanup(client));
});

server.listen(PORT, () => {
  console.log('Cheesy Chess multiplayer server running:');
  console.log('  Local:   http://localhost:' + PORT);
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const iface of ifaces || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        console.log('  Network: http://' + iface.address + ':' + PORT);
      }
    }
  }
  console.log('Share the page link, then in the game choose Online Multiplayer -> Play Online to be matched automatically.');
});
