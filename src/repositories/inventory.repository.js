
const getAvailableStock = async (client, productId) => {
    const result = await client.query(
        `SELECT id, available_quantity
         FROM inventory
         WHERE product_id = $1
         ORDER BY id
         FOR UPDATE`,
        [productId]
    );

    return result.rows.reduce(
    (total, row) => total + Number(row.available_quantity),
    0
);
};


const deductStock = async (client, productId, quantity) => {
    const result = await client.query(
        `SELECT id, available_quantity
         FROM inventory
         WHERE product_id = $1
         ORDER BY id
         FOR UPDATE`,
        [productId]
    );

    const totalStock = result.rows.reduce(
        (total, row) => total + Number(row.available_quantity),
        0
    );

    if (totalStock < quantity) {
        return false;
    }

    let remaining = quantity;

    for (const row of result.rows) {
        if (remaining <= 0) break;

        const available = Number(row.available_quantity);
        const deduct = Math.min(available, remaining);

        await client.query(
            `UPDATE inventory
             SET available_quantity = available_quantity - $1,
                 reserved_quantity = reserved_quantity + $1,
                 updated_at = NOW()
             WHERE id = $2`,
            [deduct, row.id]
        );

        remaining -= deduct;
    }

    return true;
};

module.exports = {
    getAvailableStock,
    deductStock
};



