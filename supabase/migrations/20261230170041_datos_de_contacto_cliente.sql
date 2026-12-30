BEGIN;

ALTER TABLE perfumeria_panel.customers
  ADD COLUMN contact text NOT NULL DEFAULT '{}'
  CHECK (jsonb_typeof(contact::jsonb) = 'object');

COMMIT;
