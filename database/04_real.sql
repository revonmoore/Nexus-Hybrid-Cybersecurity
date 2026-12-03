-- Real-telemetry + security tables. Run after 03_noc.sql. Safe to run more than once. MySQL 8.0+.
ALTER TABLE noc_events MODIFY source ENUM('demo','manual','syslog','probe','worker','sensor','waf') NOT NULL DEFAULT 'manual';

CREATE TABLE IF NOT EXISTS noc_traffic_samples (
  sample_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sampled_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  rx_bps BIGINT UNSIGNED NOT NULL DEFAULT 0,
  tx_bps BIGINT UNSIGNED NOT NULL DEFAULT 0,
  established INT UNSIGNED NOT NULL DEFAULT 0,
  listening INT UNSIGNED NOT NULL DEFAULT 0,
  time_wait INT UNSIGNED NOT NULL DEFAULT 0,
  remote_hosts INT UNSIGNED NOT NULL DEFAULT 0,
  public_remote INT UNSIGNED NOT NULL DEFAULT 0,
  cpu_percent DECIMAL(5,2) NULL,
  mem_percent DECIMAL(5,2) NULL,
  INDEX idx_sample_time (sampled_at)
) ENGINE=InnoDB;

-- Current connection table of the monitored host (replaced on every sensor cycle).
CREATE TABLE IF NOT EXISTS noc_connections (
  conn_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  proto VARCHAR(6) NOT NULL,
  local_addr VARCHAR(45) NOT NULL, local_port INT UNSIGNED NOT NULL,
  remote_addr VARCHAR(45) NOT NULL, remote_port INT UNSIGNED NOT NULL,
  state VARCHAR(16) NOT NULL DEFAULT '',
  pid INT UNSIGNED NULL, process VARCHAR(80) NOT NULL DEFAULT '',
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  risky BOOLEAN NOT NULL DEFAULT FALSE,
  seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_conn_remote (remote_addr)
) ENGINE=InnoDB;

-- Listening ports. approved=FALSE means a new listener nobody has reviewed.
CREATE TABLE IF NOT EXISTS noc_listeners (
  listener_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  proto VARCHAR(6) NOT NULL, bind_addr VARCHAR(45) NOT NULL, port INT UNSIGNED NOT NULL,
  process VARCHAR(80) NOT NULL DEFAULT '',
  approved BOOLEAN NOT NULL DEFAULT FALSE,
  first_seen TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_listener (proto, bind_addr, port)
) ENGINE=InnoDB;

-- Enforced by the API hardening layer on every request.
CREATE TABLE IF NOT EXISTS noc_blocklist (
  ip VARCHAR(45) PRIMARY KEY,
  reason VARCHAR(200) NOT NULL DEFAULT '',
  banned_by VARCHAR(80) NOT NULL DEFAULT 'waf',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NULL,
  INDEX idx_block_exp (expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS noc_targets (
  target_id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  host VARCHAR(120) NOT NULL UNIQUE,
  label VARCHAR(80) NOT NULL DEFAULT '',
  enabled BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB;
