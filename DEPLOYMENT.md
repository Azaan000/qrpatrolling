# Deployment Guide

This guide covers deploying the QR Patrol System with backend on Railway and frontend on Vercel.

## Prerequisites

- [Railway Account](https://railway.app)
- [Vercel Account](https://vercel.com)
- [Railway CLI](https://docs.railway.app/develop/cli) (optional)
- [Vercel CLI](https://vercel.com/docs/cli) (optional)

## Part 1: Backend Deployment (Railway)

### Step 1: Prepare Railway Project

1. Go to [Railway Dashboard](https://railway.app/dashboard)
2. Click **"New Project"**
3. Select **"Deploy from GitHub repo"** or **"Empty Project"**

### Step 2: Add PostgreSQL Database

1. In your Railway project, click **"+ New"**
2. Select **"Database"** → **"PostgreSQL"**
3. Railway will automatically create the database and set `DATABASE_URL`

### Step 3: Deploy Backend

**Option A: GitHub Integration (Recommended)**

1. Connect your GitHub repository
2. Select the repository
3. Set **Root Directory**: `backend`
4. Railway will auto-detect Python and use the `nixpacks.toml` configuration

**Option B: Railway CLI**

```powershell
cd backend
railway login
railway init
railway up
```

### Step 4: Configure Environment Variables

In Railway project settings → **Variables**, add:

```bash
# Required
FLASK_ENV=production
SECRET_KEY=<generate-random-32-char-string>
JWT_SECRET_KEY=<generate-different-32-char-string>
DATABASE_URL=${{Postgres.DATABASE_URL}}

# Frontend URL (will update after Vercel deployment)
FRONTEND_ORIGIN=https://your-app.vercel.app

# Optional
TZ=Asia/Karachi
ROUND_WINDOW_MINUTES=15
ROUND_DUE_MINUTES=20
ALLOW_FIRST_ADMIN_SIGNUP=true

# WhatsApp (optional)
WHATSAPP_PROVIDER=mock
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_TOKEN=
WHATSAPP_VERIFY_TOKEN=
```

**Generate secure secrets:**
```powershell
# PowerShell
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object {[char]$_})
```

### Step 5: Run Database Migrations

After deployment, run migrations using Railway CLI:

```powershell
railway run flask db upgrade
```

Or use Railway's **"Run Command"** feature in the deployment settings:
- Command: `flask db upgrade`

### Step 6: Seed Initial Data (Optional)

```powershell
railway run python seed.py
```

### Step 7: Get Backend URL

Your backend will be available at: `https://your-project.up.railway.app`

Test it: `https://your-project.up.railway.app/api/health`

---

## Part 2: Frontend Deployment (Vercel)

### Step 1: Prepare Vercel Project

1. Go to [Vercel Dashboard](https://vercel.com/dashboard)
2. Click **"Add New"** → **"Project"**
3. Import your GitHub repository

### Step 2: Configure Build Settings

Vercel should auto-detect Vite. Verify these settings:

- **Framework Preset**: Vite
- **Root Directory**: `frontend`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Install Command**: `npm install`

### Step 3: Configure Environment Variables

In Vercel project settings → **Environment Variables**, add:

```bash
VITE_API_URL=https://your-project.up.railway.app/api
```

Replace `your-project.up.railway.app` with your Railway backend URL.

### Step 4: Deploy

Click **"Deploy"**

Vercel will build and deploy your frontend.

### Step 5: Update Backend CORS

Go back to Railway and update the `FRONTEND_ORIGIN` variable:

```bash
FRONTEND_ORIGIN=https://your-app.vercel.app
```

Replace with your actual Vercel URL.

Railway will automatically redeploy with the new environment variable.

---

## Post-Deployment Steps

### 1. Create Admin Account

Since `ALLOW_FIRST_ADMIN_SIGNUP=true`, the first user to register will become an admin.

1. Go to your Vercel URL
2. Click **"Sign Up"**
3. Create your admin account
4. **Important**: After creating the admin, go back to Railway and set:
   ```bash
   ALLOW_FIRST_ADMIN_SIGNUP=false
   ```

### 2. Test the System

- Login with admin account
- Create checkpoints
- Create guard accounts
- Assign guards to sites
- Start a patrol round

### 3. Monitor Logs

**Railway Logs:**
- Dashboard → Your Project → Deployments → View Logs

**Vercel Logs:**
- Dashboard → Your Project → Deployments → Functions

---

## Troubleshooting

### Backend Issues

**Database connection errors:**
- Verify `DATABASE_URL` is set correctly
- Check that PostgreSQL service is running
- Run migrations: `railway run flask db upgrade`

**CORS errors:**
- Verify `FRONTEND_ORIGIN` matches your Vercel URL exactly
- Check browser console for the actual origin being sent

**Secret key errors:**
- Ensure `SECRET_KEY` and `JWT_SECRET_KEY` are set and unique
- Both must be changed from default values in production

### Frontend Issues

**API connection errors:**
- Verify `VITE_API_URL` is set correctly
- Test backend health endpoint: `https://your-railway-url/api/health`
- Check browser network tab for failing requests

**Build failures:**
- Check Node version compatibility
- Verify all dependencies are in `package.json`
- Review Vercel build logs

**Environment variables not updating:**
- Redeploy after changing environment variables
- Clear Vercel build cache if needed

---

## Custom Domains (Optional)

### Railway Custom Domain

1. Railway Project → Settings → Domains
2. Add your custom domain
3. Update DNS records as instructed

### Vercel Custom Domain

1. Vercel Project → Settings → Domains
2. Add your custom domain
3. Update DNS records as instructed

**Don't forget to update:**
- `FRONTEND_ORIGIN` in Railway after adding custom domain
- `VITE_API_URL` in Vercel after adding Railway custom domain

---

## Environment Variables Reference

### Backend (Railway)

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `FLASK_ENV` | Yes | `development` | Set to `production` |
| `SECRET_KEY` | Yes | - | Flask session secret (32+ chars) |
| `JWT_SECRET_KEY` | Yes | - | JWT signing secret (32+ chars) |
| `DATABASE_URL` | Yes | - | PostgreSQL connection string |
| `FRONTEND_ORIGIN` | Yes | - | Full URL of Vercel frontend |
| `TZ` | No | `Asia/Karachi` | Timezone |
| `ROUND_WINDOW_MINUTES` | No | `15` | Round start window |
| `ROUND_DUE_MINUTES` | No | `20` | Round completion time |
| `ALLOW_FIRST_ADMIN_SIGNUP` | No | `false` | Allow first user as admin |

### Frontend (Vercel)

| Variable | Required | Description |
|----------|----------|-------------|
| `VITE_API_URL` | Yes | Backend API URL (with `/api` path) |

---

## Maintenance

### Update Deployment

**Backend:**
- Push changes to GitHub (if using GitHub integration)
- Or run `railway up` (if using CLI)

**Frontend:**
- Push changes to GitHub
- Vercel auto-deploys on push to main branch

### Database Backups

Railway provides automatic PostgreSQL backups:
- Project → PostgreSQL → Backups
- Configure backup retention period

### Monitoring

- Set up Railway alerts for deployment failures
- Monitor Vercel analytics for frontend performance
- Check application logs regularly

---

## Security Checklist

- [ ] Changed `SECRET_KEY` from default
- [ ] Changed `JWT_SECRET_KEY` from default
- [ ] Set `FLASK_ENV=production`
- [ ] Verified `FRONTEND_ORIGIN` matches Vercel URL exactly
- [ ] Disabled `ALLOW_FIRST_ADMIN_SIGNUP` after creating admin
- [ ] Database is not publicly accessible
- [ ] HTTPS is enabled on both Railway and Vercel
- [ ] Strong passwords used for admin accounts
- [ ] Regular database backups configured

---

## Cost Estimates

### Railway (as of 2024)

- **Hobby Plan**: $5/month + usage
- **Includes**: 500 hours/month execution time
- **PostgreSQL**: Included in hobby plan

### Vercel (as of 2024)

- **Hobby Plan**: Free
- **Includes**: Unlimited deployments, 100GB bandwidth/month
- **Pro Plan**: $20/month (for commercial use)

---

## Support

For deployment issues:
- **Railway**: https://railway.app/help
- **Vercel**: https://vercel.com/support
- **Project Issues**: [Your GitHub Issues URL]
