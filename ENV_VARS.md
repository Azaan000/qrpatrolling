# Environment Variables Quick Reference

## Backend (Railway)

Copy these to Railway → Project Settings → Variables:

```bash
# === REQUIRED ===
FLASK_ENV=production
SECRET_KEY=GENERATE_RANDOM_32_CHARS
JWT_SECRET_KEY=GENERATE_DIFFERENT_32_CHARS
DATABASE_URL=${{Postgres.DATABASE_URL}}
FRONTEND_ORIGIN=https://your-app.vercel.app

# === OPTIONAL ===
TZ=Asia/Karachi
ROUND_WINDOW_MINUTES=15
ROUND_DUE_MINUTES=20
ALLOW_FIRST_ADMIN_SIGNUP=true

# === WHATSAPP (OPTIONAL) ===
WHATSAPP_PROVIDER=mock
```

## Frontend (Vercel)

Copy these to Vercel → Project Settings → Environment Variables:

```bash
VITE_API_URL=https://your-project.up.railway.app/api
```

---

## Generate Secrets (PowerShell)

```powershell
# Run twice to generate different values for SECRET_KEY and JWT_SECRET_KEY
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object {[char]$_})
```

---

## Post-Deployment Checklist

1. ✅ Backend deployed on Railway
2. ✅ PostgreSQL database created
3. ✅ All Railway environment variables set
4. ✅ Database migrations run: `railway run flask db upgrade`
5. ✅ Frontend deployed on Vercel
6. ✅ `VITE_API_URL` set in Vercel
7. ✅ `FRONTEND_ORIGIN` updated in Railway with Vercel URL
8. ✅ Create first admin account
9. ✅ Set `ALLOW_FIRST_ADMIN_SIGNUP=false` in Railway
10. ✅ Test: Login, create checkpoints, create guards, start patrol

---

## URLs to Update

After deployment, replace these placeholders:

**In Railway:**
- `FRONTEND_ORIGIN` → Your Vercel URL (e.g., `https://qr-patrol.vercel.app`)

**In Vercel:**
- `VITE_API_URL` → Your Railway URL (e.g., `https://qr-patrol-production.up.railway.app/api`)

**Note:** Always include `/api` at the end of `VITE_API_URL`!
