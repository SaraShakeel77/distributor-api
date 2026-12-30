
const AppError = require("../Errors/AppError");

// Reserve stock from warehouses
const deductStock = async (client, productId, quantity) => {
    const result = await client.query(
        `SELECT id, available_quantity
         FROM inventory
         WHERE product_id = $1
           AND available_quantity > 0
         ORDER BY id
         FOR UPDATE`,
        [productId]
    );

    const totalStock = result.rows.reduce(
        (total, row) => total + Number(row.available_quantity),
        0
    );

    if (totalStock < quantity) return null;

    let remaining = quantity;
    const allocations = [];

    for (const row of result.rows) {
        if (remaining === 0) break;

        const allocated = Math.min(
            Number(row.available_quantity),
            remaining
        );

        const updateResult = await client.query(
            `UPDATE inventory
             SET available_quantity = available_quantity - $1,
                 reserved_quantity = reserved_quantity + $1,
                 updated_at = NOW()
             WHERE id = $2
               AND available_quantity >= $1`,
            [allocated, row.id]
        );

        if (updateResult.rowCount !== 1) {
            throw new AppError(
                "Inventory stock changed during reservation",
                409,
                "INVENTORY_RESERVATION_CONFLICT"
            );
        }

        allocations.push({
            inventoryId: row.id,
            quantity: allocated
        });

        remaining -= allocated;
    }

    return allocations;
};

// Release reserved stock on cancellation
const releaseReservedStock = async (client, allocations) => {
    for (const allocation of allocations) {
        const result = await client.query(
            `UPDATE inventory
             SET available_quantity = available_quantity + $1,
                 reserved_quantity = reserved_quantity - $1,
                 updated_at = NOW()
             WHERE id = $2
               AND reserved_quantity >= $1`,
            [allocation.quantity, allocation.inventory_id]
        );

        if (result.rowCount !== 1) {
            throw new AppError(
                "Inventory reservation could not be released",
                409,
                "INVENTORY_RESERVATION_INCONSISTENT"
            );
        }
    }
};

// Consume reserved stock on shipping
const consumeReservedStock = async (client, allocations) => {
    for (const allocation of allocations) {
        const result = await client.query(
            `UPDATE inventory
             SET reserved_quantity = reserved_quantity - $1,
                 on_hand_quantity = on_hand_quantity - $1,
                 updated_at = NOW()
             WHERE id = $2
               AND reserved_quantity >= $1
               AND on_hand_quantity >= $1`,
            [allocation.quantity, allocation.inventory_id]
        );

        if (result.rowCount !== 1) {
            throw new AppError(
                "Inventory reservation could not be consumed",
                409,
                "INVENTORY_RESERVATION_INCONSISTENT"
            );
        }
    }
};

module.exports = {
    deductStock,
    releaseReservedStock,
    consumeReservedStock
};
