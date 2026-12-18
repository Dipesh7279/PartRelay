UPDATE inventory_items SET unit = 'pcs'
  WHERE LOWER(TRIM(unit)) IN ('pc', 'pcs', 'piece', 'pieces', 'ea', 'each');

ALTER TABLE inventory_items DROP INDEX inventory_identity,
  ADD UNIQUE KEY inventory_identity (organization_id, manufacturer_key, part_key, unit);

ALTER TABLE supplier_offers ADD COLUMN closed_at DATETIME(3) NULL;

CREATE TABLE IF NOT EXISTS inventory_revision_changes (
  inventory_id INT UNSIGNED NOT NULL,
  previous_revision INT UNSIGNED NOT NULL,
  changed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (inventory_id, previous_revision),
  FOREIGN KEY (inventory_id) REFERENCES inventory_items(id) ON DELETE CASCADE
) ENGINE=InnoDB;
