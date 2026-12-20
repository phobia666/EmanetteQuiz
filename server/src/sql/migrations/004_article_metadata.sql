-- Migration 004_article_metadata.sql
-- Adds slug, description, display_order, image_path to quizzes
-- Adds unique question position within an article and unique option position within a question

ALTER TABLE quizzes
  ADD COLUMN slug VARCHAR(120) NULL AFTER article_number,
  ADD COLUMN description TEXT NULL AFTER instructions,
  ADD COLUMN display_order INT NULL AFTER time_per_question,
  ADD COLUMN image_path VARCHAR(255) NULL AFTER display_order,
  ADD UNIQUE KEY uniq_quiz_slug (slug),
  ADD UNIQUE KEY uniq_quiz_image (image_path);

ALTER TABLE questions
  ADD UNIQUE KEY uniq_quiz_question_position (quiz_id, position);

ALTER TABLE options
  ADD UNIQUE KEY uniq_question_option_position (question_id, position);
