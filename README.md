# Realtime Network Chat

A real-time chat application built by Santosh Regmi with Node.js, Express, and Socket.IO that enables instant communication between connected users without storing messages in a database.

## Features
- Real-time messaging over WebSockets (Socket.IO v4)
- User join/leave notifications and live connection status
- Server-side input validation, reserved username protection, and rate limiting
- XSS-safe message rendering and responsive UI

## Technologies
- Node.js / Express
- Socket.IO
- HTML / CSS / JavaScript

## Getting Started

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment (optional)**
   Create a `.env` file in the project root to override the default port (`3700`):
   ```env
   PORT=3700
   ```

3. **Start the server**
   ```bash
   npm start
   ```

4. Open `http://localhost:3700` in your browser (or open multiple tabs to chat in real time).
