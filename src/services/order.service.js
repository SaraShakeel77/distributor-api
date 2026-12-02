
const pool = require("../config/db");
const orderRepository = require("../repositories/order.repository");
const inventoryRepository = require("../repositories/inventory.repository");

const createOrder = async (customerId, items) => {

    

    // Validate order items
    if (!Array.isArray(items) || items.length === 0) {
        const error = new Error("Order must contain at least one item");
        error.statusCode = 400;
        throw error;
    }

    // Validate quantity
    for (const item of items) {
        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
            const error = new Error("Quantity must be a positive whole number");
            error.statusCode = 400;
            throw error;
        }
    }

    
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // 1. Verify customer
        const customer = await orderRepository.getCustomerById(
            client,
            customerId
        );

        if (!customer) {
            const error = new Error("Customer not found");
            error.statusCode = 404;
            throw error;
        }

        // 2. Aggregate duplicate product quantities
        const stockRequirements = new Map();

        for (const item of items) {
            const currentQuantity =
                stockRequirements.get(item.productId) || 0;

            stockRequirements.set(
                item.productId,
                currentQuantity + item.quantity
            );
        }

        // 3. Validate products and calculate prices
        let totalAmount = 0;
        const orderItems = [];

        for (const item of items) {
            const product = await orderRepository.getProductById(
                client,
                item.productId
            );

            if (!product) {
                const error = new Error("PRODUCT_NOT_FOUND");
                error.statusCode = 404;
                throw error;
            }

            if (product.status !== "ACTIVE") {
                const error = new Error("PRODUCT_INACTIVE");
                error.statusCode = 409;
                throw error;
            }

            const unitPrice = Number(product.price);
            const totalPrice = unitPrice * item.quantity;

            totalAmount += totalPrice;

            orderItems.push({
                product_id: item.productId,
                quantity: item.quantity,
                unit_price: unitPrice,
                total_price: totalPrice
            });
        }

        // 4. Check and deduct stock
        for (const [productId, quantity] of stockRequirements) {
            const stockDeducted =
                await inventoryRepository.deductStock(
                    client,
                    productId,
                    quantity
                );

            if (!stockDeducted) {
                const error = new Error("INSUFFICIENT_INVENTORY");
                error.statusCode = 409;
                throw error;
            }
        }

        // 5. Create order
        const order = await orderRepository.createOrder(
            client,
            customerId,
            totalAmount
        );

        // 6. Create order items
        for (const item of orderItems) {
            await orderRepository.createOrderItem(
                client,
                order.id,
                item.product_id,
                item.quantity,
                item.unit_price,
                item.total_price
            );
        }

        // 7. Commit transaction
        await client.query("COMMIT");

        return {
            ...order,
            items: orderItems
        };

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
};


// Get all orders
const getOrders = async (user) => {
    const client = await pool.connect();

    try {
        if (user.role === "ADMIN") {
            return await orderRepository.getAllOrders(client);
        }

        return await orderRepository.getOrdersByCustomerId(
            client,
            user.customerId
        );

    } finally {
        client.release();
    }
};

// Get a single order with its items
const getOrderById = async (orderId, user) => {
    const client = await pool.connect();

    try {
        const order = await orderRepository.getOrderById(
            client,
            orderId
        );

        if (!order) {
            const error = new Error("Order not found");
            error.statusCode = 404;
            throw error;
        }

        // Distributor can only access their own orders
        if (
            user.role !== "ADMIN" &&
            String(order.customer_id) !== String(user.customerId)
        ) {
            const error = new Error("Order not found");
            error.statusCode = 404;
            throw error;
        }

        return order;

    } finally {
        client.release();
    }
};
// Allowed order status transitions
const allowedTransitions = {
    PENDING: ["CONFIRMED", "CANCELLED"],
    CONFIRMED: ["SHIPPED", "CANCELLED"],
    SHIPPED: ["DELIVERED"],
    DELIVERED: [],
    CANCELLED: []
};

// Update order status
const updateOrderStatus = async (orderId, newStatus, user) => {

    // Only ADMIN can update order status
    if (user.role !== "ADMIN") {
        const error = new Error("Only admin can update order status");
        error.statusCode = 403;
        throw error;
    }

    // Validate new status
    if (!Object.keys(allowedTransitions).includes(newStatus)) {
        const error = new Error("Invalid order status");
        error.statusCode = 400;
        throw error;
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        // 1. Get current order status and lock row
        const order = await orderRepository.getOrderStatusForUpdate(
            client,
            orderId
        );

        if (!order) {
            const error = new Error("Order not found");
            error.statusCode = 404;
            throw error;
        }

        // 2. Check if transition is allowed
        const allowedStatuses = allowedTransitions[order.status];

        if (!allowedStatuses.includes(newStatus)) {
            const error = new Error(
                `Cannot change order status from ${order.status} to ${newStatus}`
            );
            error.statusCode = 409;
            throw error;
        }

        // 3. Update order status
        const updatedOrder = await orderRepository.updateOrderStatus(
            client,
            orderId,
            newStatus
        );

        // 4. Commit transaction
        await client.query("COMMIT");

        return updatedOrder;

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
};


module.exports = {
    createOrder,
    getOrders,
    getOrderById,
    updateOrderStatus,
    
};
