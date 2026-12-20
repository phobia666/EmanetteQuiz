-- Migration 005_attempt_violations.sql
-- Records participant browser-level integrity events (fullscreen exit, visibility loss, shortcuts)

CREATE TABLE IF NOT EXISTS attempt_violations (
  id INT AUTO_INCREMENT PRIMARY KEY,
  attempt_id CHAR(36) NOT NULL,
  participant_id CHAR(36) NOT NULL,
  event_type VARCHAR(50) NOT NULL,
  detail VARCHAR(255) NULL,
  occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_attempt_violations_attempt (attempt_id),
  FOREIGN KEY (attempt_id) REFERENCES attempts(id) ON DELETE CASCADE,
  FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE
);
