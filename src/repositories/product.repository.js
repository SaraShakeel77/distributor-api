
const pool = require("../config/db");

// Convert PostgreSQL snake_case into API camelCase
const mapProduct = (row) => {
    if (!row) return null;

    return {
        id: row.id,
        sku: row.sku,
        name: row.name,
        description: row.description,
        category: row.category,
        price: row.price,
        status: row.status,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
    };
};

// Map inventory response
const mapInventory = (row) => {
    if (!row) return null;

    return {
        id: row.id,
        productId: row.product_id,
        warehouse: row.warehouse,
        availableQuantity: row.available_quantity,
        reservedQuantity: row.reserved_quantity,
        updatedAt: row.updated_at,
    };
};

const findAll = async ({ category, status, page = 1, limit = 20 }) => {
    const conditions = [];
    const values = [];

    if (category) {
        values.push(category);
        conditions.push(`category = $${values.length}`);
    }

    if (status !== undefined) {
        values.push(status);
        conditions.push(`status = $${values.length}`);
    }

    const whereClause = conditions.length
        ? `WHERE ${conditions.join(" AND ")}`
        : "";

    const countResult = await pool.query(
        `SELECT COUNT(*) FROM products ${whereClause}`,
        values
    );

    const totalItems = Number(countResult.rows[0].count);
    const offset = (page - 1) * limit;

    const productsResult = await pool.query(
        `SELECT * FROM products
         ${whereClause}
         ORDER BY created_at DESC, id DESC
         LIMIT $${values.length + 1}
         OFFSET $${values.length + 2}`,
        [...values, limit, offset]
    );

    return {
        data: productsResult.rows.map(mapProduct),
        pagination: {
            page,
            limit,
            totalItems,
            totalPages: Math.ceil(totalItems / limit),
        },
    };
};

const findById = async (id) => {
    const result = await pool.query(
        "SELECT * FROM products WHERE id = $1",
        [id]
    );

    return mapProduct(result.rows[0]);
};

const findInventoryByProductId = async (productId) => {
    const result = await pool.query(
        `SELECT * FROM inventory
         WHERE product_id = $1
         ORDER BY warehouse ASC`,
        [productId]
    );

    return result.rows.map(mapInventory);
};

const create = async (productData) => {
    const {
        name,
        sku,
        description,
        category,
        price,
        status,
    } = productData;

    const result = await pool.query(
        `INSERT INTO products
            (name, sku, description, category, price, status)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
            name,
            sku,
            description ?? null,
            category ?? null,
            price,
            status ?? "ACTIVE",
        ]
    );

    return mapProduct(result.rows[0]);
};

// Update product and maintain price history
const update = async (id, productData) => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const currentResult = await client.query(
            "SELECT * FROM products WHERE id = $1 FOR UPDATE",
            [id]
        );

        if (currentResult.rowCount === 0) {
            await client.query("ROLLBACK");
            return null;
        }

        const currentProduct = currentResult.rows[0];

        const allowedFields = {
            name: "name",
            sku: "sku",
            description: "description",
            category: "category",
            price: "price",
            status: "status",
        };

        const updates = [];
        const values = [];

        for (const [field, column] of Object.entries(allowedFields)) {
            if (productData[field] !== undefined) {
                values.push(productData[field]);
                updates.push(`${column} = $${values.length}`);
            }
        }

        if (updates.length === 0) {
            await client.query("COMMIT");
            return mapProduct(currentProduct);
        }

        // Record price change before updating the product
        if (
            productData.price !== undefined &&
            Number(productData.price) !== Number(currentProduct.price)
        ) {
            await client.query(
                `INSERT INTO product_price_history
                    (product_id, old_price, new_price)
                 VALUES ($1, $2, $3)`,
                [id, currentProduct.price, productData.price]
            );
        }

        updates.push("updated_at = NOW()");
        values.push(id);

        const result = await client.query(
            `UPDATE products
             SET ${updates.join(", ")}
             WHERE id = $${values.length}
             RETURNING *`,
            values
        );

        await client.query("COMMIT");

        return mapProduct(result.rows[0]);
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
};

const updateInventory = async (productId, inventoryData) => {
    const {
        warehouse,
        availableQuantity,
        reservedQuantity,
    } = inventoryData;

    const updates = [];
    const values = [productId, warehouse];

    if (availableQuantity !== undefined) {
        values.push(availableQuantity);
        updates.push(`available_quantity = $${values.length}`);
    }

    if (reservedQuantity !== undefined) {
        values.push(reservedQuantity);
        updates.push(`reserved_quantity = $${values.length}`);
    }

    if (updates.length === 0) return null;

    updates.push("updated_at = NOW()");

    const result = await pool.query(
        `UPDATE inventory
         SET ${updates.join(", ")}
         WHERE product_id = $1
         AND warehouse = $2
         RETURNING *`,
        values
    );

    return mapInventory(result.rows[0]);
};

module.exports = {
    findAll,
    findById,
    findInventoryByProductId,
    create,
    update,
    updateInventory,
};
