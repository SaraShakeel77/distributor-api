const express = require("express");
const router = express.Router();

const pool = require("../config/db");

router.get("/health", async (req, res) => {
    try {
        await pool.query("SELECT 1");

        return res.status(200).json({
            status: "ok",
            service: "distributor-api",
        });
    } catch (error) {
        return res.status(503).json({
            error: {
                code: "DATABASE_UNAVAILABLE",
                message: "Database connection is unavailable",
            },
        });
    }
});

router.get("/test-async-error", async (req, res) => {
    throw new Error("Something went wrong in async route");
});

module.exports = router;