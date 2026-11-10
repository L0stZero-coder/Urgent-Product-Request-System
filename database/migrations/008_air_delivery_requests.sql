USE wye_task_platform;

CREATE TABLE IF NOT EXISTS air_request_submission_lock (
  id TINYINT UNSIGNED PRIMARY KEY
) ENGINE=InnoDB;
INSERT IGNORE INTO air_request_submission_lock (id) VALUES (1);

CREATE TABLE IF NOT EXISTS air_requests (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  product VARCHAR(160) NOT NULL,
  specification VARCHAR(160) NOT NULL,
  specification_key BINARY(32) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  reason VARCHAR(1000) NOT NULL,
  notes VARCHAR(2000) NOT NULL,
  submitted_by BIGINT UNSIGNED NOT NULL,
  submission_key CHAR(36) NOT NULL,
  submitted_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  status ENUM('pending', 'completed') NOT NULL DEFAULT 'pending',
  status_changed_by BIGINT UNSIGNED NOT NULL,
  status_changed_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY (submitted_by, submission_key),
  KEY (specification_key),
  FOREIGN KEY (submitted_by) REFERENCES users(id),
  FOREIGN KEY (status_changed_by) REFERENCES users(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS air_request_duplicates (
  request_id BIGINT UNSIGNED NOT NULL,
  earlier_request_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (request_id, earlier_request_id),
  FOREIGN KEY (request_id) REFERENCES air_requests(id),
  FOREIGN KEY (earlier_request_id) REFERENCES air_requests(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS air_request_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id BIGINT UNSIGNED NOT NULL,
  actor_id BIGINT UNSIGNED NOT NULL,
  actor_name VARCHAR(100) NOT NULL,
  action ENUM('submitted', 'status_changed', 'duplicate_linked') NOT NULL,
  previous_status ENUM('pending', 'completed') NULL,
  new_status ENUM('pending', 'completed') NULL,
  occurred_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY (request_id, id),
  FOREIGN KEY (request_id) REFERENCES air_requests(id),
  FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB;
