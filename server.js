const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

app.use(express.static(path.join(__dirname, 'public')));

// In-memory message store (last 200 messages)
const messages = [];
const MAX_MESSAGES = 200;
// Track online users
const onlineUsers = new Map(); // socket.id -> { nickname, joinedAt }

// ── Routes ──────────────────────────────────────────────────────────

// Serve the main chat page
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Generate QR code as a data URL
app.get('/qrcode', async (req, res) => {
  try {
    // Auto-detect the public URL: env var > Render's env > request headers
    const publicUrl = process.env.PUBLIC_URL
      || (process.env.RENDER_EXTERNAL_HOSTNAME && `https://${process.env.RENDER_EXTERNAL_HOSTNAME}/`);
    const protocol = req.headers['x-forwarded-proto'] || req.protocol;
    const host = req.headers['x-forwarded-host'] || req.get('host');
    const joinUrl = publicUrl || `${protocol}://${host}/`;

    const qrDataUrl = await QRCode.toDataURL(joinUrl, {
      width: 400,
      margin: 2,
      color: { dark: '#1a1a2e', light: '#ffffff' },
    });
    res.json({ qrDataUrl, joinUrl });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

// ── Socket.IO ───────────────────────────────────────────────────────

io.on('connection', (socket) => {
  console.log(`User connected: ${socket.id}`);

  // Send existing message history to the new user
  socket.emit('history', messages.slice(-50));

  // Send current online users
  socket.emit('online-users', Array.from(onlineUsers.values()));

  // Handle user joining with a nickname
  socket.on('join', (nickname) => {
    const trimmed = nickname.trim().slice(0, 24) || 'Guest';
    const user = {
      id: socket.id,
      nickname: trimmed,
      joinedAt: new Date().toISOString(),
    };
    onlineUsers.set(socket.id, user);

    // Broadcast join announcement
    const joinMsg = {
      id: generateId(),
      type: 'system',
      text: `${trimmed} joined the room 👋`,
      timestamp: new Date().toISOString(),
    };
    messages.push(joinMsg);
    if (messages.length > MAX_MESSAGES) messages.shift();

    io.emit('message', joinMsg);
    io.emit('online-users', Array.from(onlineUsers.values()));

    console.log(`${trimmed} joined (${onlineUsers.size} online)`);
  });

  // Handle chat messages
  socket.on('chat-message', (text) => {
    const user = onlineUsers.get(socket.id);
    if (!user || !text || !text.trim()) return;

    const msg = {
      id: generateId(),
      type: 'chat',
      nickname: user.nickname,
      text: text.trim().slice(0, 1000),
      timestamp: new Date().toISOString(),
      socketId: socket.id,
    };
    messages.push(msg);
    if (messages.length > MAX_MESSAGES) messages.shift();

    io.emit('message', msg);
  });

  // Handle typing indicator
  socket.on('typing', (isTyping) => {
    const user = onlineUsers.get(socket.id);
    if (!user) return;
    socket.broadcast.emit('user-typing', {
      socketId: socket.id,
      nickname: user.nickname,
      isTyping,
    });
  });

  // Handle disconnection
  socket.on('disconnect', () => {
    const user = onlineUsers.get(socket.id);
    if (user) {
      const leaveMsg = {
        id: generateId(),
        type: 'system',
        text: `${user.nickname} left the room`,
        timestamp: new Date().toISOString(),
      };
      messages.push(leaveMsg);
      if (messages.length > MAX_MESSAGES) messages.shift();

      onlineUsers.delete(socket.id);
      io.emit('message', leaveMsg);
      io.emit('online-users', Array.from(onlineUsers.values()));
      console.log(`${user.nickname} left (${onlineUsers.size} online)`);
    }
  });
});

// ── Helpers ─────────────────────────────────────────────────────────

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// ── Start ───────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('');
  console.log('  ╔══════════════════════════════════════╗');
  console.log('  ║     💬  Chat Room is Live!          ║');
  console.log(`  ║     http://localhost:${PORT}             ║`);
  console.log('  ║     Scan the QR code to join        ║');
  console.log('  ╚══════════════════════════════════════╝');
  console.log('');
});
