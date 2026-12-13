# Railway Environment Variables

Set these variables in your Railway service **before** deployment:

## Required (App will exit if missing in production)

- **`FLASK_ENV`** = `production`
- **`SECRET_KEY`** = Generate a secure random key (e.g., `python -c "import secrets; print(secrets.token_hex(32))"`)
- **`JWT_SECRET_KEY`** = Generate a different secure random key (same method as SECRET_KEY)

## Database

- **`DATABASE_URL`** = PostgreSQL connection string from Railway
  - Railway provides this automatically when you add a PostgreSQL service
  - Format: `postgresql://user:password@host:port/dbname`

## CORS / Frontend

- **`FRONTEND_ORIGIN`** = Your deployed frontend URL
  - Example: `https://qrpatrol.example.com`
  - Used for CORS to allow your frontend to make API requests

## Optional (defaults shown)

- **`TZ`** = `Asia/Karachi` (timezone for scheduling)
- **`ROUND_WINDOW_MINUTES`** = `15` (time window for valid round completion)
- **`ROUND_DUE_MINUTES`** = `20` (minutes before a round is marked overdue)
- **`ALLOW_FIRST_ADMIN_SIGNUP`** = `false` (set to `true` only for initial admin creation)

## WhatsApp Integration (optional)

- **`WHATSAPP_PROVIDER`** = `mock` (or `cloud_direct`, `cloud_group`)
- **`WHATSAPP_PHONE_NUMBER_ID`** = Your WhatsApp Business API phone number ID
- **`WHATSAPP_TOKEN`** = WhatsApp API access token
- **`WHATSAPP_VERIFY_TOKEN`** = Webhook verification token
- **`WHATSAPP_APP_SECRET`** = App secret for X-Hub-Signature-256 verification

## Important Notes

1. **Railway automatically provides `PORT`** - do not set it manually
2. The start command uses `$PORT` from Railway's environment
3. Database migrations run automatically via Railway's build process
4. With 1 worker, APScheduler jobs run once (2+ workers would duplicate scheduled tasks)
