
const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");
const authenticate = require("../middleware/authenticate");


router.post("/register", authController.register);
router.post("/login", authController.login);


router.get("/me", authenticate, (req, res) => {
    return res.status(200).json({
        success: true,
        data: req.user
    });
});

module.exports = router;
