
require("dotenv").config();

const { Worker } = require("bullmq");
const pool = require("../config/db");
const orderRepository = require("../repositories/order.repository");
const { postOnce } = require("../integrations/erpClient");
const outboxDispatcher = require("./outboxDispatcher");

const updateOutboxStatus = async (outboxId, status, error = null) => {
    if (!outboxId) return;

    const client = await pool.connect();

    try {
        await client.query(
            `UPDATE order_outbox
             SET status = $2,
                 last_error = $3,
                 updated_at = NOW()
             WHERE id = $1`,
            [outboxId, status, error]
        );
    } finally {
        client.release();
    }
};

const orderWorker = new Worker(
    "order-events",
    async (job) => {
        const { orderId, outboxId } = job.data;

        let order;

        // Step 1: Check whether ERP notification already succeeded.
        const client = await pool.connect();

        try {
            const existingAudit = await client.query(
                `SELECT id
                 FROM audit_logs
                 WHERE entity_type = $1
                   AND entity_id = $2
                   AND action = $3`,
                ["ORDER", orderId, "ERP_NOTIFICATION_SUCCESS"]
            );

            if (existingAudit.rowCount > 0) {
                await updateOutboxStatus(
                    outboxId,
                    "COMPLETED"
                );

                console.log(
                    `Order ${orderId} already notified to ERP`
                );

                return {
                    success: true,
                    alreadyProcessed: true,
                };
            }

            order = await orderRepository.getOrderById(
                client,
                orderId
            );

            if (!order) {
                throw new Error(`Order not found: ${orderId}`);
            }
        } finally {
            client.release();
        }

        try {
            // Step 2: Notify ERP using one HTTP attempt.
            await postOnce(
                "/external/orders",
                {
                    orderId: order.id,
                    customerId: order.customer_id,
                    totalAmount: order.total_amount,
                    items: order.items,
                },
                String(order.id)
            );

            // Step 3: Record successful ERP notification.
            const auditClient = await pool.connect();

            try {
                await auditClient.query(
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
            } finally {
                auditClient.release();
            }

            // Step 4: Mark outbox event completed.
            await updateOutboxStatus(
                outboxId,
                "COMPLETED"
            );

            return {
                success: true,
                orderId: order.id,
            };
        } catch (error) {
            const maxAttempts = job.opts.attempts ?? 1;

            const isFinalAttempt =
                job.attemptsMade + 1 >= maxAttempts;

            if (isFinalAttempt) {
                const failureClient = await pool.connect();

                try {
                    await failureClient.query(
                        `INSERT INTO audit_logs
                            (entity_type, entity_id, action, actor_id, metadata)
                         VALUES ($1, $2, $3, $4, $5)
                         ON CONFLICT (entity_type, entity_id, action)
                         DO NOTHING`,
                        [
                            "ORDER",
                            orderId,
                            "ERP_NOTIFICATION_FAILED",
                            null,
                            JSON.stringify({
                                erpNotified: false,
                                attempts: job.attemptsMade + 1,
                                errorCode: error.code || "ERP_ERROR",
                                failedAt: new Date().toISOString(),
                            }),
                        ]
                    );
                } finally {
                    failureClient.release();
                }

                await updateOutboxStatus(
                    outboxId,
                    "FAILED",
                    error.message
                );
            }

            console.error(
                `Order ${orderId} ERP processing attempt failed`
            );

            throw error;
        }
    },
    {
        connection: {
            host: process.env.REDIS_HOST || "localhost",
            port: Number(process.env.REDIS_PORT) || 6379,
        },
    }
);

// BullMQ event listeners.
orderWorker.on("completed", (job) => {
    console.log(`Job ${job.id} completed successfully`);
});

orderWorker.on("failed", (job) => {
    if (
        job &&
        job.attemptsMade >= (job.opts.attempts ?? 1)
    ) {
        console.error(
            `Order job ${job.id} permanently failed`
        );
    }
});

orderWorker.on("error", () => {
    console.error("Worker error occurred");
});

// Graceful shutdown.
let shuttingDown = false;

const erpSyncWorker = require("./erpSyncWorker");

const shutdown = async (signal) => {
    if (shuttingDown) return;

    shuttingDown = true;

    console.log(`${signal} received. Closing all workers...`);

    outboxDispatcher.stop();

    try {
        await Promise.all([
            orderWorker.close(),
            erpSyncWorker.close(),
        ]);

        await pool.end();

        console.log("All workers shut down gracefully");
        process.exit(0);
    } catch (error) {
        console.error(
            "Worker shutdown failed:",
            error.message
        );
        process.exit(1);
    }
};
process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));

module.exports = orderWorker;
