const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// Direct room join via URL: /room/:roomId
app.get('/room/:roomId', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// In-memory chat rooms
const rooms = new Map();

// Bullet symbols assigned per user in each room
const bullets = ['○', '●', '◎', '◇', '◆', '□', '■', '△', '▲', '▽', '▼', '☆', '★', '◈', '▣'];

function createRoom(name) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const room = {
    id,
    name,
    messages: [],
    createdAt: new Date().toISOString(),
    users: new Set(),
    userBullets: new Map(),
    nextBulletIdx: 0,
  };
  rooms.set(id, room);
  return room;
}

function getBullet(room, socketId) {
  if (!room.userBullets.has(socketId)) {
    room.userBullets.set(socketId, bullets[room.nextBulletIdx % bullets.length]);
    room.nextBulletIdx++;
  }
  return room.userBullets.get(socketId);
}

io.on('connection', (socket) => {

  socket.on('create-room', (name, callback) => {
    const room = createRoom(name || '새 프레젠테이션.pptx');
    if (typeof callback === 'function') callback(room.id);
  });

  socket.on('join-room', (roomId) => {
    const room = rooms.get(roomId);
    if (!room) return;

    for (const [id, r] of rooms) {
      if (r.users.has(socket.id)) {
        r.users.delete(socket.id);
        socket.leave(id);
      }
    }

    room.users.add(socket.id);
    socket.join(roomId);
    socket.emit('room-joined', {
      id: room.id,
      name: room.name,
      messages: room.messages,
    });
    io.to(roomId).emit('user-count', room.users.size);
  });

  socket.on('send-message', ({ roomId, text }) => {
    const room = rooms.get(roomId);
    if (!room || !text.trim()) return;

    const message = {
      id: Date.now().toString(36),
      text: text.trim(),
      timestamp: new Date().toISOString(),
      bullet: getBullet(room, socket.id),
    };

    room.messages.push(message);
    io.to(roomId).emit('new-message', message);
  });

  socket.on('leave-room', () => {
    for (const [id, r] of rooms) {
      if (r.users.has(socket.id)) {
        r.users.delete(socket.id);
        socket.leave(id);
        io.to(id).emit('user-count', r.users.size);
      }
    }
  });

  socket.on('disconnect', () => {
    for (const [id, r] of rooms) {
      if (r.users.has(socket.id)) {
        r.users.delete(socket.id);
        io.to(id).emit('user-count', r.users.size);
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
