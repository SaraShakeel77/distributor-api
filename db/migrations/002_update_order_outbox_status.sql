ALTER TABLE order_outbox
DROP CONSTRAINT IF EXISTS order_outbox_status_check;

ALTER TABLE order_outbox
ADD CONSTRAINT order_outbox_status_check
CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'));