# QR Floor Patrol System - Quick Start Guide

## Prerequisites
- Python 3.10+
- Node.js 18+
- Windows 10 (or any OS with Git Bash)

## Installation & Setup

### 1. Backend Setup

```bash
# Navigate to project root
cd G:\qrpatrolling

# Create virtual environment
cd backend
python -m venv .venv
.venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Initialize database
flask db upgrade

# Seed demo data
python seed.py
```

### 2. Frontend Setup

```bash
# Navigate to frontend directory
cd ../frontend

# Install dependencies (already done)
npm install

# Create environment file
copy .env.example .env
```

## Running the Application

**Open TWO terminal windows:**

### Terminal 1 - Backend (Port 5000)
```bash
cd G:\qrpatrolling\backend
.venv\Scripts\activate
python run.py
```

### Terminal 2 - Frontend (Port 5173)
```bash
cd G:\qrpatrolling\frontend
npm run dev
```

## Access the Application

Open your browser and navigate to: **http://localhost:5173**

## Demo Credentials

### Admin Account
- **Email:** admin@demo.com
- **Password:** Admin1234!

### Guard Accounts
- **Email:** guard1@demo.com to guard6@demo.com
- **Password:** Guard1234!

### New Guard Registration
1. Visit http://localhost:5173/register
2. Fill in the registration form
3. Account will be "pending" status
4. Login as admin and approve at http://localhost:5173/admin/guards/approval
5. Guard can now login

## Features Implemented

### Guard App
- ✅ Login/Signup with approval workflow
- ✅ QR code scanning interface
- ✅ Real-time patrol round tracking
- ✅ Checkpoint progress display
- ✅ Patrol history

### Admin Dashboard
- ✅ Main dashboard with statistics
- ✅ Checkpoint management (CRUD, QR generation)
- ✅ Guard management (approve/reject/activate)
- ✅ Guard approval page for pending registrations
- ✅ Reports with date filtering and CSV export
- ✅ Live round monitoring

## Troubleshooting

### Backend won't start
- Make sure virtual environment is activated
- Check if port 5000 is already in use
- Verify database was initialized: `flask db upgrade`

### Frontend won't start
- Make sure dependencies are installed: `npm install`
- Check if port 5173 is already in use
- Clear node_modules and reinstall if needed

### Login fails
- Verify backend is running on port 5000
- Check browser console for errors
- Ensure you're using email (not username) to login
- Try the demo credentials exactly as shown

### Database issues
- Delete `backend/instance/patrol.db`
- Run `flask db upgrade` again
- Run `python seed.py` to reseed

## Project Structure

```
G:\qrpatrolling\
├── backend/              # Flask API
│   ├── app/             # Application code
│   ├── migrations/      # Database migrations
│   ├── instance/        # SQLite database
│   ├── seed.py          # Database seeding script
│   └── run.py           # Entry point
├── frontend/            # React PWA
│   ├── src/            # Source code
│   ├── public/         # Static assets
│   └── index.html      # Entry HTML
└── floor-patrol-map.html # Original demo
```

## Next Steps

1. Start backend and frontend servers
2. Login as admin: admin@demo.com / Admin1234!
3. Explore admin dashboard and checkpoint management
4. Test guard registration flow
5. Approve a new guard and test login
6. Try QR code scanning (use test QR codes from checkpoints page)

## Support

For issues or questions, refer to:
- Backend API: http://localhost:5000/api
- Frontend: http://localhost:5173
- Original plan document for full feature list
