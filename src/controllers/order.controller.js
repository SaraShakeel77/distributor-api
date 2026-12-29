
const orderService = require("../services/order.service");

// Create order
const createOrder = async (req, res, next) => {
    try {
        const { items } = req.body;
        const { customerId } = req.user;
        const idempotencyKey = req.get("Idempotency-Key");

        const order = await orderService.createOrder(
            customerId,
            items,
            idempotencyKey
        );

        return res.status(201).json({
            success: true,
            message: "Order created successfully",
            data: order
        });
    } catch (error) {
        next(error);
    }
};

// Get all orders
const getOrders = async (req, res, next) => {
    try {
        const orders = await orderService.getOrders(req.user);

        return res.status(200).json({
            success: true,
            message: "Orders fetched successfully",
            data: orders
        });
    } catch (error) {
        next(error);
    }
};

// Get single order
const getOrderById = async (req, res, next) => {
    try {
        const { orderId } = req.params;

        const order = await orderService.getOrderById(
            orderId,
            req.user
        );

        return res.status(200).json({
            success: true,
            message: "Order fetched successfully",
            data: order
        });
    } catch (error) {
        next(error);
    }
};

// Update order status
const updateOrderStatus = async (req, res, next) => {
    try {
        const { orderId } = req.params;
        const { status: newStatus } = req.body;

        const order = await orderService.updateOrderStatus(
            orderId,
            newStatus,
            req.user
        );

        return res.status(200).json({
            success: true,
            message: "Order status updated successfully",
            data: order
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    createOrder,
    getOrders,
    getOrderById,
    updateOrderStatus
};
