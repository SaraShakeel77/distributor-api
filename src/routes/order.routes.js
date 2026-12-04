
const express = require("express");
const router = express.Router();

const orderController = require("../controllers/order.controller");
const validate = require("../middleware/validate");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");

const { createOrderSchema } = require("../validators/order.validator");

// Create order (Distributor only)
router.post(
    "/",
    authenticate,
    authorize("DISTRIBUTOR"),
    validate(createOrderSchema),
    orderController.createOrder
);

// Get all orders (Admin and Distributor)
router.get(
    "/",
    authenticate,
    orderController.getOrders
);

// Get single order (Admin and Distributor)
router.get(
    "/:orderId",
    authenticate,
    orderController.getOrderById
);

// Update order status (Admin only)
router.patch(
    "/:orderId/status",
    authenticate,
    authorize("ADMIN"),
    orderController.updateOrderStatus
);

module.exports = router;
