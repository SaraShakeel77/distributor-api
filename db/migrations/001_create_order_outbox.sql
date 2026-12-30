
CREATE TABLE IF NOT EXISTS order_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL
        REFERENCES orders(id) ON DELETE CASCADE,

    event_type VARCHAR(100) NOT NULL
        DEFAULT 'ORDER_CREATED',

    payload JSONB NOT NULL,

    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED')),

    attempts INTEGER NOT NULL DEFAULT 0
        CHECK (attempts >= 0),

    last_error TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT order_outbox_order_event_unique
        UNIQUE (order_id, event_type)
);

CREATE INDEX IF NOT EXISTS order_outbox_pending_idx
ON order_outbox(status, created_at)
WHERE status = 'PENDING';
