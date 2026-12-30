
const createOrder = async (
    client,
    customerId,
    totalAmount,
    idempotencyKey
) => {
    const result = await client.query(
        `INSERT INTO orders
         (customer_id, total_amount, status, idempotency_key)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [customerId, totalAmount, "PENDING", idempotencyKey]
    );

    return result.rows[0];
};

const findOrderByIdempotencyKey = async (
    client,
    customerId,
    idempotencyKey
) => {
    const result = await client.query(
        `SELECT *
         FROM orders
         WHERE customer_id = $1
           AND idempotency_key = $2`,
        [customerId, idempotencyKey]
    );

    return result.rows[0];
};

const createOrderItem = async (
    client,
    orderId,
    productId,
    quantity,
    unitPrice,
    totalPrice
) => {
    const result = await client.query(
        `INSERT INTO order_items
         (order_id, product_id, quantity, unit_price, total_price)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [orderId, productId, quantity, unitPrice, totalPrice]
    );

    return result.rows[0];
};

const createInventoryAllocation = async (
    client,
    orderItemId,
    inventoryId,
    quantity
) => {
    const result = await client.query(
        `INSERT INTO order_item_inventory
         (order_item_id, inventory_id, quantity)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [orderItemId, inventoryId, quantity]
    );

    return result.rows[0];
};

const getInventoryAllocationsByOrderId = async (
    client,
    orderId
) => {
    const result = await client.query(
        `SELECT
            oii.inventory_id,
            oii.quantity
         FROM order_item_inventory oii
         JOIN order_items oi
            ON oi.id = oii.order_item_id
         WHERE oi.order_id = $1
         ORDER BY oii.inventory_id`,
        [orderId]
    );

    return result.rows;
};

const getProductById = async (client, productId) => {
    const result = await client.query(
        `SELECT *
         FROM products
         WHERE id = $1`,
        [productId]
    );

    return result.rows[0];
};

const getCustomerById = async (client, customerId) => {
    const result = await client.query(
        `SELECT *
         FROM customers
         WHERE id = $1`,
        [customerId]
    );

    return result.rows[0];
};

const getCustomerByIdForUpdate = async (client, customerId) => {
    const result = await client.query(
        `SELECT *
         FROM customers
         WHERE id = $1
         FOR UPDATE`,
        [customerId]
    );

    return result.rows[0];
};
const getOrdersByCustomerId = async (client, customerId) => {
    const result = await client.query(
        `SELECT *
         FROM orders
         WHERE customer_id = $1
         ORDER BY created_at DESC`,
        [customerId]
    );

    return result.rows;
};

const getAllOrders = async (client) => {
    const result = await client.query(
        `SELECT *
         FROM orders
         ORDER BY created_at DESC`
    );

    return result.rows;
};

const getOrderById = async (client, orderId) => {
    const result = await client.query(
        `SELECT
            o.id,
            o.customer_id,
            o.status,
            o.total_amount,
            o.created_at,
            o.updated_at,
            COALESCE(
                json_agg(
                    json_build_object(
                        'id', oi.id,
                        'product_id', oi.product_id,
                        'quantity', oi.quantity,
                        'unit_price', oi.unit_price,
                        'total_price', oi.total_price
                    )
                ) FILTER (WHERE oi.id IS NOT NULL),
                '[]'
            ) AS items
         FROM orders o
         LEFT JOIN order_items oi
            ON o.id = oi.order_id
         WHERE o.id = $1
         GROUP BY o.id`,
        [orderId]
    );

    return result.rows[0];
};

const getOrderStatusForUpdate = async (client, orderId) => {
    const result = await client.query(
        `SELECT status
         FROM orders
         WHERE id = $1
         FOR UPDATE`,
        [orderId]
    );

    return result.rows[0];
};

const updateOrderStatus = async (client, orderId, newStatus) => {
    const result = await client.query(
        `UPDATE orders
         SET status = $1,
             updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [newStatus, orderId]
    );

    return result.rows[0];
};

module.exports = {
    createOrder,
    findOrderByIdempotencyKey,
    createOrderItem,
    createInventoryAllocation,
    getInventoryAllocationsByOrderId,
    getProductById,
    getCustomerById,
    getCustomerByIdForUpdate,
    getOrdersByCustomerId,
    getAllOrders,
    getOrderById,
    getOrderStatusForUpdate,
    updateOrderStatus
};
