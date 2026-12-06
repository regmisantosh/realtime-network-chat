# Realtime Network Chat

A real-time chat application built by Santosh Regmi with Node.js, Express, and Socket.IO that enables instant communication between connected users without storing messages in a database.

## Screenshots

### Desktop

**Light Mode**

![Desktop Light Mode](docs/screenshots/desktop-light.png)

**Dark Mode**

![Desktop Dark Mode](docs/screenshots/desktop-dark.png)

### Mobile

<table>
  <tr>
    <td align="center"><strong>Light Mode</strong></td>
    <td align="center"><strong>Dark Mode</strong></td>
  </tr>
  <tr>
    <td align="center">
      <img src="docs/screenshots/mobile-light.png" alt="Mobile Light Mode" width="320" />
    </td>
    <td align="center">
      <img src="docs/screenshots/mobile-dark.png" alt="Mobile Dark Mode" width="320" />
    </td>
  </tr>
</table>

## Features
- Real-time messaging over WebSockets (Socket.IO v4)
- Live online presence sidebar on desktop with participant badges
- Light and dark themes synced to system preference with manual toggle
- Message grouping, local timestamps, smart auto-scroll, and optional sound alerts
- Password-protected `admin` server announcements via `.env`
- Server-side input validation, rate limiting, and XSS-safe DOM rendering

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
   Copy `.env.example` to `.env` to override the default port (`3700`) and enable password-protected `admin` server announcements:
   ```env
   PORT=3700
   ADMIN_PASSWORD=your-secret-password
   ```
   When `ADMIN_PASSWORD` is set, typing `admin` as your username prompts for the password and broadcasts verified messages as server announcements.

3. **Start the server**
   ```bash
   npm start
   ```

4. Open `http://localhost:3700` in your browser (or open multiple tabs to chat in real time).
