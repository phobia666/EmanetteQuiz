CREATE DATABASE IF NOT EXISTS quizapp CHARACTER SET utf8mb4;
USE quizapp;

CREATE TABLE IF NOT EXISTS quizzes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  article_number INT NULL,
  slug VARCHAR(120) NULL,
  title VARCHAR(200) NOT NULL,
  instructions TEXT,
  description TEXT NULL,
  time_per_question INT NOT NULL DEFAULT 30,
  display_order INT NULL,
  image_path VARCHAR(255) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_article_number (article_number),
  UNIQUE KEY uniq_quiz_slug (slug),
  UNIQUE KEY uniq_quiz_image (image_path)
);

CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  quiz_id INT NOT NULL,
  title VARCHAR(255) NOT NULL,
  position INT NOT NULL,
  UNIQUE KEY uniq_quiz_category_position (quiz_id, position),
  FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE
);

-- correct_answer JSON:
--   single/truefalse -> [optionId]
--   multiple         -> [optionId, optionId, ...]
--   text             -> ["accepted answer", "another accepted answer"]
CREATE TABLE IF NOT EXISTS questions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  quiz_id INT NOT NULL,
  category_id INT NULL,
  text TEXT NOT NULL,
  type ENUM('single','multiple','truefalse','text') NOT NULL DEFAULT 'single',
  points INT NOT NULL DEFAULT 10,
  time_limit INT NULL,
  position INT NOT NULL,
  category_position INT NULL,
  correct_answer JSON NOT NULL,
  UNIQUE KEY uniq_quiz_question_position (quiz_id, position),
  FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS options (
  id INT AUTO_INCREMENT PRIMARY KEY,
  question_id INT NOT NULL,
  label VARCHAR(300) NOT NULL,
  position INT NOT NULL,
  UNIQUE KEY uniq_question_option_position (question_id, position),
  FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
);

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
