
const express = require("express");
const router = express.Router();

const userController = require("../controllers/user.controller");
const validate = require("../middleware/validate");
const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");

const {
    assignCustomerSchema,
    userIdParamSchema,
} = require("../validators/user.validator");


router.patch(
    "/:userId/customer",
    authenticate,
    authorize("ADMIN"),
    validate(userIdParamSchema, "params"),
    validate(assignCustomerSchema),
    userController.assignCustomer
);
module.exports = router;
