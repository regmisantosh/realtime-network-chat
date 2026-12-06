require('dotenv').config();

const crypto = require('crypto');
const http = require('http');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3700;
const ADMIN_USERNAME = 'admin';
const RESERVED_USERNAMES = new Set(['system']);
const MAX_USERNAME_LENGTH = 30;
const MAX_MESSAGE_LENGTH = 1000;
const RATE_LIMIT_WINDOW_MS = 5000;
const RATE_LIMIT_MAX_MESSAGES = 5;
const ADMIN_AUTH_WINDOW_MS = 60000;
const ADMIN_AUTH_MAX_FAILURES = 5;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Serve static files (including index.html at '/') from the public directory
app.use(express.static(path.join(__dirname, 'public')));

function createSystemMessage(message, kind = 'notice') {
  return {
    type: 'system',
    kind,
    username: 'admin',
    message,
    timestamp: Date.now(),
  };
}

function verifyAdminPassword(candidate) {
  const configured = process.env.ADMIN_PASSWORD;
  if (!configured || typeof candidate !== 'string' || !candidate) {
    return false;
  }
  const expectedHash = crypto.createHash('sha256').update(configured).digest();
  const candidateHash = crypto.createHash('sha256').update(candidate).digest();
  return crypto.timingSafeEqual(expectedHash, candidateHash);
}

function broadcastPresence() {
  const users = [];
  for (const [, clientSocket] of io.sockets.sockets) {
    users.push({
      id: clientSocket.id,
      username: clientSocket.data.username || null,
      isAdmin: Boolean(clientSocket.data.isAdmin),
    });
  }
  io.emit('user_count', users.length);
  io.emit('presence', users);
}

io.on('connection', (socket) => {
  console.log(`User connected (${socket.id})`);
  const messageTimestamps = [];
  const failedAdminAttempts = [];
  socket.data.isAdmin = false;
  socket.data.username = null;

  // Send a welcome message to the newly connected client
  socket.emit(
    'message',
    createSystemMessage(
      'Hey, new member, welcome to the chat, app developed by Santosh Regmi! Messages are realtime and not stored in the database!',
      'announcement'
    )
  );

  // Update online user count and presence list for all clients
  broadcastPresence();

  // Allow clients to sync their display name for the live online list
  socket.on('set_username', (rawName) => {
    if (typeof rawName !== 'string') {
      return;
    }
    const trimmed = rawName.trim();
    if (!trimmed) {
      if (socket.data.username !== null) {
        socket.data.username = null;
        broadcastPresence();
      }
      return;
    }
    if (trimmed.length > MAX_USERNAME_LENGTH) {
      return;
    }
    const normalized = trimmed.toLowerCase();
    if (RESERVED_USERNAMES.has(normalized)) {
      return;
    }
    if (normalized === ADMIN_USERNAME && !socket.data.isAdmin) {
      return;
    }
    if (socket.data.username !== trimmed) {
      socket.data.username = trimmed;
      broadcastPresence();
    }
  });

  // Notify other clients that someone has joined
  socket.broadcast.emit(
    'message',
    createSystemMessage('A new user has joined the chat.', 'notice')
  );

  // Handle incoming messages with validation, admin auth, and rate limiting
  socket.on('send', (data) => {
    if (!data || typeof data !== 'object') {
      socket.emit('chat_error', { message: 'Invalid message payload.' });
      return;
    }

    if (typeof data.username !== 'string' || typeof data.message !== 'string') {
      socket.emit('chat_error', { message: 'Username and message must be text.' });
      return;
    }

    const username = data.username.trim();
    const message = data.message.trim();

    if (!username) {
      socket.emit('chat_error', { message: 'Please enter a username.' });
      return;
    }

    if (username.length > MAX_USERNAME_LENGTH) {
      socket.emit('chat_error', {
        message: `Username must be ${MAX_USERNAME_LENGTH} characters or fewer.`,
      });
      return;
    }

    const normalizedUsername = username.toLowerCase();
    if (RESERVED_USERNAMES.has(normalizedUsername)) {
      socket.emit('chat_error', {
        message: 'That username is reserved. Please choose another name.',
      });
      return;
    }

    if (!message) {
      return;
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      socket.emit('chat_error', {
        message: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
      });
      return;
    }

    const now = Date.now();
    const isAdminAttempt = normalizedUsername === ADMIN_USERNAME;

    if (isAdminAttempt) {
      if (!process.env.ADMIN_PASSWORD) {
        socket.emit('chat_error', {
          message: 'Admin messaging is not configured (set ADMIN_PASSWORD in .env).',
        });
        return;
      }

      if (!socket.data.isAdmin) {
        while (
          failedAdminAttempts.length > 0 &&
          now - failedAdminAttempts[0] > ADMIN_AUTH_WINDOW_MS
        ) {
          failedAdminAttempts.shift();
        }

        if (failedAdminAttempts.length >= ADMIN_AUTH_MAX_FAILURES) {
          socket.emit('chat_error', {
            message: 'Too many failed admin password attempts. Please wait a minute.',
          });
          return;
        }

        if (typeof data.adminPassword !== 'string' || !data.adminPassword) {
          socket.emit('admin_auth_required', {
            message: 'Enter the admin password to send as admin.',
          });
          return;
        }

        if (!verifyAdminPassword(data.adminPassword)) {
          failedAdminAttempts.push(now);
          socket.emit('admin_auth_failed', {
            message: 'Incorrect admin password.',
          });
          return;
        }

        socket.data.isAdmin = true;
        socket.data.username = 'admin';
        socket.emit('admin_authenticated');
        broadcastPresence();
      }
    }

    while (
      messageTimestamps.length > 0 &&
      now - messageTimestamps[0] > RATE_LIMIT_WINDOW_MS
    ) {
      messageTimestamps.shift();
    }

    if (messageTimestamps.length >= RATE_LIMIT_MAX_MESSAGES) {
      socket.emit('chat_error', {
        message: 'You are sending messages too fast. Please wait a moment.',
      });
      return;
    }

    messageTimestamps.push(now);

    if (isAdminAttempt) {
      if (socket.data.username !== 'admin') {
        socket.data.username = 'admin';
        broadcastPresence();
      }
      io.emit('message', createSystemMessage(message, 'announcement'));
      return;
    }

    if (socket.data.username !== username) {
      socket.data.username = username;
      broadcastPresence();
    }

    io.emit('message', {
      type: 'user',
      senderId: socket.id,
      username,
      message,
      timestamp: now,
    });
  });

  socket.on('error', (err) => {
    console.error(`Socket error (${socket.id}):`, err);
  });

  socket.on('disconnect', () => {
    console.log(`User disconnected (${socket.id})`);
    broadcastPresence();
    socket.broadcast.emit(
      'message',
      createSystemMessage('A user has left the chat.', 'notice')
    );
  });
});

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
