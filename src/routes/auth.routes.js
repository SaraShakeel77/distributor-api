
const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");
const validate = require("../middleware/validate");
const authenticate = require("../middleware/authenticate");

const {
    registerSchema,
    loginSchema,
} = require("../validators/auth.validator");

const {
    registerLimiter,
    loginIpLimiter,
    loginEmailLimiter,
} = require("../middleware/authRateLimiter");

// Public registration route
router.post(
    "/register",
    registerLimiter,
    validate(registerSchema),
    authController.register
);

// Public login route
router.post(
    "/login",
    loginIpLimiter,
    loginEmailLimiter,
    validate(loginSchema),
    authController.login
);

// Protected current-user route
router.get(
    "/me",
    authenticate,
    authController.getMe
);

module.exports = router;
