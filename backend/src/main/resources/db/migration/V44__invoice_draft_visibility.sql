-- A draft that was cancelled before publication must stay private.
ALTER TABLE rental_invoices ADD COLUMN cancelled_as_draft BOOLEAN NOT NULL DEFAULT FALSE;
