# QR Floor Patrol System

A comprehensive security guard patrol management system with QR code checkpoint scanning, built with Flask (Python) backend and React (TypeScript) frontend PWA.

## 🚀 Features

### Guard App
- 📱 Progressive Web App (PWA) - installable on mobile devices
- 📷 QR code scanning with camera
- 🎯 Real-time patrol round tracking
- 📍 Checkpoint progress monitoring
- 📋 Patrol history
- 🔐 Secure authentication with JWT

### Admin Dashboard
- 📊 Real-time statistics and monitoring
- 🗺️ Checkpoint management (CRUD operations)
- 👥 Guard management and approval workflow
- 📈 Reports with date filtering and CSV export
- ⚙️ Roster management
- 🔔 Notification system

## 📋 Prerequisites

- Python 3.10 or higher
- Node.js 18 or higher
- Git (for version control)

## 🛠️ Installation

### 1. Clone the Repository

```bash
git clone <your-repo-url>
cd qrpatrolling
```

## 📁 Project Structure

```
qrpatrolling/
├── backend/                    # Flask API Backend
│   ├── app/
│   │   ├── models/            # Database models
│   │   ├── auth/              # Authentication routes
│   │   ├── rounds/            # Patrol round logic
│   │   ├── admin/             # Admin endpoints
│   │   └── notifications/     # Notification system
│   ├── migrations/            # Database migrations
│   ├── tests/                 # Backend tests
│   ├── seed.py               # Database seeding script
│   └── run.py                # Entry point
│
├── frontend/                  # React PWA Frontend
│   ├── src/
│   │   ├── api/              # API client and hooks
│   │   ├── components/       # Reusable components
│   │   ├── hooks/            # Custom React hooks
│   │   ├── pages/
│   │   │   ├── admin/        # Admin dashboard pages
│   │   │   └── guard/        # Guard app pages
│   │   ├── App.tsx           # Main app component
│   │   └── main.tsx          # Entry point
│   ├── public/               # Static assets
│   └── index.html
│
├── .gitignore
├── README.md
├── QUICKSTART.md
└── TROUBLESHOOTING.md
```

### 2. Backend Setup

```bash
# Navigate to backend
cd backend

# Create virtual environment
python -m venv .venv

# Activate virtual environment
# Windows:
.venv\Scripts\activate
# Linux/Mac:
source .venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Initialize database
flask db upgrade

# Seed demo data
python seed.py
```

### 3. Frontend Setup

```bash
# Navigate to frontend
cd ../frontend

# Install dependencies
npm install

# Create environment file
copy .env.example .env
```

## 🏃 Running the Application

### Start Backend Server (Terminal 1)

```bash
cd backend
.venv\Scripts\activate  # Windows
# source .venv/bin/activate  # Linux/Mac
python run.py
```

Backend will run on: **http://localhost:5000**

### Start Frontend Server (Terminal 2)

```bash
cd frontend
npm run dev
```

Frontend will run on: **http://localhost:5173** or **http://localhost:5174**

## 🔐 Demo Credentials

### Admin Account
- **Email:** admin@demo.com
- **Password:** Admin1234!

### Guard Accounts
- **Email:** guard1@demo.com to guard6@demo.com
- **Password:** Guard1234!

### Register New Guards
1. Go to `/register`
2. Fill in registration form
3. Admin must approve at `/admin/guards/approval`
4. Guard can then login

## Features

### Guard Features
- Real-time patrol dashboard
- QR code scanning for checkpoints
- GPS location tracking
- Offline support (PWA)
- Patrol history

### Admin Features
- Checkpoint management
- Guard management
- Patrol reports and analytics
- Real-time monitoring
- Audit logs

## Technology Stack

### Backend
- Flask (Python web framework)
- SQLAlchemy (ORM)
- Flask-JWT-Extended (Authentication)
- APScheduler (Background jobs)
- SQLite/PostgreSQL (Database)

### Frontend
- React 18 with TypeScript
- Vite (Build tool)
- Tailwind CSS (Styling)
- TanStack Query (Data fetching)
- html5-qrcode (QR scanning)
- Vite PWA Plugin (Offline support)

## API Documentation

The backend API runs on `http://localhost:5000/api`

Main endpoints:
- `POST /api/auth/login` - User authentication
- `GET /api/rounds/current` - Get current patrol round
- `POST /api/rounds/start` - Start new patrol round
- `POST /api/rounds/{id}/scan` - Scan checkpoint
- `GET /api/checkpoints` - List checkpoints
- `GET /api/admin/guards` - List guards (admin only)

## PWA Installation

The frontend is a Progressive Web App that can be installed on mobile devices:

1. Open the app in a mobile browser
2. Tap "Add to Home Screen" when prompted
3. The app will work offline after installation

**Note:** Before deploying, replace placeholder icons in `frontend/public/icons/` with actual 192x192 and 512x512 PNG icons.

## Development

### Running Tests
```bash
# Backend tests
cd backend
pytest

# Frontend tests (if configured)
cd frontend
npm test
```

### Building for Production
```bash
# Frontend production build
cd frontend
npm run build
```

## License

MIT
