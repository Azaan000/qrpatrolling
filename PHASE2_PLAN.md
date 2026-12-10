# Phase 2 Implementation Plan

**Start Date:** December 10, 2026  
**Status:** 🚧 IN PLANNING

---

## Phase 2 Features Overview

Based on the original requirements, Phase 2 focuses on:

1. **Reports & Analytics with Charts**
2. **Enhanced Guard Management**
3. **Roster/Schedule Management**
4. **Missed Checkpoint Alerts**
5. **Performance Metrics Dashboard**

---

## Priority 1: Reports & Analytics (High Priority)

### Features
- **Daily/Weekly/Monthly Reports**
  - Patrol completion rates
  - Guard performance metrics
  - Checkpoint visit frequency
  - Time spent on rounds
  - Missed checkpoint patterns

- **Visual Charts & Graphs**
  - Line charts: Patrol trends over time
  - Bar charts: Checkpoints by frequency
  - Pie charts: Round completion status
  - Heatmaps: Peak patrol times
  - Guard performance comparison

- **Export Capabilities**
  - PDF report generation
  - Excel export with charts
  - CSV data export
  - Email reports to admins

### Database Changes Required
```sql
-- None - uses existing data with aggregations
```

### API Endpoints Needed
- `GET /api/reports/daily` - Daily summary
- `GET /api/reports/weekly` - Weekly summary
- `GET /api/reports/monthly` - Monthly summary
- `GET /api/reports/guard-performance` - Per-guard stats
- `GET /api/reports/checkpoint-frequency` - Checkpoint visit data
- `POST /api/reports/export` - Export report as PDF/Excel

### Frontend Components
- Reports dashboard page
- Chart components (using Chart.js or Recharts)
- Date range picker
- Filter controls (guard, checkpoint, date range)
- Export buttons

### Estimated Time: **4-5 days**

---

## Priority 2: Enhanced Guard Management (High Priority)

### Features
- **Guard Profiles**
  - Profile photos
  - Contact details
  - Assigned checkpoints
  - Shift preferences
  - Performance history
  - Training records

- **Guard Status Tracking**
  - Active/Inactive/On Leave
  - Current location (last scan)
  - Last activity timestamp
  - Login/logout history

- **Bulk Operations**
  - Bulk approve guards
  - Bulk assign shifts
  - Bulk deactivate

### Database Changes Required
```sql
-- Add to users table
ALTER TABLE users ADD COLUMN profile_photo TEXT;
ALTER TABLE users ADD COLUMN emergency_contact TEXT;
ALTER TABLE users ADD COLUMN emergency_phone TEXT;
ALTER TABLE users ADD COLUMN date_of_joining DATE;
ALTER TABLE users ADD COLUMN notes TEXT;
ALTER TABLE users ADD COLUMN last_location TEXT;
ALTER TABLE users ADD COLUMN last_activity_at TIMESTAMP;

-- New table: guard_training
CREATE TABLE guard_training (
    id INTEGER PRIMARY KEY,
    guard_id INTEGER NOT NULL,
    training_type VARCHAR(100),
    completed_at TIMESTAMP,
    expiry_date DATE,
    certificate_url TEXT,
    FOREIGN KEY (guard_id) REFERENCES users(id)
);
```

### API Endpoints Needed
- `GET /api/admin/guards/:id/profile` - Full profile
- `PUT /api/admin/guards/:id/profile` - Update profile
- `POST /api/admin/guards/:id/photo` - Upload photo
- `GET /api/admin/guards/:id/training` - Training records
- `POST /api/admin/guards/bulk-approve` - Bulk operations

### Frontend Components
- Enhanced guard profile page
- Photo upload component
- Training records list
- Guard status indicators
- Bulk action controls

### Estimated Time: **3-4 days**

---

## Priority 3: Roster/Schedule Management (Critical)

### Features
- **Shift Templates**
  - Morning/Evening/Night shifts
  - Custom shift times
  - Break times
  - Checkpoint assignments per shift

- **Schedule Creation**
  - Weekly/Monthly view
  - Drag-and-drop shift assignment
  - Auto-assign based on availability
  - Conflict detection
  - Overtime tracking

- **Guard Availability**
  - Leave requests
  - Availability calendar
  - Preferred shifts
  - Max hours per week

- **Schedule Publishing**
  - Publish schedule to guards
  - Change notifications
  - Schedule approval workflow

### Database Changes Required
```sql
-- New table: shift_templates
CREATE TABLE shift_templates (
    id INTEGER PRIMARY KEY,
    site_id INTEGER NOT NULL,
    name VARCHAR(100) NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    break_duration INTEGER, -- minutes
    color VARCHAR(20),
    active BOOLEAN DEFAULT TRUE,
    FOREIGN KEY (site_id) REFERENCES sites(id)
);

-- New table: schedules
CREATE TABLE schedules (
    id INTEGER PRIMARY KEY,
    site_id INTEGER NOT NULL,
    guard_id INTEGER NOT NULL,
    shift_template_id INTEGER,
    scheduled_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    status VARCHAR(20) DEFAULT 'scheduled', -- scheduled, completed, cancelled, no_show
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (site_id) REFERENCES sites(id),
    FOREIGN KEY (guard_id) REFERENCES users(id),
    FOREIGN KEY (shift_template_id) REFERENCES shift_templates(id)
);

-- New table: guard_availability
CREATE TABLE guard_availability (
    id INTEGER PRIMARY KEY,
    guard_id INTEGER NOT NULL,
    date DATE NOT NULL,
    available BOOLEAN DEFAULT TRUE,
    reason VARCHAR(200),
    FOREIGN KEY (guard_id) REFERENCES users(id)
);

-- New table: leave_requests
CREATE TABLE leave_requests (
    id INTEGER PRIMARY KEY,
    guard_id INTEGER NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason TEXT,
    status VARCHAR(20) DEFAULT 'pending', -- pending, approved, rejected
    reviewed_by INTEGER,
    reviewed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (guard_id) REFERENCES users(id),
    FOREIGN KEY (reviewed_by) REFERENCES users(id)
);
```

### API Endpoints Needed
- `GET /api/schedules` - List schedules
- `POST /api/schedules` - Create schedule
- `PUT /api/schedules/:id` - Update schedule
- `DELETE /api/schedules/:id` - Delete schedule
- `GET /api/shift-templates` - List templates
- `POST /api/shift-templates` - Create template
- `GET /api/admin/availability` - Guard availability
- `POST /api/guards/leave-request` - Submit leave
- `GET /api/admin/leave-requests` - Review leaves
- `PUT /api/admin/leave-requests/:id` - Approve/reject

### Frontend Components
- Weekly calendar view
- Monthly calendar view
- Drag-and-drop scheduler
- Shift template manager
- Leave request form
- Availability calendar
- Schedule publish dialog

### Estimated Time: **6-7 days**

---

## Priority 4: Missed Checkpoint Alerts (High Priority)

### Features
- **Alert Rules**
  - Define expected checkpoint visit times
  - Set tolerance windows (e.g., ±15 minutes)
  - Escalation rules (who to notify)

- **Real-time Monitoring**
  - Detect missed checkpoints during patrol
  - Calculate expected vs actual times
  - Track skipped checkpoints

- **Notification System**
  - Email alerts to supervisors
  - SMS/WhatsApp notifications (Phase 3)
  - In-app notifications
  - Alert history log

- **Alert Dashboard**
  - Active alerts list
  - Alert history
  - Response tracking
  - Alert acknowledgment

### Database Changes Required
```sql
-- New table: checkpoint_rules
CREATE TABLE checkpoint_rules (
    id INTEGER PRIMARY KEY,
    checkpoint_id INTEGER NOT NULL,
    expected_visit_interval INTEGER, -- minutes between visits
    tolerance_window INTEGER, -- minutes of tolerance
    alert_after INTEGER, -- minutes to wait before alert
    active BOOLEAN DEFAULT TRUE,
    FOREIGN KEY (checkpoint_id) REFERENCES checkpoints(id)
);

-- New table: alerts
CREATE TABLE alerts (
    id INTEGER PRIMARY KEY,
    site_id INTEGER NOT NULL,
    round_id INTEGER,
    checkpoint_id INTEGER,
    guard_id INTEGER,
    alert_type VARCHAR(50), -- missed_checkpoint, delayed_round, skipped_checkpoint
    severity VARCHAR(20), -- low, medium, high, critical
    message TEXT,
    acknowledged BOOLEAN DEFAULT FALSE,
    acknowledged_by INTEGER,
    acknowledged_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (site_id) REFERENCES sites(id),
    FOREIGN KEY (round_id) REFERENCES rounds(id),
    FOREIGN KEY (checkpoint_id) REFERENCES checkpoints(id),
    FOREIGN KEY (guard_id) REFERENCES users(id),
    FOREIGN KEY (acknowledged_by) REFERENCES users(id)
);

-- New table: alert_subscriptions
CREATE TABLE alert_subscriptions (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    alert_type VARCHAR(50),
    notify_email BOOLEAN DEFAULT TRUE,
    notify_sms BOOLEAN DEFAULT FALSE,
    notify_whatsapp BOOLEAN DEFAULT FALSE,
    FOREIGN KEY (user_id) REFERENCES users(id)
);
```

### API Endpoints Needed
- `GET /api/alerts` - List active alerts
- `GET /api/alerts/history` - Alert history
- `POST /api/alerts/:id/acknowledge` - Acknowledge alert
- `GET /api/checkpoint-rules` - List rules
- `POST /api/checkpoint-rules` - Create rule
- `PUT /api/checkpoint-rules/:id` - Update rule
- `GET /api/admin/alert-subscriptions` - Subscription settings
- `PUT /api/admin/alert-subscriptions` - Update preferences

### Backend Logic Required
- Background job to monitor active rounds
- Calculate expected checkpoint times
- Detect delays and missed checkpoints
- Trigger alert notifications
- Email integration (SMTP)

### Frontend Components
- Alerts dashboard
- Alert notification badges
- Alert detail modal
- Checkpoint rules manager
- Alert preferences page
- Real-time alert popups

### Estimated Time: **5-6 days**

---

## Priority 5: Performance Metrics Dashboard (Medium Priority)

### Features
- **KPI Tiles**
  - Total patrols today/week/month
  - Completion rate
  - Average patrol duration
  - Active guards count
  - Critical alerts count

- **Performance Charts**
  - Patrol completion trend (line chart)
  - Guard performance comparison (bar chart)
  - Checkpoint visit heatmap
  - Response time distribution

- **Leaderboard**
  - Top performing guards
  - Most reliable guards
  - Fastest patrol completions
  - Most checkpoints scanned

- **Real-time Indicators**
  - Active patrols count
  - Guards on duty
  - Live patrol progress
  - System health status

### Database Changes Required
```sql
-- None - uses aggregated queries on existing data
```

### API Endpoints Needed
- `GET /api/metrics/kpis` - Overall KPIs
- `GET /api/metrics/guard-leaderboard` - Top guards
- `GET /api/metrics/checkpoint-heatmap` - Visit patterns
- `GET /api/metrics/system-health` - System status

### Frontend Components
- Metrics dashboard page
- KPI tile components
- Leaderboard widget
- Performance charts
- Real-time stats

### Estimated Time: **3-4 days**

---

## Implementation Order (Recommended)

### Week 1: Reports & Analytics
**Days 1-5:** Implement reports with charts
- Database aggregation queries
- Chart library integration (Chart.js/Recharts)
- PDF/Excel export
- Reports page UI

### Week 2: Schedule Management
**Days 6-12:** Build roster system
- Database schema migration
- Shift templates CRUD
- Schedule creation & assignment
- Leave request system
- Calendar UI components

### Week 3: Alerts & Guard Management
**Days 13-18:** Implement alerts and enhance guards
- Alert detection logic
- Background monitoring job
- Email notifications
- Enhanced guard profiles
- Alert dashboard UI

### Week 4: Performance Dashboard & Testing
**Days 19-22:** Metrics dashboard and final testing
- KPI calculations
- Performance charts
- Leaderboard
- Full Phase 2 integration testing
- Documentation updates

---

## Technical Stack Additions

### Backend
- **Charts/Reports:** Pandas (data processing), Matplotlib/Plotly (server-side charts)
- **PDF Generation:** ReportLab (already included), WeasyPrint (HTML to PDF)
- **Excel Export:** OpenPyXL or XlsxWriter
- **Email:** Flask-Mail or python smtplib
- **Background Jobs:** APScheduler (already included) or Celery
- **Date/Time:** python-dateutil

### Frontend
- **Charts:** Chart.js or Recharts (React)
- **Calendar:** FullCalendar or React Big Calendar
- **Date Picker:** React DatePicker
- **Drag & Drop:** React DnD or dnd-kit
- **Excel Export:** SheetJS (xlsx)
- **Notifications:** React Toastify (already familiar pattern)

---

## Database Migration Strategy

1. Create new Alembic migrations for each schema change
2. Preserve all existing data
3. Add indexes for performance:
   - `CREATE INDEX idx_schedules_date ON schedules(scheduled_date);`
   - `CREATE INDEX idx_alerts_created ON alerts(created_at);`
   - `CREATE INDEX idx_scans_server_time ON scans(server_time);`
4. Test migrations on copy of production database
5. Backup before each migration

---

## Testing Strategy

### Unit Tests
- Test new API endpoints
- Test alert detection logic
- Test schedule conflict detection
- Test report calculations

### Integration Tests
- Test complete scheduling workflow
- Test alert triggering and notifications
- Test report generation end-to-end
- Test guard profile updates

### Performance Tests
- Load test report generation with large datasets
- Test alert monitoring efficiency
- Test schedule queries with 100+ guards

---

## Documentation Updates

- API documentation for new endpoints
- User guide for schedule management
- Admin guide for alert configuration
- Report generation tutorial
- Database schema updates

---

## Success Criteria

✅ Phase 2 Complete When:
- [ ] Guards can view their schedules
- [ ] Admins can create and publish schedules
- [ ] Alerts trigger automatically for missed checkpoints
- [ ] Reports generate with charts (PDF/Excel)
- [ ] Guard profiles enhanced with photos and training
- [ ] Performance dashboard shows real-time KPIs
- [ ] All new features tested and documented

---

## Estimated Total Timeline

**4 weeks (20-22 working days)**

Breakdown:
- Reports & Analytics: 5 days
- Schedule Management: 7 days
- Alerts & Guard Management: 6 days
- Performance Dashboard: 4 days

**Start:** December 11, 2026  
**Target Completion:** January 8, 2027

---

## Which Feature Should We Start With?

**Recommendation: Start with Schedule Management**

**Reasoning:**
1. Most requested by security companies
2. Enables proper patrol planning
3. Foundation for other features (alerts need schedules)
4. High business value
5. Guards need to know their shifts

**Alternative: Start with Reports**
- Easier to implement
- Immediate value from existing data
- No complex UI needed initially
- Can run parallel to schedule work

---

**Decision Point:** Which Phase 2 feature should we implement first?

1. **Schedule Management** (7 days, high value, complex)
2. **Reports & Analytics** (5 days, quick win, easier)
3. **Missed Checkpoint Alerts** (6 days, safety-critical)
4. **Guard Management** (4 days, enhancement)
5. **Performance Dashboard** (4 days, visual appeal)

**Your choice?**
