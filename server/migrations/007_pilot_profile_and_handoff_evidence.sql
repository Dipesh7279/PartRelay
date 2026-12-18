ALTER TABLE organizations ADD COLUMN capability_categories JSON NULL,
  ADD COLUMN working_hours VARCHAR(140) NULL;

ALTER TABLE reservations ADD COLUMN handoff_reference VARCHAR(120) NULL,
  ADD COLUMN receipt_evidence VARCHAR(300) NULL;
