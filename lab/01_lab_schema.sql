-- Execute in MySQL Workbench for the isolated educational lab.
-- Do not use your production users, sessions, or account credentials here.
CREATE DATABASE IF NOT EXISTS nexus_training_lab;
USE nexus_training_lab;
CREATE TABLE IF NOT EXISTS demo_accounts (
 id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(40) NOT NULL UNIQUE,
 demo_password VARCHAR(80) NOT NULL
);
INSERT IGNORE INTO demo_accounts(username,demo_password) VALUES ('admin','admin123'),('student','student123');
CREATE TABLE IF NOT EXISTS injection_results (
 id INT AUTO_INCREMENT PRIMARY KEY,mode ENUM('vulnerable','secure') NOT NULL,
 username_input VARCHAR(200),accepted BOOLEAN NOT NULL,tested_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
-- For stronger isolation create a dedicated restricted database user in Workbench:
-- CREATE USER 'nexus_lab'@'localhost' IDENTIFIED BY '<strong-lab-only-password>';
-- GRANT SELECT ON nexus_training_lab.demo_accounts TO 'nexus_lab'@'localhost';
-- GRANT INSERT, SELECT ON nexus_training_lab.injection_results TO 'nexus_lab'@'localhost';
