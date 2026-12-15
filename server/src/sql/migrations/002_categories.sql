-- Migration 002_categories.sql
-- Adds categories table and category reference + per-category position on questions

CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  quiz_id INT NOT NULL,
  title VARCHAR(255) NOT NULL,
  position INT NOT NULL,
  UNIQUE KEY uniq_quiz_category_position (quiz_id, position),
  FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE
);

ALTER TABLE questions
  ADD COLUMN category_id INT NULL AFTER quiz_id,
  ADD COLUMN category_position INT NULL AFTER position,
  ADD CONSTRAINT fk_questions_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL;
