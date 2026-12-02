CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'user'
    CHECK (role IN ('user', 'staff', 'admin')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_seen_at TIMESTAMPTZ,
  phone VARCHAR(20),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS password_reset_otps (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash CHAR(64) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts SMALLINT NOT NULL DEFAULT 0,
  verified_at TIMESTAMPTZ,
  requested_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_password_reset_expiry ON password_reset_otps(expires_at);

CREATE TABLE IF NOT EXISTS service_areas (
  id BIGSERIAL PRIMARY KEY,
  area_code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  zone_name VARCHAR(120),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_dashboard_profiles (
  user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  service_area_id BIGINT NOT NULL REFERENCES service_areas(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS water_supply_schedules (
  id BIGSERIAL PRIMARY KEY,
  service_area_id BIGINT NOT NULL REFERENCES service_areas(id) ON DELETE CASCADE,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'delayed', 'cancelled')),
  note VARCHAR(255),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (service_area_id, weekday, start_time),
  CHECK (end_time > start_time)
);

CREATE TABLE IF NOT EXISTS water_quality_reports (
  id BIGSERIAL PRIMARY KEY,
  service_area_id BIGINT NOT NULL REFERENCES service_areas(id) ON DELETE CASCADE,
  report_code VARCHAR(64) UNIQUE,
  tested_at TIMESTAMPTZ NOT NULL,
  free_chlorine_mg_l NUMERIC(5,2) NOT NULL CHECK (free_chlorine_mg_l >= 0),
  ph_level NUMERIC(4,2) NOT NULL CHECK (ph_level BETWEEN 0 AND 14),
  result VARCHAR(20) NOT NULL DEFAULT 'safe'
    CHECK (result IN ('safe', 'attention', 'unsafe')),
  notes VARCHAR(500),
  source VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS community_services (
  id BIGSERIAL PRIMARY KEY,
  service_area_id BIGINT NOT NULL REFERENCES service_areas(id) ON DELETE CASCADE,
  service_code VARCHAR(48) NOT NULL,
  service_name VARCHAR(120) NOT NULL,
  category VARCHAR(20) NOT NULL DEFAULT 'other'
    CHECK (category IN ('sanitation', 'waste', 'drainage', 'other')),
  description VARCHAR(500) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'scheduled', 'maintenance')),
  last_serviced_at TIMESTAMPTZ,
  next_service_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (service_area_id, service_code)
);

CREATE TABLE IF NOT EXISTS issue_reports (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reference_code VARCHAR(32) NOT NULL UNIQUE,
  issue_type VARCHAR(80) NOT NULL,
  description VARCHAR(500) NOT NULL,
  location VARCHAR(255) NOT NULL,
  photo_name VARCHAR(255),
  photo_mime VARCHAR(80),
  photo_data BYTEA,
  status VARCHAR(20) NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'assigned', 'in_progress', 'resolved', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sanitation_requests (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reference_code VARCHAR(32) NOT NULL UNIQUE,
  service_type VARCHAR(120) NOT NULL,
  address VARCHAR(255) NOT NULL,
  details VARCHAR(300),
  status VARCHAR(20) NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'assigned', 'in_progress', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS staff_work_assignments (
  id BIGSERIAL PRIMARY KEY,
  staff_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  issue_report_id BIGINT UNIQUE REFERENCES issue_reports(id) ON DELETE CASCADE,
  sanitation_request_id BIGINT UNIQUE REFERENCES sanitation_requests(id) ON DELETE CASCADE,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  due_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((issue_report_id IS NOT NULL) <> (sanitation_request_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS staff_field_reports (
  id BIGSERIAL PRIMARY KEY,
  assignment_id BIGINT NOT NULL REFERENCES staff_work_assignments(id) ON DELETE CASCADE,
  staff_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  outcome VARCHAR(80) NOT NULL,
  remarks VARCHAR(2000) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS staff_field_report_photos (
  id BIGSERIAL PRIMARY KEY,
  field_report_id BIGINT NOT NULL REFERENCES staff_field_reports(id) ON DELETE CASCADE,
  file_name VARCHAR(255),
  mime_type VARCHAR(80) NOT NULL,
  photo_data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO service_areas (area_code, name, zone_name, is_default)
VALUES ('GREENFIELD-W06', 'Greenfield Ward 06', 'North zone', TRUE)
ON CONFLICT (area_code) DO UPDATE SET
  name = EXCLUDED.name, zone_name = EXCLUDED.zone_name, is_default = EXCLUDED.is_default;

INSERT INTO water_supply_schedules (service_area_id, weekday, start_time, end_time, status, note)
SELECT area.id, schedule.weekday, schedule.start_time::time, schedule.end_time::time,
       'scheduled', 'Regular community water supply'
FROM service_areas area
CROSS JOIN (VALUES
  (6, '06:00', '08:00'),
  (1, '06:00', '08:00'),
  (3, '06:00', '08:00'),
  (5, '06:00', '08:00')
) AS schedule(weekday, start_time, end_time)
WHERE area.area_code = 'GREENFIELD-W06'
ON CONFLICT (service_area_id, weekday, start_time) DO UPDATE SET
  end_time = EXCLUDED.end_time, status = EXCLUDED.status, note = EXCLUDED.note, is_active = TRUE;

INSERT INTO water_quality_reports (
  service_area_id, report_code, tested_at, free_chlorine_mg_l, ph_level,
  result, notes, source
)
SELECT id, 'GREENFIELD-W06-SEED', CURRENT_TIMESTAMP, 0.40, 7.20, 'safe',
       'Free chlorine and pH readings are within the configured recommended ranges.',
       'Municipal community sample'
FROM service_areas
WHERE area_code = 'GREENFIELD-W06'
ON CONFLICT (report_code) DO UPDATE SET
  service_area_id = EXCLUDED.service_area_id;

INSERT INTO community_services (
  service_area_id, service_code, service_name, category, description,
  status, last_serviced_at, next_service_at
)
SELECT area.id, service.service_code, service.service_name, service.category,
       service.description, service.status,
       CURRENT_TIMESTAMP - (service.last_days || ' days')::interval,
       CURRENT_TIMESTAMP + (service.next_days || ' days')::interval
FROM service_areas area
CROSS JOIN (VALUES
  ('toilet_cleaning', 'Toilet cleaning', 'sanitation', 'Community facilities are cleaned on a regular schedule.', 'available', 0, 1),
  ('waste_collection', 'Waste collection', 'waste', 'Doorstep collection is planned for your street this week.', 'scheduled', 1, 2),
  ('drain_maintenance', 'Drain maintenance', 'drainage', 'Flag blocked drains or standing water for the field team.', 'available', 2, 7)
) AS service(service_code, service_name, category, description, status, last_days, next_days)
WHERE area.area_code = 'GREENFIELD-W06'
ON CONFLICT (service_area_id, service_code) DO UPDATE SET
  service_name = EXCLUDED.service_name, category = EXCLUDED.category,
  description = EXCLUDED.description, status = EXCLUDED.status,
  last_serviced_at = EXCLUDED.last_serviced_at,
  next_service_at = EXCLUDED.next_service_at, is_active = TRUE;
