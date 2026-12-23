CREATE DATABASE IF NOT EXISTS aquaalert_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE aquaalert_db;

CREATE TABLE IF NOT EXISTS users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(100) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS complaints (
  complaint_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  issue_type VARCHAR(50) NOT NULL,
  severity VARCHAR(20) NOT NULL DEFAULT 'Medium',
  description TEXT NOT NULL,
  location VARCHAR(255) NOT NULL,
  latitude DECIMAL(10, 7) NULL DEFAULT NULL,
  longitude DECIMAL(10, 7) NULL DEFAULT NULL,
  photo VARCHAR(255) NULL DEFAULT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Pending',
  resolution_note TEXT NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_complaints_user
    FOREIGN KEY (user_id) REFERENCES users(user_id)
    ON DELETE CASCADE
    ON UPDATE CASCADE,
  INDEX idx_complaints_user_created (user_id, created_at),
  INDEX idx_complaints_status (status),
  INDEX idx_complaints_issue_type (issue_type)
);
