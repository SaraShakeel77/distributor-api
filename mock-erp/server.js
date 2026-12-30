
require("dotenv").config();

const express = require("express");

const app = express();

const PORT = process.env.PORT || 5001;

app.use(express.json());

// In-memory store for mock ERP idempotency
const processedOrders = new Map();

app.get("/", (req, res) => {
    res.json({
        success: true,
        message: "Mock ERP Server is running",
    });
});

const products = [
    {
        MATNR: "1000234",
        MAKTX: "Orange Juice 1L",
        MATKL: "BEV",
        NETPR: "3.50",
    },
    {
        MATNR: "1000235",
        MAKTX: "Apple Juice 1L",
        MATKL: "BEV",
        NETPR: "4.00",
    },
    {
        MATNR: "1000236",
        MAKTX: "Mango Juice 1L",
        MATKL: "BEV",
        NETPR: "4.50",
    },
    {
        MATNR: "1000237",
        MAKTX: "Invalid Juice",
        MATKL: "BEV",
        NETPR: "abc",
    },
];

const inventory = [
    {
        MATNR: "1000234",
        WERKS: "KARACHI",
        LABST: 100,
    },
    {
        MATNR: "1000234",
        WERKS: "LAHORE",
        LABST: 80,
    },
    {
        MATNR: "1000235",
        WERKS: "KARACHI",
        LABST: 50,
    },
    {
        MATNR: "1000236",
        WERKS: "LAHORE",
        LABST: 200,
    },
];

// GET PRODUCTS
app.get("/external/products", async (req, res) => {
    if (req.query.fail === "500") {
        return res.status(500).json({
            success: false,
            message: "ERP server error",
        });
    }

    if (req.query.delay === "10000") {
        await new Promise((resolve) => setTimeout(resolve, 10000));
    }

    res.json({
        success: true,
        data: products,
    });
});

// GET INVENTORY
app.get("/external/inventory", async (req, res) => {
    if (req.query.fail === "500") {
        return res.status(500).json({
            success: false,
            message: "ERP server error",
        });
    }

    if (req.query.delay === "10000") {
        await new Promise((resolve) => setTimeout(resolve, 10000));
    }

    res.json({
        success: true,
        data: inventory,
    });
});

// POST ORDERS WITH IDEMPOTENCY
app.post("/external/orders", (req, res) => {
    const order = req.body;
    const idempotencyKey = req.get("Idempotency-Key");

    if (!idempotencyKey) {
        return res.status(400).json({
            success: false,
            message: "Idempotency-Key header is required",
        });
    }

    if (!order.orderId || idempotencyKey !== String(order.orderId)) {
        return res.status(400).json({
            success: false,
            message: "Invalid order idempotency key",
        });
    }

    // Temporary ERP failure simulation
    if (process.env.ERP_FORCE_FAILURE === "true") {
        console.log("ERP FAILURE SIMULATED");

        return res.status(500).json({
            success: false,
            message: "ERP server error",
        });
    }

    // Return the original result for duplicate requests
    if (processedOrders.has(idempotencyKey)) {
        console.log(`Duplicate order request ignored: ${idempotencyKey}`);

        return res.status(200).json({
            ...processedOrders.get(idempotencyKey),
            duplicate: true,
        });
    }

    const response = {
        success: true,
        message: "Order received successfully by ERP",
        orderId: order.orderId,
    };

    processedOrders.set(idempotencyKey, response);

    console.log(`Order received successfully: ${order.orderId}`);

    return res.status(201).json(response);
});

app.listen(PORT, () => {
    console.log(`Mock ERP server running on port ${PORT}`);
});
