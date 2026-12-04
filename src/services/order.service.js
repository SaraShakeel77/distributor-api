
const pool = require("../config/db");
const withTransaction = require("../utils/transaction");

const orderRepository = require("../repositories/order.repository");
const inventoryRepository = require("../repositories/inventory.repository");


// CREATE ORDER
const createOrder = async (customerId, items) => {

    if (!Array.isArray(items) || items.length === 0) {
        const error = new Error("Order must contain at least one item");
        error.statusCode = 400;
        throw error;
    }

    for (const item of items) {
        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
            const error = new Error("Quantity must be a positive whole number");
            error.statusCode = 400;
            throw error;
        }
    }

    return withTransaction(async (client) => {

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

        // 2. Combine duplicate product quantities
        const stockRequirements = new Map();

        for (const item of items) {
            const currentQuantity =
                stockRequirements.get(item.productId) || 0;

            stockRequirements.set(
                item.productId,
                currentQuantity + item.quantity
            );
        }

        let totalAmount = 0;
        const orderItems = [];

        // 3. Validate products and calculate prices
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

        // 4. Reserve inventory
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

        throw new Error("TEST_ROLLBACK");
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

        // 7. Return result
        // withTransaction will automatically COMMIT
        return {
            ...order,
            items: orderItems
        };

    });
};


// GET ORDERS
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


// GET ORDER BY ID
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


// ALLOWED ORDER STATUS TRANSITIONS
const allowedTransitions = {
    PENDING: ["CONFIRMED", "CANCELLED"],
    CONFIRMED: ["SHIPPED", "CANCELLED"],
    SHIPPED: ["DELIVERED"],
    DELIVERED: [],
    CANCELLED: []
};


// UPDATE ORDER STATUS
const updateOrderStatus = async (orderId, newStatus, user) => {

    if (user.role !== "ADMIN") {
        const error = new Error("Only admin can update order status");
        error.statusCode = 403;
        throw error;
    }

    if (!Object.keys(allowedTransitions).includes(newStatus)) {
        const error = new Error("Invalid order status");
        error.statusCode = 400;
        throw error;
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const order = await orderRepository.getOrderStatusForUpdate(
            client,
            orderId
        );

        if (!order) {
            const error = new Error("Order not found");
            error.statusCode = 404;
            throw error;
        }

        const allowedStatuses = allowedTransitions[order.status];

        if (!allowedStatuses.includes(newStatus)) {
            const error = new Error(
                `Cannot change order status from ${order.status} to ${newStatus}`
            );
            error.statusCode = 409;
            throw error;
        }

        const updatedOrder = await orderRepository.updateOrderStatus(
            client,
            orderId,
            newStatus
        );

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
    updateOrderStatus
};
