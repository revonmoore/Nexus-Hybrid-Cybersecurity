-- Nexus NOC schema. Requires MySQL 8.0+ (uses JSON columns and SKIP LOCKED). Safe to run more than once.
-- Run:  mysql -u root -p nexus_cybersecurity_db < database/03_noc.sql   (or:  npm run noc:setup)
CREATE TABLE IF NOT EXISTS noc_sites (
  site_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(12) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  city VARCHAR(80) NOT NULL DEFAULT '',
  country VARCHAR(80) NOT NULL DEFAULT '',
  latitude DECIMAL(8,5) NOT NULL,
  longitude DECIMAL(8,5) NOT NULL,
  is_hq BOOLEAN NOT NULL DEFAULT FALSE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS noc_device_ext (
  device_id BIGINT UNSIGNED PRIMARY KEY,
  site_id INT UNSIGNED NULL,
  role VARCHAR(40) NOT NULL DEFAULT '',
  rack VARCHAR(20) NOT NULL DEFAULT '',
  os_version VARCHAR(60) NOT NULL DEFAULT '',
  criticality TINYINT UNSIGNED NOT NULL DEFAULT 3,
  ports_total SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  ports_used SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_ext_device FOREIGN KEY (device_id) REFERENCES monitored_devices(device_id) ON DELETE CASCADE,
  CONSTRAINT fk_ext_site FOREIGN KEY (site_id) REFERENCES noc_sites(site_id) ON DELETE SET NULL,
  CONSTRAINT chk_ext_crit CHECK (criticality BETWEEN 1 AND 5),
  INDEX idx_ext_site (site_id)
) ENGINE=InnoDB;

-- Threat events. level: 1 minuscule, 2 low, 3 moderate, 4 high, 5 critical.
CREATE TABLE IF NOT EXISTS noc_events (
  event_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  device_id BIGINT UNSIGNED NULL,
  site_id INT UNSIGNED NULL,
  level TINYINT UNSIGNED NOT NULL,
  category VARCHAR(40) NOT NULL,
  message VARCHAR(300) NOT NULL,
  source ENUM('demo','manual','syslog','probe','worker') NOT NULL DEFAULT 'manual',
  status ENUM('open','acknowledged','resolved') NOT NULL DEFAULT 'open',
  ticket_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT chk_event_level CHECK (level BETWEEN 1 AND 5),
  CONSTRAINT fk_event_device FOREIGN KEY (device_id) REFERENCES monitored_devices(device_id) ON DELETE SET NULL,
  CONSTRAINT fk_event_site FOREIGN KEY (site_id) REFERENCES noc_sites(site_id) ON DELETE SET NULL,
  INDEX idx_event_status_level (status, level, created_at),
  INDEX idx_event_device (device_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS noc_tickets (
  ticket_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id BIGINT UNSIGNED NULL,
  device_id BIGINT UNSIGNED NULL,
  subject VARCHAR(160) NOT NULL,
  description TEXT NOT NULL,
  level TINYINT UNSIGNED NOT NULL DEFAULT 2,
  status ENUM('new','triaged','in_progress','resolved','closed') NOT NULL DEFAULT 'new',
  assignee VARCHAR(80) NULL,
  sla_due DATETIME NULL,
  escalated TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  resolved_at DATETIME NULL,
  CONSTRAINT chk_ticket_level CHECK (level BETWEEN 1 AND 5),
  CONSTRAINT fk_ticket_event FOREIGN KEY (event_id) REFERENCES noc_events(event_id) ON DELETE SET NULL,
  CONSTRAINT fk_ticket_device FOREIGN KEY (device_id) REFERENCES monitored_devices(device_id) ON DELETE SET NULL,
  INDEX idx_ticket_board (status, level, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS noc_ticket_activity (
  activity_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_id BIGINT UNSIGNED NOT NULL,
  actor VARCHAR(80) NOT NULL DEFAULT 'system',
  kind ENUM('created','status','assign','comment','escalate','note') NOT NULL,
  message VARCHAR(500) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_act_ticket FOREIGN KEY (ticket_id) REFERENCES noc_tickets(ticket_id) ON DELETE CASCADE,
  INDEX idx_act_ticket (ticket_id, created_at)
) ENGINE=InnoDB;

-- Work queue. priority 1..5, higher number = more urgent. Workers claim rows with FOR UPDATE SKIP LOCKED.
CREATE TABLE IF NOT EXISTS noc_jobs (
  job_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  queue VARCHAR(40) NOT NULL DEFAULT 'default',
  type VARCHAR(60) NOT NULL,
  payload JSON NULL,
  priority TINYINT UNSIGNED NOT NULL DEFAULT 3,
  status ENUM('queued','processing','done','failed') NOT NULL DEFAULT 'queued',
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  max_attempts TINYINT UNSIGNED NOT NULL DEFAULT 3,
  run_after DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  locked_by VARCHAR(60) NULL,
  locked_at DATETIME(3) NULL,
  last_error VARCHAR(500) NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  finished_at DATETIME(3) NULL,
  CONSTRAINT chk_job_priority CHECK (priority BETWEEN 1 AND 5),
  INDEX idx_job_pick (status, run_after, priority, job_id),
  INDEX idx_job_queue (queue, status)
) ENGINE=InnoDB;

-- Dead-letter / error queue: jobs that exhausted their retries land here for a human to requeue or dismiss.
CREATE TABLE IF NOT EXISTS noc_error_queue (
  error_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  job_id BIGINT UNSIGNED NULL,
  queue VARCHAR(40) NOT NULL,
  type VARCHAR(60) NOT NULL,
  payload JSON NULL,
  priority TINYINT UNSIGNED NOT NULL DEFAULT 3,
  error_message VARCHAR(500) NOT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('unresolved','requeued','dismissed') NOT NULL DEFAULT 'unresolved',
  failed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME NULL,
  resolved_by VARCHAR(80) NULL,
  INDEX idx_err_status (status, failed_at)
) ENGINE=InnoDB;
