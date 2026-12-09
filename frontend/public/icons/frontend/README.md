# QR Patrol Frontend

A Progressive Web App (PWA) for security guard patrol management with QR code scanning.

## Features

- **Guard Dashboard**: Real-time patrol tracking and checkpoint scanning
- **Admin Dashboard**: Checkpoint and guard management, reports, and analytics
- **QR Code Scanner**: Built-in camera-based QR scanning
- **Offline Support**: Works offline with PWA capabilities
- **Responsive Design**: Mobile-first design with Tailwind CSS

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Create `.env` file:
   ```bash
   cp .env.example .env
   ```

3. Update the API URL in `.env` if needed:
   ```
   VITE_API_URL=http://localhost:5000/api
   ```

4. Start development server:
   ```bash
   npm run dev
   ```

5. Build for production:
   ```bash
   npm run build
   ```

## PWA Setup

Before deploying, replace the placeholder icons in `public/icons/` with actual PNG icons:
- `icon-192.png` (192x192px)
- `icon-512.png` (512x512px)

## Tech Stack

- **React 18** with TypeScript
- **Vite** for build tooling
- **React Router** for navigation
- **TanStack Query** for data fetching
- **Tailwind CSS** for styling
- **html5-qrcode** for QR scanning
- **Vite PWA Plugin** for offline support

## Demo Credentials

- Admin: `admin` / `admin123`
- Guard: `guard1` / `guard123`

## Project Structure

```
src/
├── api/           # API client and endpoints
├── components/    # Reusable components
├── hooks/         # Custom React hooks
├── pages/         # Page components
│   ├── admin/    # Admin dashboard pages
│   └── guard/    # Guard dashboard pages
└── App.tsx       # Main app component
```
