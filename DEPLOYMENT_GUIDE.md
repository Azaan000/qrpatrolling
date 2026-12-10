# Deployment Guide - QR Floor Patrol System

**Version:** 1.0.0  
**Last Updated:** December 10, 2026

## Overview

This guide covers deploying the QR Floor Patrol System to production environments.

## Prerequisites

### System Requirements
- **OS:** Linux (Ubuntu 20.04+ recommended) / Windows Server
- **Python:** 3.8 or higher
- **Node.js:** 18.x or higher
- **Database:** PostgreSQL 12+ (recommended) or SQLite
- **Web Server:** Nginx or Apache
- **Process Manager:** systemd (Linux) or PM2

### Domain & SSL
- Domain name configured
- SSL certificate (Let's Encrypt recommended)
- DNS records pointing to server

## Pre-Deployment Checklist

### Security Configuration

#### 1. Update Secret Keys
```bash
# Generate secure keys (32+ characters)
python -c "import secrets; print(secrets.token_hex(32))"
```

Update in `.env`:
```bash
SECRET_KEY=<generated-key-1>
JWT_SECRET_KEY=<generated-key-2>
```

#### 2. Database Configuration
For production, use PostgreSQL instead of SQLite:

```bash
# Install PostgreSQL
sudo apt-get install postgresql postgresql-contrib

# Create database and user
sudo -u postgres psql
CREATE DATABASE patrol_db;
CREATE USER patrol_user WITH PASSWORD 'secure_password_here';
GRANT ALL PRIVILEGES ON DATABASE patrol_db TO patrol_user;
\q
```

Update `.env`:
```bash
DATABASE_URL=postgresql://patrol_user:secure_password_here@localhost/patrol_db
```

#### 3. Environment Variables

**Backend** (`.env`):
```bash
# Application
FLASK_ENV=production
SECRET_KEY=<32-char-random-key>
JWT_SECRET_KEY=<32-char-random-key>

# Database
DATABASE_URL=postgresql://user:pass@localhost/patrol_db

# Frontend Origin (your production domain)
FRONTEND_ORIGIN=https://patrol.yourdomain.com

# JWT Configuration
JWT_COOKIE_SECURE=True
JWT_COOKIE_SAMESITE=Strict

# Timezone
TZ=Asia/Karachi

# Optional: WhatsApp Notifications
WHATSAPP_PROVIDER=twilio
WHATSAPP_PHONE_NUMBER_ID=<your-phone-id>
WHATSAPP_TOKEN=<your-token>
```

**Frontend** (`.env.production`):
```bash
VITE_API_URL=https://api.patrol.yourdomain.com/api
```

#### 4. Remove Demo Data
```bash
# DO NOT run seed_demo_data.py in production
# Instead, create admin user manually:

cd backend
flask shell

>>> from app.models.user import User
>>> from app.models.site import Site
>>> from app.extensions import db
>>> 
>>> site = Site(name="Your Company Name", timezone="Asia/Karachi")
>>> db.session.add(site)
>>> db.session.commit()
>>> 
>>> admin = User(
...     site_id=site.id,
...     name="Admin Name",
...     email="admin@yourcompany.com",
...     phone="+92xxxxxxxxxx",
...     role="admin",
...     status="approved"
... )
>>> admin.set_password("SecurePassword123!")
>>> db.session.add(admin)
>>> db.session.commit()
>>> exit()
```

## Deployment Steps

### Method 1: Traditional Server Deployment

#### Step 1: Setup Backend

```bash
# 1. Clone repository
git clone <your-repo-url>
cd qrpatrolling

# 2. Setup Python environment
cd backend
python3 -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# 3. Install dependencies
pip install -r requirements.txt
pip install gunicorn  # Production WSGI server

# 4. Setup database
flask db upgrade

# 5. Test backend
gunicorn -w 4 -b 0.0.0.0:8000 "app:create_app()"
```

#### Step 2: Build Frontend

```bash
cd ../frontend

# 1. Install dependencies
npm install

# 2. Build for production
npm run build

# The build output will be in frontend/dist/
```

#### Step 3: Configure Nginx

Create `/etc/nginx/sites-available/patrol`:

```nginx
# Backend API
server {
    listen 80;
    server_name api.patrol.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        
        # SSE support
        proxy_buffering off;
        proxy_cache off;
        proxy_set_header Connection '';
        proxy_http_version 1.1;
        chunked_transfer_encoding off;
    }
}

# Frontend
server {
    listen 80;
    server_name patrol.yourdomain.com;
    root /var/www/patrol/frontend/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # Cache static assets
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
```

Enable site and restart Nginx:
```bash
sudo ln -s /etc/nginx/sites-available/patrol /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

#### Step 4: Setup SSL with Let's Encrypt

```bash
sudo apt-get install certbot python3-certbot-nginx
sudo certbot --nginx -d patrol.yourdomain.com -d api.patrol.yourdomain.com
```

#### Step 5: Setup Systemd Service

Create `/etc/systemd/system/patrol-backend.service`:

```ini
[Unit]
Description=QR Floor Patrol Backend
After=network.target

[Service]
Type=notify
User=www-data
WorkingDirectory=/var/www/patrol/backend
Environment="PATH=/var/www/patrol/backend/venv/bin"
ExecStart=/var/www/patrol/backend/venv/bin/gunicorn \
    --workers 4 \
    --bind 127.0.0.1:8000 \
    --timeout 120 \
    --access-logfile /var/log/patrol/access.log \
    --error-logfile /var/log/patrol/error.log \
    "app:create_app()"

[Install]
WantedBy=multi-user.target
```

Enable and start service:
```bash
sudo mkdir -p /var/log/patrol
sudo chown www-data:www-data /var/log/patrol
sudo systemctl enable patrol-backend
sudo systemctl start patrol-backend
sudo systemctl status patrol-backend
```

### Method 2: Docker Deployment

#### Docker Compose Setup

Create `docker-compose.prod.yml`:

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:14-alpine
    environment:
      POSTGRES_DB: patrol_db
      POSTGRES_USER: patrol_user
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    volumes:
      - postgres_data:/var/lib/postgresql/data
    restart: unless-stopped

  backend:
    build:
      context: ./backend
      dockerfile: Dockerfile.prod
    environment:
      DATABASE_URL: postgresql://patrol_user:${DB_PASSWORD}@postgres/patrol_db
      SECRET_KEY: ${SECRET_KEY}
      JWT_SECRET_KEY: ${JWT_SECRET_KEY}
      FRONTEND_ORIGIN: https://patrol.yourdomain.com
    depends_on:
      - postgres
    restart: unless-stopped
    ports:
      - "8000:8000"

  frontend:
    build:
      context: ./frontend
      dockerfile: Dockerfile.prod
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./ssl:/etc/nginx/ssl:ro
    depends_on:
      - backend

volumes:
  postgres_data:
```

Create `backend/Dockerfile.prod`:

```dockerfile
FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt gunicorn

COPY . .

CMD ["gunicorn", "--workers", "4", "--bind", "0.0.0.0:8000", \
     "--timeout", "120", "app:create_app()"]
```

Create `frontend/Dockerfile.prod`:

```dockerfile
FROM node:18-alpine as builder

WORKDIR /app
COPY package*.json .
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80 443
CMD ["nginx", "-g", "daemon off;"]
```

Deploy:
```bash
docker-compose -f docker-compose.prod.yml up -d
```

### Method 3: Cloud Platform Deployment

#### Heroku

```bash
# Install Heroku CLI
heroku login

# Create app
heroku create patrol-backend
heroku create patrol-frontend

# Backend
cd backend
heroku addons:create heroku-postgresql:hobby-dev
heroku config:set SECRET_KEY=<your-key>
heroku config:set JWT_SECRET_KEY=<your-key>
git push heroku main

# Frontend
cd ../frontend
# Update VITE_API_URL to Heroku backend URL
npm run build
# Deploy dist/ folder using Heroku static buildpack
```

#### AWS Elastic Beanstalk

```bash
# Install EB CLI
pip install awsebcli

# Initialize
eb init patrol-system

# Create environment
eb create patrol-prod

# Deploy
eb deploy
```

## Post-Deployment Tasks

### 1. Database Migration
```bash
cd backend
flask db upgrade
```

### 2. Create Admin User
```bash
flask shell
# Run admin creation script from Step 4 above
```

### 3. Verify Deployment

```bash
# Test backend health
curl https://api.patrol.yourdomain.com/api/health

# Test frontend
curl https://patrol.yourdomain.com

# Test login
curl -X POST https://api.patrol.yourdomain.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@yourcompany.com","password":"SecurePassword123!"}'
```

### 4. Setup Monitoring

#### Application Monitoring
- Install Sentry for error tracking
- Configure logging to external service (Papertrail, Loggly)
- Setup uptime monitoring (UptimeRobot, Pingdom)

#### System Monitoring
```bash
# Install monitoring tools
sudo apt-get install htop nethogs

# Setup log rotation
sudo nano /etc/logrotate.d/patrol
```

Add:
```
/var/log/patrol/*.log {
    daily
    rotate 14
    compress
    delaycompress
    notifempty
    create 0640 www-data www-data
    sharedscripts
    postrotate
        systemctl reload patrol-backend
    endscript
}
```

### 5. Backup Strategy

#### Database Backups
```bash
# Create backup script
#!/bin/bash
BACKUP_DIR="/backups/patrol"
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p $BACKUP_DIR

# Backup PostgreSQL
pg_dump patrol_db | gzip > $BACKUP_DIR/patrol_db_$DATE.sql.gz

# Keep only last 30 days
find $BACKUP_DIR -name "*.sql.gz" -mtime +30 -delete
```

Add to crontab:
```bash
0 2 * * * /path/to/backup-script.sh
```

### 6. Security Hardening

```bash
# Firewall configuration
sudo ufw allow 22
sudo ufw allow 80
sudo ufw allow 443
sudo ufw enable

# Fail2ban for brute force protection
sudo apt-get install fail2ban
sudo systemctl enable fail2ban
```

## Performance Optimization

### 1. Enable Caching
- Redis for session storage
- CDN for static assets (Cloudflare, CloudFront)

### 2. Database Optimization
```sql
-- Add indexes for common queries
CREATE INDEX idx_rounds_status ON rounds(status);
CREATE INDEX idx_scans_round_id ON scans(round_id);
CREATE INDEX idx_checkpoints_site_id ON checkpoints(site_id);
```

### 3. Compression
Enable gzip in Nginx:
```nginx
gzip on;
gzip_types text/plain text/css application/json application/javascript text/xml application/xml;
```

## Troubleshooting

### Backend Issues
```bash
# Check logs
sudo journalctl -u patrol-backend -n 100 -f

# Check process
sudo systemctl status patrol-backend

# Restart
sudo systemctl restart patrol-backend
```

### Database Issues
```bash
# Check PostgreSQL status
sudo systemctl status postgresql

# Access database
sudo -u postgres psql patrol_db
```

### Frontend Issues
```bash
# Check Nginx logs
sudo tail -f /var/log/nginx/error.log

# Test Nginx configuration
sudo nginx -t

# Reload Nginx
sudo systemctl reload nginx
```

## Rollback Procedure

```bash
# 1. Stop services
sudo systemctl stop patrol-backend

# 2. Restore database backup
gunzip < backup.sql.gz | psql patrol_db

# 3. Revert code
git checkout <previous-version-tag>

# 4. Restart services
sudo systemctl start patrol-backend
```

## Maintenance

### Regular Tasks
- Weekly: Review error logs
- Weekly: Check disk space
- Monthly: Update dependencies (security patches)
- Monthly: Review and clean old data
- Quarterly: Performance audit
- Yearly: SSL certificate renewal (auto with Let's Encrypt)

### Updates
```bash
# Backend updates
cd backend
source venv/bin/activate
pip install -r requirements.txt --upgrade
flask db upgrade
sudo systemctl restart patrol-backend

# Frontend updates
cd frontend
npm install
npm run build
sudo cp -r dist/* /var/www/patrol/frontend/dist/
```

## Support & Maintenance

### Log Locations
- Backend: `/var/log/patrol/`
- Nginx: `/var/log/nginx/`
- System: `journalctl -u patrol-backend`

### Health Checks
- Backend health: `GET /api/health`
- Database connection: Check in Flask shell
- SSE connection: Monitor `/api/events` endpoint

### Contact
- Technical Support: support@yourcompany.com
- Emergency: +92-xxx-xxxxxxx

---

**Deployment Checklist:**
- [ ] Secret keys generated and updated
- [ ] Database configured (PostgreSQL)
- [ ] Environment variables set
- [ ] Demo data removed
- [ ] Admin user created
- [ ] Backend deployed and running
- [ ] Frontend built and deployed
- [ ] SSL certificates installed
- [ ] Nginx configured
- [ ] Systemd service enabled
- [ ] Firewall configured
- [ ] Monitoring setup
- [ ] Backup strategy implemented
- [ ] Health checks verified
- [ ] Documentation updated

**Status:** Ready for production deployment ✅
