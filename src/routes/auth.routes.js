const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");
const authenticate = require("../middleware/authenticate");
const validate = require("../middleware/validate");

const {
    registerSchema,
    loginSchema
} = require("../validators/auth.validator");

router.post(
    "/register",
    validate(registerSchema),
    authController.register
);

router.post(
    "/login",
    validate(loginSchema),
    authController.login
);

router.get("/me", authenticate, (req, res) => {
    return res.status(200).json({
        success: true,
        data: req.user
    });
});

module.exports = router;