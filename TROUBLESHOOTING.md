# Login Troubleshooting Guide

## If login keeps failing, try these steps:

### Step 1: Clear Browser Cache
1. Open DevTools (F12)
2. Go to Application tab
3. Click "Clear storage" on the left
4. Check all boxes
5. Click "Clear site data"
6. Refresh page (Ctrl+F5)

### Step 2: Verify Backend is Running
```bash
curl http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"admin@demo.com\",\"password\":\"Admin1234!\"}"
```

Should return JSON with `access_token` and `user` object.

### Step 3: Check Browser Console
1. Open DevTools (F12)
2. Go to Console tab
3. Try to login
4. Look for red errors
5. Check Network tab for the actual request/response

### Step 4: Test Login Directly in Console
1. Open DevTools (F12)
2. Go to Console tab
3. Copy and paste from TEST_LOGIN.js
4. If this works, it's a frontend code issue

### Step 5: Restart Both Servers

**Terminal 1 - Backend:**
```bash
# Stop current server (Ctrl+C)
cd G:\qrpatrolling\backend
.venv\Scripts\activate
python run.py
```

**Terminal 2 - Frontend:**
```bash
# Stop current server (Ctrl+C)
cd G:\qrpatrolling\frontend
npm run dev
```

### Step 6: Hard Refresh Frontend
- Windows: Ctrl + Shift + R
- Or: Ctrl + F5
- This forces browser to reload all files

### Step 7: Check Credentials Exactly
- Email: `admin@demo.com` (all lowercase)
- Password: `Admin1234!` (capital A, rest lowercase)

### Step 8: Verify Database
```bash
cd G:\qrpatrolling\backend
.venv\Scripts\activate
python -c "from app import create_app; from app.models.user import User; from app.extensions import db; app = create_app(); ctx = app.app_context(); ctx.push(); admin = User.query.filter_by(email='admin@demo.com').first(); print(f'Admin exists: {admin is not None}'); print(f'Password check: {admin.check_password(\"Admin1234!\")}')"
```

Should print:
```
Admin exists: True
Password check: True
```

## Common Issues

### "Network Error"
- Backend not running on port 5000
- Check firewall blocking localhost

### "CORS Error"
- Backend CORS is set to allow http://localhost:5173
- If using different port, update backend config

### "401 Unauthorized"
- Wrong credentials
- Check email is lowercase
- Password is case-sensitive

### "Cannot read property of undefined"
- Frontend code error
- Check browser console for stack trace
- May need to restart dev server

## Still Not Working?

Try this minimal test:
1. Stop frontend server
2. Open: http://localhost:5000/api/auth/login (should show 405 Method Not Allowed - that's correct)
3. This proves backend is accessible
4. Start frontend again
5. Try login with browser network tab open
6. Send me the exact error from Network tab
