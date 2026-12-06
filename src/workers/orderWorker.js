
require("dotenv").config();

const { Worker } = require("bullmq");
const pool = require("../config/db");
const orderRepository = require("../repositories/order.repository");
const { postWithRetry } = require("../integrations/erpClient");

const orderWorker = new Worker(
    "order-events",
    async (job) => {
        const { orderId } = job.data;

        console.log("Processing order:", orderId);

        const client = await pool.connect();

        try {
            // STEP 1: Fetch Order
            const order = await orderRepository.getOrderById(
                client,
                orderId
            );

            if (!order) {
                throw new Error(`Order not found: ${orderId}`);
            }

            console.log("Order fetched successfully:", order.id);

            // STEP 2: Notify External ERP
            const erpResponse = await postWithRetry(
                "/external/orders",
                {
                    orderId: order.id,
                    customerId: order.customer_id,
                    totalAmount: order.total_amount,
                    items: order.items,
                }
            );

            console.log(
                "ERP notification successful:",
                erpResponse.data
            );

            // STEP 3: Confirmation Email (Mock)
            console.log("========== ORDER CONFIRMATION EMAIL ==========");
            console.log("To: Customer ID", order.customer_id);
            console.log("Order ID:", order.id);
            console.log("Total Amount:", order.total_amount);
            console.log("Status:", order.status);
            console.log("Your order has been received successfully.");
            console.log("==============================================");

            // STEP 4: Audit Logging
            const auditResult = await client.query(
                `INSERT INTO audit_logs
                    (entity_type, entity_id, action, actor_id, metadata)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (entity_type, entity_id, action)
                 DO NOTHING`,
                [
                    "ORDER",
                    order.id,
                    "ERP_NOTIFICATION_SUCCESS",
                    null,
                    JSON.stringify({
                        customerId: order.customer_id,
                        totalAmount: order.total_amount,
                        status: order.status,
                        erpNotified: true,
                    }),
                ]
            );

            if (auditResult.rowCount === 1) {
                console.log(
                    "ERP notification audit log created:",
                    order.id
                );
            } else {
                console.log(
                    "ERP notification audit log already exists:",
                    order.id
                );
            }

        } catch (error) {
            console.error(
                "Order processing failed:",
                error.message
            );

            throw error;

        } finally {
            client.release();
        }
    },
    {
        connection: {
            host: process.env.REDIS_HOST || "localhost",
            port: Number(process.env.REDIS_PORT) || 6379,
        },
    }
);

// STEP 5: BullMQ Event Listeners

orderWorker.on("completed", (job) => {
    console.log(
        `Job ${job.id} completed successfully`
    );
});

orderWorker.on("failed", (job, err) => {
    console.error(
        `Job ${job?.id} failed:`,
        err.message
    );
});

orderWorker.on("error", (err) => {
    console.error("Worker error:", err.message);
});

module.exports = orderWorker;
