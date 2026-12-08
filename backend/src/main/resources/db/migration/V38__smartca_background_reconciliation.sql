ALTER TABLE smartca_transactions ADD COLUMN next_check_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX idx_smartca_due_check ON smartca_transactions(next_check_at)
 WHERE sandbox = false AND status IN ('INITIATING', 'PENDING');
