
const pool = require("../config/db");
const withTransaction = require("../utils/transaction");

const orderRepository = require("../repositories/order.repository");
const inventoryRepository = require("../repositories/inventory.repository");
const orderQueue = require("../queues/orderQueue");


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

    // Step 1: Create order inside database transaction
    const order = await withTransaction(async (client) => {

        const customer = await orderRepository.getCustomerById(
            client,
            customerId
        );

        if (!customer) {
            const error = new Error("Customer not found");
            error.statusCode = 404;
            throw error;
        }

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

        // Validate products and calculate prices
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

        // Deduct inventory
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

        // Create order
        const newOrder = await orderRepository.createOrder(
            client,
            customerId,
            totalAmount
        );

        // Create order items
        for (const item of orderItems) {
            await orderRepository.createOrderItem(
                client,
                newOrder.id,
                item.product_id,
                item.quantity,
                item.unit_price,
                item.total_price
            );
        }

        return {
            ...newOrder,
            items: orderItems
        };

    }); // Transaction commits here

    // Step 2: Add background job after successful commit
    await orderQueue.add(
        "process-order",
        {
            orderId: order.id
        },
        {
            jobId: String(order.id),
            attempts: 3,
            backoff: {
                type: "exponential",
                delay: 1000
            }
        }
    );

    // Step 3: Return order response
    return order;
};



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



const allowedTransitions = {
    PENDING: ["CONFIRMED", "CANCELLED"],
    CONFIRMED: ["SHIPPED", "CANCELLED"],
    SHIPPED: ["DELIVERED"],
    DELIVERED: [],
    CANCELLED: []
};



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
