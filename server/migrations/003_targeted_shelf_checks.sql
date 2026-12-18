ALTER TABLE organizations ADD COLUMN shelf_checks_enabled BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS shelf_checks (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED NOT NULL,
  supplier_organization_id INT UNSIGNED NOT NULL,
  invited_by INT UNSIGNED NOT NULL,
  state ENUM('PENDING','FOUND','UNAVAILABLE','CLOSED') NOT NULL DEFAULT 'PENDING',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at DATETIME(3) NOT NULL,
  responded_at DATETIME(3),
  UNIQUE KEY shelf_check_target (request_id, supplier_organization_id),
  KEY shelf_check_inbox (supplier_organization_id, state, expires_at),
  FOREIGN KEY (request_id) REFERENCES spare_part_requests(id),
  FOREIGN KEY (supplier_organization_id) REFERENCES organizations(id),
  FOREIGN KEY (invited_by) REFERENCES users(id)
) ENGINE=InnoDB;

ALTER TABLE supplier_offers ADD COLUMN shelf_check_id INT UNSIGNED NULL,
  ADD UNIQUE KEY one_offer_per_shelf_check (shelf_check_id),
  ADD FOREIGN KEY (shelf_check_id) REFERENCES shelf_checks(id);

ALTER TABLE reservations
  MODIFY state ENUM('RESERVED','READY','DISPATCHED','RECEIVED','CANCELLED','EXPIRED','DISPUTED','RECONCILED') NOT NULL,
  ADD COLUMN dispatched_at DATETIME(3) NULL,
  ADD COLUMN issue_reason VARCHAR(300) NULL,
  ADD COLUMN returned_quantity INT UNSIGNED NULL,
  ADD COLUMN reconciliation_note VARCHAR(300) NULL;
