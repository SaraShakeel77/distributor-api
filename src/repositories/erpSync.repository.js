const pool = require("../config/db");
const AppError = require("../Errors/AppError");

// Insert new ERP products or update ERP-owned category only
const upsertProduct = async (product) => {
    const query = `
        INSERT INTO products (
            sku,
            name,
            category,
            price,
            status
        )
        VALUES ($1, $2, $3, $4, 'ACTIVE')
        ON CONFLICT (sku)
        DO UPDATE SET
            category = EXCLUDED.category,
            updated_at = NOW()
        RETURNING id, sku;
    `;

    const values = [
        product.sku,
        product.name,
        product.category,
        product.price,
    ];

    const result = await pool.query(query, values);

    return result.rows[0];
};

// Insert or update ERP inventory
const upsertInventory = async (inventory) => {
    const query = `
        INSERT INTO inventory (
            product_id,
            warehouse,
            on_hand_quantity,
            available_quantity,
            reserved_quantity
        )
        SELECT
            p.id,
            $2,
            $3,
            $3,
            0
        FROM products p
        WHERE p.sku = $1
        ON CONFLICT (product_id, warehouse)
        DO UPDATE SET
            on_hand_quantity = EXCLUDED.on_hand_quantity,
            available_quantity =
                EXCLUDED.on_hand_quantity - inventory.reserved_quantity,
            updated_at = NOW()
        WHERE EXCLUDED.on_hand_quantity >= inventory.reserved_quantity
        RETURNING *;
    `;

    const values = [
        inventory.sku,
        inventory.warehouse,
        inventory.availableQuantity,
    ];

    const result = await pool.query(query, values);

    if (result.rowCount === 0) {
        throw new Error(
            `Product not found or ERP stock is below reserved stock: ${inventory.sku}`
        );
    }

    return result.rows[0];
};

// Create a queued sync run
const createQueuedSyncRun = async (type) => {
    try {
        const result = await pool.query(
            `INSERT INTO sync_runs (type, status)
             VALUES ($1, 'QUEUED')
             RETURNING *`,
            [type]
        );

        return result.rows[0];
    } catch (error) {
        if (error.code === "23505") {
            throw new AppError(
                `A ${type.toLowerCase()} sync is already queued or running`,
                409,
                "SYNC_ALREADY_RUNNING"
            );
        }

        throw error;
    }
};

// Mark sync as running
const markSyncRunRunning = async (id) => {
    const result = await pool.query(
        `UPDATE sync_runs
         SET status = 'RUNNING',
             started_at = NOW()
         WHERE id = $1
           AND status = 'QUEUED'
         RETURNING *`,
        [id]
    );

    return result.rows[0];
};

// Save sync result and individual errors
const completeSyncRun = async ({
    id,
    status,
    fetched,
    saved,
    skipped,
    errors,
}) => {
    const result = await pool.query(
        `UPDATE sync_runs
         SET status = $2,
             fetched = $3,
             saved = $4,
             skipped = $5,
             errors = $6,
             completed_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
            id,
            status,
            fetched,
            saved,
            skipped,
            JSON.stringify(errors),
        ]
    );

    return result.rows[0];
};

// Mark sync as failed
const failSyncRun = async (id, error) => {
    const result = await pool.query(
        `UPDATE sync_runs
         SET status = 'FAILED',
             errors = errors || $2::jsonb,
             completed_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
            id,
            JSON.stringify([{
                message: error.message || "ERP sync failed",
            }]),
        ]
    );

    return result.rows[0];
};

module.exports = {
    upsertProduct,
    upsertInventory,
    createQueuedSyncRun,
    markSyncRunRunning,
    completeSyncRun,
    failSyncRun,
};