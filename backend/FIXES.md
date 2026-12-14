# Fixes applied

Test suite: 9 failing → **42/42 passing** (verified on SQLite and PostgreSQL 16).

## Application bugs
| File | Problem | Fix |
|---|---|---|
| `app/rounds/routes.py` | Replaying a scan with the same `idempotency_key` tried to insert a second `scan_details` row → `UNIQUE constraint failed: scan_details.scan_id` (HTTP 500) | Skip creating `ScanDetail` for `duplicate` results |
| `app/rounds/validator.py` | `_enqueue_notification` imported `app.notifications.events`, which doesn't exist; the error was swallowed so round-takeover notifications were never sent | Uses `send_notification` from `app.notifications.queue` |
| `app/config.py` | `postgres://` URLs (some providers) are rejected by SQLAlchemy 2 | `_database_url()` rewrites to `postgresql://` |
| `run.py` | Werkzeug reloader ran `create_app()` twice → APScheduler jobs / notifications fired twice | `use_reloader=False` |
| `app/models/guard_availability.py` | Unused `date` import shadowed by the `date` column | Removed |
| `seed.py` | Redundant re-imports of `datetime` / `pytz` inside the function | Removed |

## Database / deployment
| File | Problem | Fix |
|---|---|---|
| `migrations/versions/*` | Chain could not build a fresh DB: initial migration dropped a non-existent `apscheduler_jobs` table, later migrations re-created existing tables/columns, and `scan_details` columns didn't match the model | Replaced with **one baseline migration** generated from the models, keeping revision id `3158fd2ce943` so databases already at head are unaffected. `flask db check` reports no drift |
| `railway.json` | Migrations were documented as automatic but never ran, so a fresh Railway Postgres had no tables | Start command now runs `flask --app app db upgrade` first |

## Tests / tooling
| File | Problem | Fix |
|---|---|---|
| `tests/conftest.py` | `clean_db` never deleted `scan_details` (stale rows collided with reused scan ids) and used a hand-written delete order that breaks on Postgres | Deletes all tables in reverse dependency order |
| `tests/test_e2e_flow.py` | Expected a round to complete after the last checkpoint, but the app (and the other tests) close a round by re-scanning checkpoint 1; wrong-order test never actually tested wrong order | Updated to match real behaviour |
| `tests/test_auth.py`, `tests/test_phase2_auth.py` | Mutated shared `app.config` without restoring it; one used `setenv` which has no effect after startup | Use `monkeypatch.setitem` |
| `pytest.ini` (new) | Bare `pytest` crashed collecting root-level scripts that need a live server | `testpaths = tests` |
| `frontend/src/utils/offlineQueue.ts` | File began with a Python `"""` docstring → TypeScript syntax error | Converted to a `/** */` comment |

## Things to know (not changed)
* If a database is stamped at an *intermediate* old revision (not `3158fd2ce943`), run `flask db stamp 3158fd2ce943` once.
* `.env` and `.env.production` set `ALLOW_FIRST_ADMIN_SIGNUP=true`. Set it to `false` in production after creating your admin.
* The root `test_*.py` scripts are manual scripts for a running server, not part of the automated suite.
