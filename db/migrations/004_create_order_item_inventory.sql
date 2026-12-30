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

CREATE INDEX IF NOT EXISTS order_item_inventory_order_item_id_idx
ON order_item_inventory(order_item_id);

CREATE INDEX IF NOT EXISTS order_item_inventory_inventory_id_idx
ON order_item_inventory(inventory_id);
