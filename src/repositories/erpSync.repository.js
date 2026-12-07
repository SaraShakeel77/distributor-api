
const pool = require("../config/db");

// Insert or update ERP products
const upsertProduct = async (product) => {
    const query = `
        INSERT INTO products (sku, name, category, price, status)
        VALUES ($1, $2, $3, $4, 'ACTIVE')
        ON CONFLICT (sku)
        DO UPDATE SET
            name = EXCLUDED.name,
            category = EXCLUDED.category,
            price = EXCLUDED.price,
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
            available_quantity
        )
        SELECT
            p.id,
            $2,
            $3
        FROM products p
        WHERE p.sku = $1
        ON CONFLICT (product_id, warehouse)
        DO UPDATE SET
            available_quantity = EXCLUDED.available_quantity
        RETURNING *;
    `;

    const values = [
        inventory.sku,
        inventory.warehouse,
        inventory.availableQuantity,
    ];

   const result = await pool.query(query, values);

if (result.rowCount === 0) {
    throw new Error(`Product not found for SKU: ${inventory.sku}`);
}

return result.rows[0];
};



// Save ERP sync execution details

const createSyncRun = async ({
    type,
    status,
    fetchedCount,
    savedCount,
    skippedCount,
    startTime,
    endTime,
}) => {
    const query = `
        INSERT INTO sync_runs (
            type,
            status,
            fetched,
            saved,
            skipped,
            started_at,
            completed_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING *;
    `;

    const values = [
        type,
        status,
        fetchedCount,
        savedCount,
        skippedCount,
        startTime,
        endTime,
    ];

    const result = await pool.query(query, values);

    return result.rows[0];
};


module.exports = {
    upsertProduct,
    upsertInventory,
    createSyncRun,
};
