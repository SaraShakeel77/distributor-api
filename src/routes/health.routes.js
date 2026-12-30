
const express = require("express");
const router = express.Router();

const pool = require("../config/db");
const orderQueue = require("../queues/orderQueue");

// Legacy health endpoint: retained for backward compatibility.
router.get("/health", async (req, res) => {
    try {
        await pool.query("SELECT 1");

        return res.status(200).json({
            status: "ok",
            service: "distributor-api",
        });
    } catch (error) {
        console.error("Health check failed:", error.message);

        return res.status(503).json({
            error: {
                code: "DATABASE_UNAVAILABLE",
                message: "Database service is unavailable",
            },
        });
    }
});

// Liveness: checks whether the API process is running.
router.get("/health/live", (req, res) => {
    return res.status(200).json({
        success: true,
        message: "API process is running",
        code: "HEALTHY",
    });
});

// Readiness: checks PostgreSQL and Redis connectivity.
router.get("/health/ready", async (req, res) => {
    try {
        await pool.query("SELECT 1");

        const redisClient = await orderQueue.client;
        await redisClient.ping();

        return res.status(200).json({
            success: true,
            message: "API is ready",
            code: "READY",
        });
    } catch (error) {
        console.error("Readiness check failed:", error.message);

        return res.status(503).json({
            success: false,
            message: "Database or Redis service is unavailable",
            code: "SERVICE_UNAVAILABLE",
        });
    }
});

module.exports = router;
