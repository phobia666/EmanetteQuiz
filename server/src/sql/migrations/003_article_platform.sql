-- Migration 003_article_platform.sql
-- Transitions from live session quiz to individual 8-article quiz platform

ALTER TABLE quizzes
  ADD COLUMN article_number INT NULL AFTER id,
  ADD UNIQUE KEY uniq_article_number (article_number);

CREATE TABLE IF NOT EXISTS participants (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  roll_number VARCHAR(60) NOT NULL,
  email VARCHAR(120) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  last_seen_at TIMESTAMP NULL,
  UNIQUE KEY uniq_participant_roll (roll_number)
);

CREATE TABLE IF NOT EXISTS attempts (
  id CHAR(36) PRIMARY KEY,
  participant_id CHAR(36) NOT NULL,
  quiz_id INT NOT NULL,
  status ENUM('in_progress','completed') NOT NULL DEFAULT 'in_progress',
  current_index INT NOT NULL DEFAULT 0,
  question_started_at DATETIME(3) NULL,
  question_ends_at DATETIME(3) NULL,
  total_points INT NOT NULL DEFAULT 0,
  total_time_ms INT NOT NULL DEFAULT 0,
  started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME(3) NULL,
  UNIQUE KEY uniq_participant_quiz (participant_id, quiz_id),
  FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE,
  FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS attempt_answers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  attempt_id CHAR(36) NOT NULL,
  question_id INT NOT NULL,
  answer JSON NULL,
  answered TINYINT(1) NOT NULL DEFAULT 0,
  is_correct TINYINT(1) NOT NULL DEFAULT 0,
  points INT NOT NULL DEFAULT 0,
  response_ms INT NOT NULL DEFAULT 0,
  UNIQUE KEY uniq_attempt_question (attempt_id, question_id),
  FOREIGN KEY (attempt_id) REFERENCES attempts(id) ON DELETE CASCADE,
  FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
);
