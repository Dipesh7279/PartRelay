ALTER TABLE supplier_offers ADD COLUMN estimated_arrival_at DATETIME(3) NULL;

ALTER TABLE reservations
  ADD COLUMN cancelled_by_role ENUM('FACTORY','SUPPLIER') NULL,
  ADD COLUMN cancellation_reason VARCHAR(300) NULL;
