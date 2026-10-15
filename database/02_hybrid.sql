-- Additive migration: never drops existing tables or records.
CREATE DATABASE IF NOT EXISTS nexus_cybersecurity_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE nexus_cybersecurity_db;
CREATE TABLE IF NOT EXISTS nexus_hybrid_users (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 email VARCHAR(255) NOT NULL UNIQUE,display_name VARCHAR(100) NOT NULL,
 password_hash VARCHAR(255) NOT NULL,
 role ENUM('user','SecurityAnalyst','Auditor','SuperAdmin') NOT NULL DEFAULT 'user',
 account_status ENUM('active','disabled') NOT NULL DEFAULT 'active',
 mfa_secret VARCHAR(128) NULL,mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
 failed_attempts INT UNSIGNED NOT NULL DEFAULT 0,locked_until DATETIME NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,last_seen_at DATETIME NULL
);
CREATE TABLE IF NOT EXISTS nexus_hybrid_sessions (
 token_hash CHAR(64) PRIMARY KEY,user_id BIGINT UNSIGNED NOT NULL,expires_at DATETIME NOT NULL,
 FOREIGN KEY(user_id) REFERENCES nexus_hybrid_users(id) ON DELETE CASCADE,INDEX(expires_at)
);
CREATE TABLE IF NOT EXISTS monitored_devices (
 device_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,hostname VARCHAR(120) NOT NULL UNIQUE,
 ip_address VARCHAR(45) NOT NULL,mac_address VARCHAR(17) NULL,
 hardware_type ENUM('Router','Switch','Access Point','Firewall','Server','Workstation','Other') NOT NULL,
 vendor VARCHAR(120) DEFAULT '',location VARCHAR(160) DEFAULT '',
 status ENUM('Unknown','Online','Offline','Maintenance') NOT NULL DEFAULT 'Unknown',
 source ENUM('manual','demo','icmp','snmp','api') NOT NULL DEFAULT 'manual',
 monitoring_enabled BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_device_ip(ip_address),INDEX idx_device_status(status)
);
CREATE TABLE IF NOT EXISTS device_interfaces (
 interface_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,device_id BIGINT UNSIGNED NOT NULL,
 interface_name VARCHAR(120) NOT NULL,mac_address VARCHAR(17),ip_address VARCHAR(45),
 status VARCHAR(20) DEFAULT 'Unknown',speed_mbps INT UNSIGNED NULL,
 FOREIGN KEY(device_id) REFERENCES monitored_devices(device_id) ON DELETE CASCADE,
 UNIQUE KEY idx_device_interface(device_id,interface_name)
);
CREATE TABLE IF NOT EXISTS topology_links (
 link_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,source_device_id BIGINT UNSIGNED NOT NULL,target_device_id BIGINT UNSIGNED NOT NULL,
 label VARCHAR(100) DEFAULT '',source ENUM('manual','demo','discovered') DEFAULT 'manual',
 FOREIGN KEY(source_device_id) REFERENCES monitored_devices(device_id) ON DELETE CASCADE,
 FOREIGN KEY(target_device_id) REFERENCES monitored_devices(device_id) ON DELETE CASCADE,
 UNIQUE KEY idx_link(source_device_id,target_device_id)
);
CREATE TABLE IF NOT EXISTS network_metrics (
 metric_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,device_id BIGINT UNSIGNED NOT NULL,
 measured_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
 availability BOOLEAN NULL,latency_ms DECIMAL(9,2) NULL,bandwidth_in_bps BIGINT UNSIGNED NULL,
 bandwidth_out_bps BIGINT UNSIGNED NULL,cpu_percent DECIMAL(5,2) NULL,memory_percent DECIMAL(5,2) NULL,
 source ENUM('demo','icmp','snmp','api') NOT NULL DEFAULT 'demo',
 FOREIGN KEY(device_id) REFERENCES monitored_devices(device_id) ON DELETE CASCADE,
 INDEX idx_metrics_device_time(device_id,measured_at)
);
CREATE TABLE IF NOT EXISTS security_incidents (
 incident_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,device_id BIGINT UNSIGNED NULL,
 severity_level ENUM('Info','Warning','Critical') NOT NULL,
 signature_rule VARCHAR(120) NOT NULL,source_ip VARCHAR(45) NULL,target_port INT UNSIGNED NULL,
 event_code VARCHAR(80) NULL,payload_snippet VARCHAR(500) NULL,
 status ENUM('Open','Investigating','Resolved') NOT NULL DEFAULT 'Open',
 source ENUM('demo','manual','syslog','webhook') NOT NULL DEFAULT 'manual',
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(device_id) REFERENCES monitored_devices(device_id) ON DELETE SET NULL,
 INDEX idx_severity_time(severity_level,created_at),INDEX idx_source_ip(source_ip),INDEX idx_event_code(event_code)
);
CREATE TABLE IF NOT EXISTS security_policies (
 policy_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,policy_name VARCHAR(120) NOT NULL,
 policy_type ENUM('allow','block','scan_schedule','rule') NOT NULL,
 target VARCHAR(255) NOT NULL,enabled BOOLEAN NOT NULL DEFAULT FALSE,
 application_status ENUM('Draft','Pending','Applied') NOT NULL DEFAULT 'Draft',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS nexus_hybrid_tickets (
 ticket_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,subject VARCHAR(160) NOT NULL,
 description TEXT NOT NULL,status ENUM('Open','In Progress','Resolved') NOT NULL DEFAULT 'Open',
 created_by BIGINT UNSIGNED NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(created_by) REFERENCES nexus_hybrid_users(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS compliance_audit_logs (
 log_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id BIGINT UNSIGNED NULL,
 action_taken VARCHAR(120) NOT NULL,origin_ip VARCHAR(45) NULL,details VARCHAR(500),
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_audit_created(created_at),INDEX idx_audit_actor(user_id,created_at)
);
CREATE TABLE IF NOT EXISTS nexus_hybrid_visits (
 visit_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,visit_type ENUM('guest','registered') NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS nexus_hybrid_ai_history (
 message_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,user_id BIGINT UNSIGNED NOT NULL,
 question TEXT NOT NULL,answer TEXT NOT NULL,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(user_id) REFERENCES nexus_hybrid_users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS nexus_network_events (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,event_type VARCHAR(120),source VARCHAR(80),destination VARCHAR(80),
 protocol VARCHAR(40),severity VARCHAR(20),status VARCHAR(20),is_simulated BOOLEAN DEFAULT FALSE,created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_network_event_time(created_at)
);
CREATE TABLE IF NOT EXISTS nexus_system_activity (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,activity_type VARCHAR(100),component VARCHAR(80),status VARCHAR(40),description VARCHAR(400),created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
-- Keep append-only audit permissions in production; application intentionally provides no UPDATE or DELETE endpoint.
-- Monthly partitioning should be introduced for high-volume standalone telemetry tables after measuring workload;
-- MySQL partitioned InnoDB tables cannot use foreign keys.
