
require("dotenv").config();

const { Worker } = require("bullmq");
const pool = require("../config/db");
const orderRepository = require("../repositories/order.repository");
const { postWithRetry } = require("../integrations/erpClient");

const orderWorker = new Worker(
    "order-events",
    async (job) => {
        const { orderId } = job.data;

        const client = await pool.connect();

        try {
            // Fetch Order
            const order = await orderRepository.getOrderById(
                client,
                orderId
            );

            if (!order) {
                throw new Error(`Order not found: ${orderId}`);
            }

            // Notify External ERP
            await postWithRetry(
                "/external/orders",
                {
                    orderId: order.id,
                    customerId: order.customer_id,
                    totalAmount: order.total_amount,
                    items: order.items,
                }
            );

            // Audit Logging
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

        } catch (error) {
            console.error("Order processing failed");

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

// BullMQ Event Listeners

orderWorker.on("completed", (job) => {
    console.log(
        `Job ${job.id} completed successfully`
    );
});

orderWorker.on("failed", (job, err) => {
    console.error(
        `Job ${job?.id} failed`
    );
});

orderWorker.on("error", () => {
    console.error("Worker error occurred");
});

module.exports = orderWorker;
