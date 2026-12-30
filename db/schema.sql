
CREATE TABLE IF NOT EXISTS customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    company VARCHAR(150) NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'INACTIVE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS customers_email_unique
ON customers (LOWER(email));


CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    sku VARCHAR(50) NOT NULL UNIQUE,
    description TEXT,
    category VARCHAR(100),
    price NUMERIC(12, 2) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'INACTIVE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT products_price_positive
    CHECK (price >= 0)
);

CREATE TABLE IF NOT EXISTS product_price_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL
        REFERENCES products(id) ON DELETE CASCADE,
    old_price NUMERIC(12, 2) NOT NULL,
    new_price NUMERIC(12, 2) NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL
        REFERENCES products(id) ON DELETE CASCADE,
    warehouse VARCHAR(150) NOT NULL,
    on_hand_quantity INTEGER NOT NULL DEFAULT 0,
    available_quantity INTEGER NOT NULL DEFAULT 0,
    reserved_quantity INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT inventory_on_hand_nonnegative
        CHECK (on_hand_quantity >= 0),

    CONSTRAINT inventory_available_nonnegative
        CHECK (available_quantity >= 0),

    CONSTRAINT inventory_reserved_nonnegative
        CHECK (reserved_quantity >= 0),

    CONSTRAINT inventory_stock_consistency
        CHECK (available_quantity + reserved_quantity = on_hand_quantity),

    CONSTRAINT inventory_product_warehouse_unique
        UNIQUE (product_id, warehouse)
);


CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL
        CHECK (role IN ('ADMIN', 'DISTRIBUTOR')),
    customer_id UUID REFERENCES customers(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


CREATE INDEX IF NOT EXISTS products_category_idx
ON products(category);

CREATE INDEX IF NOT EXISTS products_status_idx
ON products(status);

CREATE INDEX IF NOT EXISTS inventory_product_id_idx
ON inventory(product_id);

CREATE INDEX IF NOT EXISTS inventory_warehouse_idx
ON inventory(warehouse);


CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    customer_id UUID NOT NULL
        REFERENCES customers(id),

    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN (
            'PENDING',
            'CONFIRMED',
            'SHIPPED',
            'DELIVERED',
            'CANCELLED'
        )),

    total_amount NUMERIC(14, 2) NOT NULL
        CHECK (total_amount >= 0),

    idempotency_key VARCHAR(255),

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);


CREATE UNIQUE INDEX IF NOT EXISTS orders_customer_id_idempotency_key_idx
ON orders (customer_id, idempotency_key)
WHERE idempotency_key IS NOT NULL;


CREATE TABLE IF NOT EXISTS order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL
        REFERENCES orders(id) ON DELETE CASCADE,

    product_id UUID NOT NULL
        REFERENCES products(id),

    quantity INTEGER NOT NULL
        CHECK (quantity > 0),

    unit_price NUMERIC(12, 2) NOT NULL
        CHECK (unit_price >= 0),

    total_price NUMERIC(14, 2) NOT NULL
        CHECK (total_price >= 0)
);


CREATE INDEX IF NOT EXISTS orders_customer_id_idx
ON orders(customer_id);

CREATE INDEX IF NOT EXISTS orders_status_idx
ON orders(status);

CREATE INDEX IF NOT EXISTS order_items_order_id_idx
ON order_items(order_id);

CREATE INDEX IF NOT EXISTS order_items_product_id_idx
ON order_items(product_id);


CREATE TABLE IF NOT EXISTS order_item_inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_item_id UUID NOT NULL
        REFERENCES order_items(id) ON DELETE CASCADE,

    inventory_id UUID NOT NULL
        REFERENCES inventory(id),

    quantity INTEGER NOT NULL
        CHECK (quantity > 0),

    CONSTRAINT order_item_inventory_unique
        UNIQUE (order_item_id, inventory_id)
);


CREATE TABLE IF NOT EXISTS sync_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    type VARCHAR(20) NOT NULL
        CHECK (type IN ('PRODUCTS', 'INVENTORY')),

    status VARCHAR(20) NOT NULL
        CHECK (status IN (
            'QUEUED',
            'RUNNING',
            'SUCCESS',
            'PARTIAL',
            'FAILED'
        )),

    fetched INTEGER NOT NULL DEFAULT 0,
    saved INTEGER NOT NULL DEFAULT 0,
    skipped INTEGER NOT NULL DEFAULT 0,

    errors JSONB NOT NULL DEFAULT '[]'::jsonb,

    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at TIMESTAMPTZ
);


CREATE UNIQUE INDEX IF NOT EXISTS sync_runs_active_type_unique
ON sync_runs(type)
WHERE status IN ('QUEUED', 'RUNNING');


CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    entity_type VARCHAR(50) NOT NULL,
    entity_id UUID NOT NULL,
    action VARCHAR(100) NOT NULL,
    actor_id UUID,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT audit_logs_entity_action_unique
        UNIQUE (entity_type, entity_id, action)
);


CREATE INDEX IF NOT EXISTS audit_logs_entity_id_idx
ON audit_logs(entity_id);


CREATE TABLE IF NOT EXISTS order_outbox (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    order_id UUID NOT NULL
        REFERENCES orders(id) ON DELETE CASCADE,

    event_type VARCHAR(100) NOT NULL DEFAULT 'ORDER_CREATED',

    payload JSONB NOT NULL,

    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')),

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
