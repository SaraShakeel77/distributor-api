
const express = require("express");
const router = express.Router();

const orderController = require("../controllers/order.controller");
const validate = require("../middleware/validate");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");

const {
    createOrderSchema,
    updateOrderStatusSchema
} = require("../validators/order.validator");

router.post(
    "/",
    authenticate,
    authorize("ADMIN", "DISTRIBUTOR"),
    validate(createOrderSchema),
    orderController.createOrder
);

router.get(
    "/",
    authenticate,
    orderController.getOrders
);

router.get(
    "/:orderId",
    authenticate,
    orderController.getOrderById
);

router.patch(
    "/:orderId/status",
    authenticate,
    authorize("ADMIN"),
    validate(updateOrderStatusSchema),
    orderController.updateOrderStatus
);

module.exports = router;
