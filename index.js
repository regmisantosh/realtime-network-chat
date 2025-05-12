const express = require('express');
const app = express();
const path = require('path');
const PORT = process.env.PORT || 3700;
const dotenv = require('dotenv')

dotenv.config()

// Serve static files from the public directory
app.use(express.static(path.join(__dirname, 'public')));

// Serve the index page
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start the server
const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

// Socket.io setup directly with the Express instance
const io = require('socket.io')(server);

// Socket.io connection handling
io.on('connection', (socket) => {
  console.log('A user connected');
  
  // Send a welcome message to the client
  socket.emit('message', { 
    message: 'Hey, new member, welcome to the chat, app developed by Santosh Regmi! Messages are realtime and not stored in the database!', 
    username: "Sanadmin" 
  });
  
  // Notify all clients that someone has joined
  socket.broadcast.emit('message', { 
    message: 'A new user has joined the chat.', 
    username: "Sanadmin" 
  });

  // Handle incoming messages
  socket.on('send', (data) => {
    // Broadcast the message to all clients
    io.emit('message', data);
  });
  
  // Handle disconnections
  socket.on('disconnect', () => {
    console.log('User disconnected');
    socket.broadcast.emit('message', { 
      message: 'A user has left the chat.', 
      username: "Sanadmin" 
    });
  });
});