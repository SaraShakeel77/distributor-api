
const createOrder = async (client, customerId, totalAmount) => {
    const result = await client.query(
        `INSERT INTO orders (customer_id, total_amount, status)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [customerId, totalAmount, "PENDING"]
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

const getProductById = async (client, productId) => {
    const result = await client.query(
        `SELECT * FROM products WHERE id = $1`,
        [productId]
    );

    return result.rows[0];
};

const getCustomerById = async (client, customerId) => {
    const result = await client.query(
        `SELECT * FROM customers WHERE id = $1`,
        [customerId]
    );

    return result.rows[0];
};

// Get orders belonging to a specific distributor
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

// Get all orders (Admin)
const getAllOrders = async (client) => {
    const result = await client.query(
        `SELECT *
         FROM orders
         ORDER BY created_at DESC`
    );

    return result.rows;
};

// Get one order with its items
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
// Get current order status and lock the order row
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

// Update order status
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
    createOrderItem,
    getProductById,
    getCustomerById,
    getOrdersByCustomerId,
    getAllOrders,
    getOrderById,
    getOrderStatusForUpdate,
    updateOrderStatus,
};
