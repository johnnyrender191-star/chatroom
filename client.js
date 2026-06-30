// ── Configuration ─────────────────────────────────────────────
const SERVER_URL = 'https://bright-owl-91.loca.lt';

// ── DOM refs ─────────────────────────────────────────────────
const joinScreen   = document.getElementById('join-screen');
const chatScreen   = document.getElementById('chat-screen');
const nicknameInp  = document.getElementById('nickname-input');
const joinBtn      = document.getElementById('join-btn');
const leaveBtn     = document.getElementById('leave-btn');
const messagesEl   = document.getElementById('messages');
const msgInput     = document.getElementById('message-input');
const sendBtn      = document.getElementById('send-btn');
const emojiBtn     = document.getElementById('emoji-btn');
const emojiPicker  = document.getElementById('emoji-picker');
const onlineCount  = document.getElementById('online-count');
const typingInd    = document.getElementById('typing-indicator');
const qrImage      = document.getElementById('qr-image');
const qrUrl        = document.getElementById('qr-url');

// ── Emoji set ───────────────────────────────────────────────
const EMOJIS = [
  '😀','😂','🤣','😍','🥰','😘','😋','😜',
  '🤔','😅','😢','😤','🥺','😎','🤩','😴',
  '👍','👎','👏','🙌','💪','🤝','✌️','👋',
  '❤️','🧡','💛','💚','💙','💜','🖤','🤍',
  '🔥','⭐','✨','🎉','🎊','🍕','☕','🍺',
  '🐱','🐶','🦊','🐼','🌈','🌻','💐','🎂',
  '💯','✅','❌','⁉️','💤','💩','🙈','🤷',
  '😊','😇','🙃','😌','😏','😓','🫠','🤗',
];

EMOJIS.forEach(emoji => {
  const btn = document.createElement('button');
  btn.textContent = emoji;
  btn.addEventListener('click', () => {
    msgInput.value += emoji;
    msgInput.focus();
    emojiPicker.classList.add('hidden');
  });
  emojiPicker.appendChild(btn);
});

// ── Generate QR code for this page ──────────────────────────
const pageUrl = window.location.href;
qrImage.src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(pageUrl)}`;
qrUrl.textContent = pageUrl;

// ── Socket.IO (with bypass header to skip localtunnel reminder) ─
const socket = io(SERVER_URL, {
  extraHeaders: {
    'Bypass-Tunnel-Reminder': 'true'
  }
});

// ── Join ───────────────────────────────────────────────────
joinBtn.addEventListener('click', doJoin);
nicknameInp.addEventListener('keydown', e => {
  if (e.key === 'Enter') doJoin();
});

function doJoin() {
  const name = nicknameInp.value.trim();
  if (!name) {
    nicknameInp.focus();
    return;
  }
  socket.emit('join', name);
  joinScreen.classList.remove('active');
  chatScreen.classList.add('active');
  msgInput.focus();
}

// ── Leave ──────────────────────────────────────────────────
leaveBtn.addEventListener('click', () => {
  socket.disconnect();
  chatScreen.classList.remove('active');
  joinScreen.classList.add('active');
  nicknameInp.focus();
});

// ── Send message ───────────────────────────────────────────
sendBtn.addEventListener('click', sendMessage);
msgInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') sendMessage();
});

function sendMessage() {
  const text = msgInput.value.trim();
  if (!text) return;
  socket.emit('chat-message', text);
  msgInput.value = '';
  msgInput.focus();
}

// ── Typing indicator ───────────────────────────────────────
let typingTimer = null;
msgInput.addEventListener('input', () => {
  socket.emit('typing', true);
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => {
    socket.emit('typing', false);
  }, 1500);
});

// ── Receive messages ───────────────────────────────────────
socket.on('history', (msgs) => {
  messagesEl.innerHTML = '';
  msgs.forEach(msg => appendMessage(msg));
  scrollToBottom();
});

socket.on('message', (msg) => {
  appendMessage(msg);
  scrollToBottom();
});

function appendMessage(msg) {
  const row = document.createElement('div');

  if (msg.type === 'system') {
    row.className = 'msg-system';
    row.textContent = msg.text;
    messagesEl.appendChild(row);
    return;
  }

  const isMine = msg.socketId === socket.id;
  row.className = `msg-row ${isMine ? 'msg-mine' : 'msg-other'}`;

  if (!isMine) {
    const sender = document.createElement('span');
    sender.className = 'msg-sender';
    sender.textContent = msg.nickname || 'Guest';
    row.appendChild(sender);
  }

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.textContent = msg.text;
  row.appendChild(bubble);

  const time = document.createElement('span');
  time.className = 'msg-time';
  time.textContent = formatTime(msg.timestamp);
  row.appendChild(time);

  messagesEl.appendChild(row);
}

// ── Typing indicator ───────────────────────────────────────
const typingUsers = new Map();

socket.on('user-typing', ({ socketId, nickname, isTyping }) => {
  if (isTyping) {
    typingUsers.set(socketId, nickname);
  } else {
    typingUsers.delete(socketId);
  }
  updateTypingIndicator();
});

function updateTypingIndicator() {
  const names = Array.from(typingUsers.values());
  if (names.length === 0) {
    typingInd.classList.add('hidden');
  } else if (names.length === 1) {
    typingInd.textContent = `${names[0]} is typing…`;
    typingInd.classList.remove('hidden');
  } else if (names.length === 2) {
    typingInd.textContent = `${names[0]} and ${names[1]} are typing…`;
    typingInd.classList.remove('hidden');
  } else {
    typingInd.textContent = `${names[0]} and ${names.length - 1} others are typing…`;
    typingInd.classList.remove('hidden');
  }
}

// ── Online users ───────────────────────────────────────────
socket.on('online-users', (users) => {
  onlineCount.textContent = `${users.length} online`;
});

// ── Helpers ────────────────────────────────────────────────
function scrollToBottom() {
  const container = document.getElementById('messages-container');
  requestAnimationFrame(() => {
    container.scrollTop = container.scrollHeight;
  });
}

function formatTime(iso) {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// ── Close emoji picker on outside click ────────────────────
document.addEventListener('click', (e) => {
  if (!emojiPicker.contains(e.target) && e.target !== emojiBtn) {
    emojiPicker.classList.add('hidden');
  }
});

emojiBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  emojiPicker.classList.toggle('hidden');
});
