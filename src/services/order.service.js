
const pool = require("../config/db");
const withTransaction = require("../utils/transaction");

const orderRepository = require("../repositories/order.repository");
const inventoryRepository = require("../repositories/inventory.repository");
const AppError = require("../Errors/AppError");

const ensureCustomerLinked = (user) => {
    if (user.role === "DISTRIBUTOR" && !user.customerId) {
        throw new AppError(
            "Your account is not linked to a customer",
            403,
            "CUSTOMER_NOT_LINKED"
        );
    }
};

// Convert decimal price string into integer cents without float arithmetic
const toCents = (price) => {
    const value = String(price);

    if (!/^\d+(\.\d{1,2})?$/.test(value)) {
        throw new AppError(
            "Invalid product price",
            500,
            "INVALID_PRODUCT_PRICE"
        );
    }

    const [whole, fraction = ""] = value.split(".");
    return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
};

// Create an outbox event inside the order transaction
const createOrderOutboxEvent = async (client, orderId) => {
    await client.query(
        `INSERT INTO order_outbox
            (order_id, event_type, payload)
         VALUES ($1, $2, $3)
         ON CONFLICT (order_id, event_type)
         DO NOTHING`,
        [
            orderId,
            "ORDER_CREATED",
            JSON.stringify({ orderId }),
        ]
    );
};

// CREATE ORDER
const createOrder = async (customerId, items, idempotencyKey) => {
    if (!customerId) {
        throw new AppError(
            "Your account is not linked to a customer",
            403,
            "CUSTOMER_NOT_LINKED"
        );
    }

    if (
        typeof idempotencyKey !== "string" ||
        !idempotencyKey.trim() ||
        idempotencyKey.length > 255
    ) {
        throw new AppError(
            "A valid Idempotency-Key header is required",
            400,
            "INVALID_IDEMPOTENCY_KEY"
        );
    }

    if (!Array.isArray(items) || items.length === 0) {
        throw new AppError(
            "Order must contain at least one item",
            400,
            "VALIDATION_ERROR"
        );
    }

    const order = await withTransaction(async (client) => {
        // Lock customer row to serialize simultaneous retries
        const customer = await orderRepository.getCustomerByIdForUpdate(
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

        if (customer.status !== "ACTIVE") {
            throw new AppError(
                "Inactive customers cannot place orders",
                409,
                "CUSTOMER_INACTIVE"
            );
        }

        // Return the original order for a repeated request
        const existingOrder =
            await orderRepository.findOrderByIdempotencyKey(
                client,
                customerId,
                idempotencyKey.trim()
            );

        if (existingOrder) {
            // Ensure an outbox event exists for this order
            await createOrderOutboxEvent(client, existingOrder.id);

            const existingOrderDetails =
                await orderRepository.getOrderById(
                    client,
                    existingOrder.id
                );

            return {
                ...existingOrder,
                items: existingOrderDetails.items,
            };
        }

        // Combine duplicate product lines
        const quantities = new Map();

        for (const item of items) {
            quantities.set(
                item.productId,
                (quantities.get(item.productId) || 0) + item.quantity
            );
        }

        const orderItems = [];
        let totalCents = 0;

        // Sort product IDs to ensure consistent locking order
        for (const [productId, quantity] of [...quantities.entries()].sort(
            ([productIdA], [productIdB]) =>
                productIdA.localeCompare(productIdB)
        )) {
            const product = await orderRepository.getProductById(
                client,
                productId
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

            const unitPriceCents = toCents(product.price);
            const totalPriceCents = unitPriceCents * quantity;

            totalCents += totalPriceCents;

            orderItems.push({
                product_id: productId,
                quantity,
                unit_price: (unitPriceCents / 100).toFixed(2),
                total_price: (totalPriceCents / 100).toFixed(2),
            });
        }

        if (!Number.isSafeInteger(totalCents)) {
            throw new AppError(
                "Order total exceeds the supported amount",
                400,
                "ORDER_TOTAL_TOO_LARGE"
            );
        }

        const totalAmount = (totalCents / 100).toFixed(2);

        const newOrder = await orderRepository.createOrder(
            client,
            customerId,
            totalAmount,
            idempotencyKey.trim()
        );

        for (const item of orderItems) {
            const savedItem = await orderRepository.createOrderItem(
                client,
                newOrder.id,
                item.product_id,
                item.quantity,
                item.unit_price,
                item.total_price
            );

            const allocations = await inventoryRepository.deductStock(
                client,
                item.product_id,
                item.quantity
            );

            if (!allocations) {
                throw new AppError(
                    "Insufficient inventory",
                    409,
                    "INSUFFICIENT_INVENTORY"
                );
            }

            for (const allocation of allocations) {
                await orderRepository.createInventoryAllocation(
                    client,
                    savedItem.id,
                    allocation.inventoryId,
                    allocation.quantity
                );
            }
        }

        // Save the ERP event in the same transaction as the order
        await createOrderOutboxEvent(client, newOrder.id);

        return {
            ...newOrder,
            items: orderItems,
        };
    });

    return order;
};

// GET ORDERS
const getOrders = async (user) => {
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
    ensureCustomerLinked(user);

    const client = await pool.connect();

    try {
        const order = await orderRepository.getOrderById(client, orderId);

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

// ALLOWED STATUS TRANSITIONS
const allowedTransitions = {
    PENDING: ["CONFIRMED", "CANCELLED"],
    CONFIRMED: ["SHIPPED", "CANCELLED"],
    SHIPPED: ["DELIVERED"],
    DELIVERED: [],
    CANCELLED: [],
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

    return withTransaction(async (client) => {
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

        if (!allowedTransitions[order.status].includes(newStatus)) {
            throw new AppError(
                `Cannot change order status from ${order.status} to ${newStatus}`,
                409,
                "INVALID_STATUS_TRANSITION"
            );
        }

        // Release reserved stock when cancelled
        if (newStatus === "CANCELLED") {
            const allocations =
                await orderRepository.getInventoryAllocationsByOrderId(
                    client,
                    orderId
                );

            await inventoryRepository.releaseReservedStock(
                client,
                allocations
            );
        }

        // Consume reserved stock when shipped
        if (newStatus === "SHIPPED") {
            const allocations =
                await orderRepository.getInventoryAllocationsByOrderId(
                    client,
                    orderId
                );

            await inventoryRepository.consumeReservedStock(
                client,
                allocations
            );
        }

        return orderRepository.updateOrderStatus(
            client,
            orderId,
            newStatus
        );
    });
};

module.exports = {
    createOrder,
    getOrders,
    getOrderById,
    updateOrderStatus,
};
