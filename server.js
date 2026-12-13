'use strict';
/*
 * Cheesy Chess multiplayer server — Node built-ins only, no dependencies.
 *
 *   node server.js          (PORT=8080 by default)
 *
 * Serves the game files over HTTP and relays moves between two players
 * in a room over WebSocket. Share the room code with your opponent:
 * Player 1 (host) is White, Player 2 (guest) is Black.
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

/* Rooms: code -> { host: socket|null, guest: socket|null } */
const rooms = new Map();
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function newRoomCode() {
  for (;;) {
    let code = '';
    for (let i = 0; i < 4; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
}

function handleMessage(client, text) {
  let msg;
  try { msg = JSON.parse(text); } catch (e) { return; }

  if (msg.type === 'create') {
    const code = newRoomCode();
    rooms.set(code, { host: client.socket, guest: null });
    client.room = code;
    client.color = 'w';
    sendJson(client.socket, { type: 'created', code, color: 'w' });
  } else if (msg.type === 'join') {
    const code = String(msg.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      sendJson(client.socket, { type: 'error', message: 'Room "' + code + '" not found. Check the code and try again.' });
      return;
    }
    if (room.guest) {
      sendJson(client.socket, { type: 'error', message: 'Room "' + code + '" is already full.' });
      return;
    }
    room.guest = client.socket;
    client.room = code;
    client.color = 'b';
    sendJson(client.socket, { type: 'start', code, color: 'b' });
    sendJson(room.host, { type: 'start', code, color: 'w' });
  } else if (msg.type === 'move') {
    const room = client.room && rooms.get(client.room);
    if (!room) return;
    const peer = client.color === 'w' ? room.guest : room.host;
    if (peer) sendJson(peer, { type: 'move', move: msg.move });
  }
}

function cleanup(client) {
  if (!client.room) return;
  const room = rooms.get(client.room);
  if (!room) return;
  const peer = client.color === 'w' ? room.guest : room.host;
  if (peer && !peer.destroyed) sendJson(peer, { type: 'peer-left' });
  rooms.delete(client.room);
  client.room = null;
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

  const client = { socket, room: null, color: null };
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
        console.log('  Network: http://' + iface.address + ':' + PORT + '  (share this link + your room code)');
      }
    }
  }
  console.log('Share the page link, then in the game choose Online Multiplayer -> Create Room and give your friend the 4-letter code.');
});
