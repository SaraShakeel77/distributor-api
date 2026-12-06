
const express = require("express");

const router = express.Router();

const authenticate = require("../middleware/authenticate");
const authorize = require("../middleware/authorize");

const {
    syncProducts,
    syncInventory,
} = require("../controllers/erpSync.controller");

router.post(
    "/products",
    authenticate,
    authorize("ADMIN"),
    syncProducts
);

router.post(
    "/inventory",
    authenticate,
    authorize("ADMIN"),
    syncInventory
);

module.exports = router;
