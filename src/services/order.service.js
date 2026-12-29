
const pool = require("../config/db");
const withTransaction = require("../utils/transaction");

const orderRepository = require("../repositories/order.repository");
const inventoryRepository = require("../repositories/inventory.repository");
const orderQueue = require("../queues/orderQueue");
const AppError = require("../Errors/AppError");

// Check whether distributor is linked to a customer
const ensureCustomerLinked = (user) => {
    if (user.role === "DISTRIBUTOR" && !user.customerId) {
        throw new AppError(
            "Your account is not linked to a customer",
            403,
            "CUSTOMER_NOT_LINKED"
        );
    }
};

// CREATE ORDER

const createOrder = async (customerId, items) => {

    // Prevent unlinked distributors from placing orders
    if (!customerId) {
        throw new AppError(
            "Your account is not linked to a customer",
            403,
            "CUSTOMER_NOT_LINKED"
        );
    }

    if (!Array.isArray(items) || items.length === 0) {
        throw new AppError(
            "Order must contain at least one item",
            400,
            "VALIDATION_ERROR"
        );
    }

    for (const item of items) {
        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
            throw new AppError(
                "Quantity must be a positive whole number",
                400,
                "VALIDATION_ERROR"
            );
        }
    }

    const order = await withTransaction(async (client) => {

        const customer = await orderRepository.getCustomerById(
            client,
            customerId
        );

        if (!customer) {
            throw new AppError(
                "Customer not found",
                404,
                "CUSTOMER_NOT_FOUND"
            );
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

        for (const item of items) {

            const product = await orderRepository.getProductById(
                client,
                item.productId
            );

            if (!product) {
                throw new AppError(
                    "Product not found",
                    404,
                    "PRODUCT_NOT_FOUND"
                );
            }

            if (product.status !== "ACTIVE") {
                throw new AppError(
                    "Product is inactive",
                    409,
                    "PRODUCT_INACTIVE"
                );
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

        for (const [productId, quantity] of stockRequirements) {

            const stockDeducted =
                await inventoryRepository.deductStock(
                    client,
                    productId,
                    quantity
                );

            if (!stockDeducted) {
                throw new AppError(
                    "Insufficient inventory",
                    409,
                    "INSUFFICIENT_INVENTORY"
                );
            }
        }

        const newOrder = await orderRepository.createOrder(
            client,
            customerId,
            totalAmount
        );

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

    });

    // Queue job only after successful transaction commit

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

    return order;
};


// GET ORDERS

const getOrders = async (user) => {

    // Prevent unlinked distributors from viewing orders
    ensureCustomerLinked(user);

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

    // Prevent unlinked distributors from accessing orders
    ensureCustomerLinked(user);

    const client = await pool.connect();

    try {
        const order = await orderRepository.getOrderById(
            client,
            orderId
        );

        if (!order) {
            throw new AppError(
                "Order not found",
                404,
                "ORDER_NOT_FOUND"
            );
        }

        if (
            user.role !== "ADMIN" &&
            String(order.customer_id) !== String(user.customerId)
        ) {
            throw new AppError(
                "Order not found",
                404,
                "ORDER_NOT_FOUND"
            );
        }

        return order;

    } finally {
        client.release();
    }
};


// ORDER STATUS TRANSITIONS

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
        throw new AppError(
            "Only admin can update order status",
            403,
            "FORBIDDEN"
        );
    }

    if (!Object.keys(allowedTransitions).includes(newStatus)) {
        throw new AppError(
            "Invalid order status",
            400,
            "VALIDATION_ERROR"
        );
    }

    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const order = await orderRepository.getOrderStatusForUpdate(
            client,
            orderId
        );

        if (!order) {
            throw new AppError(
                "Order not found",
                404,
                "ORDER_NOT_FOUND"
            );
        }

        const allowedStatuses = allowedTransitions[order.status];

        if (!allowedStatuses.includes(newStatus)) {
            throw new AppError(
                `Cannot change order status from ${order.status} to ${newStatus}`,
                409,
                "INVALID_STATUS_TRANSITION"
            );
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
