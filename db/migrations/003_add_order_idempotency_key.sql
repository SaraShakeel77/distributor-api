ALTER TABLE orders
ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(255);

CREATE UNIQUE INDEX IF NOT EXISTS orders_customer_id_idempotency_key_idx
ON orders (customer_id, idempotency_key)
WHERE idempotency_key IS NOT NULL;
