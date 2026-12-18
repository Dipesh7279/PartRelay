ALTER TABLE spare_part_requests
  ADD COLUMN supersedes_request_id INT UNSIGNED NULL,
  ADD UNIQUE KEY one_request_successor (supersedes_request_id),
  ADD FOREIGN KEY (supersedes_request_id) REFERENCES spare_part_requests(id) ON DELETE SET NULL;
