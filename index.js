require('dotenv').config();

const http = require('http');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3700;
const MAX_USERNAME_LENGTH = 30;
const MAX_MESSAGE_LENGTH = 1000;
const RATE_LIMIT_WINDOW_MS = 5000;
const RATE_LIMIT_MAX_MESSAGES = 5;
const RESERVED_USERNAMES = new Set(['sanadmin', 'system', 'admin']);

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Serve static files (including index.html at '/') from the public directory
app.use(express.static(path.join(__dirname, 'public')));

function createSystemMessage(message) {
  return {
    type: 'system',
    username: 'Sanadmin',
    message,
    timestamp: Date.now(),
  };
}

io.on('connection', (socket) => {
  console.log(`User connected (${socket.id})`);
  const messageTimestamps = [];

  // Send a welcome message to the newly connected client
  socket.emit(
    'message',
    createSystemMessage(
      'Hey, new member, welcome to the chat, app developed by Santosh Regmi! Messages are realtime and not stored in the database!'
    )
  );

  // Notify other clients that someone has joined
  socket.broadcast.emit(
    'message',
    createSystemMessage('A new user has joined the chat.')
  );

  // Handle incoming messages with validation and rate limiting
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

    if (RESERVED_USERNAMES.has(username.toLowerCase())) {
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
    socket.broadcast.emit(
      'message',
      createSystemMessage('A user has left the chat.')
    );
  });
});

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
