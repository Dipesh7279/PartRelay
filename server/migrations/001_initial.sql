CREATE TABLE IF NOT EXISTS organizations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  type ENUM('FACTORY','DEALER','WORKSHOP') NOT NULL,
  cluster VARCHAR(60) NOT NULL,
  latitude DECIMAL(8,5) NOT NULL,
  longitude DECIMAL(8,5) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  organization_id INT UNSIGNED NOT NULL,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(80) NOT NULL,
  role ENUM('FACTORY','SUPPLIER') NOT NULL,
  FOREIGN KEY (organization_id) REFERENCES organizations(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventory_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  organization_id INT UNSIGNED NOT NULL,
  manufacturer VARCHAR(80) NOT NULL,
  manufacturer_key VARCHAR(80) COLLATE utf8mb4_bin NOT NULL,
  part_number VARCHAR(90) NOT NULL,
  part_key VARCHAR(90) COLLATE utf8mb4_bin NOT NULL,
  category ENUM('BEARING','SENSOR','BELT','VALVE') NOT NULL,
  description VARCHAR(240) NOT NULL,
  specs JSON NOT NULL,
  unit VARCHAR(20) NOT NULL,
  stock_quantity INT UNSIGNED NOT NULL,
  reserved_quantity INT UNSIGNED NOT NULL DEFAULT 0,
  item_condition ENUM('NEW','UNUSED_SPARE','REFURBISHED','USED') NOT NULL,
  unit_price DECIMAL(12,2),
  location VARCHAR(140) NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT FALSE,
  availability ENUM('ACTIVE','UNAVAILABLE') NOT NULL DEFAULT 'ACTIVE',
  revision INT UNSIGNED NOT NULL DEFAULT 1,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  verified_at DATETIME(3),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  UNIQUE KEY inventory_identity (organization_id, manufacturer_key, part_key),
  KEY inventory_discovery (is_shared, category, part_key),
  CONSTRAINT stock_covers_holds CHECK (stock_quantity >= reserved_quantity)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS spare_part_requests (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  organization_id INT UNSIGNED NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  manufacturer VARCHAR(80),
  manufacturer_key VARCHAR(80) COLLATE utf8mb4_bin,
  part_number VARCHAR(90),
  part_key VARCHAR(90) COLLATE utf8mb4_bin,
  category ENUM('BEARING','SENSOR','BELT','VALVE') NOT NULL,
  description VARCHAR(240) NOT NULL,
  specs JSON NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  urgency ENUM('CRITICAL','HIGH','STANDARD') NOT NULL,
  required_by DATETIME(3) NOT NULL,
  downtime_hourly_cost DECIMAL(12,2),
  baseline_hours DECIMAL(8,2),
  state ENUM('OPEN','AWAITING_CONFIRMATION','SOURCING_IN_PROGRESS','FULFILLED','CANCELLED') NOT NULL DEFAULT 'OPEN',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  receipt_at DATETIME(3),
  restart_at DATETIME(3),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  KEY requests_org_state (organization_id, state, created_at),
  CHECK (quantity > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS supplier_offers (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED NOT NULL,
  inventory_id INT UNSIGNED NOT NULL,
  inventory_revision INT UNSIGNED NOT NULL,
  requested_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  state ENUM('PENDING','CONFIRMED','DENIED','EXPIRED') NOT NULL DEFAULT 'PENDING',
  expires_at DATETIME(3) NOT NULL,
  responded_by INT UNSIGNED,
  responded_at DATETIME(3),
  confirmed_quantity INT UNSIGNED,
  item_condition ENUM('NEW','UNUSED_SPARE','REFURBISHED','USED'),
  available_from DATETIME(3),
  handoff_method ENUM('PICKUP','DELIVERY','EITHER'),
  unit_price DECIMAL(12,2),
  supplier_note VARCHAR(600),
  verified_by INT UNSIGNED,
  verified_at DATETIME(3),
  verification_note VARCHAR(600),
  FOREIGN KEY (request_id) REFERENCES spare_part_requests(id),
  FOREIGN KEY (inventory_id) REFERENCES inventory_items(id),
  FOREIGN KEY (responded_by) REFERENCES users(id),
  FOREIGN KEY (verified_by) REFERENCES users(id),
  KEY offers_request_inventory (request_id, inventory_id, id),
  KEY offers_inventory_history (inventory_id, requested_at),
  CHECK (confirmed_quantity IS NULL OR confirmed_quantity > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS reservations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED NOT NULL,
  offer_id INT UNSIGNED NOT NULL,
  inventory_id INT UNSIGNED NOT NULL,
  created_by INT UNSIGNED NOT NULL,
  idempotency_key VARCHAR(80) COLLATE utf8mb4_bin NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  handoff_method ENUM('PICKUP','DELIVERY') NOT NULL,
  state ENUM('RESERVED','READY','DISPATCHED','RECEIVED','CANCELLED','EXPIRED') NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (request_id) REFERENCES spare_part_requests(id),
  FOREIGN KEY (offer_id) REFERENCES supplier_offers(id),
  FOREIGN KEY (inventory_id) REFERENCES inventory_items(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  UNIQUE KEY reservation_submission (request_id, idempotency_key),
  KEY reservation_state_expiry (state, expires_at),
  KEY reservation_inventory (inventory_id),
  CHECK (quantity > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS activity_events (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id INT UNSIGNED,
  organization_id INT UNSIGNED NOT NULL,
  actor_id INT UNSIGNED,
  event_type VARCHAR(45) NOT NULL,
  message VARCHAR(500) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (request_id) REFERENCES spare_part_requests(id),
  FOREIGN KEY (organization_id) REFERENCES organizations(id),
  FOREIGN KEY (actor_id) REFERENCES users(id),
  KEY events_request_time (request_id, created_at, id),
  KEY events_organization_time (organization_id, created_at)
) ENGINE=InnoDB;
