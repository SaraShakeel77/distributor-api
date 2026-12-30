
const pool = require("../config/db");
const orderQueue = require("../queues/orderQueue");

const POLL_INTERVAL = 5000;
const BATCH_SIZE = 20;

let isRunning = false;
let interval = null;

const dispatchOutboxEvents = async () => {
    if (isRunning) return;

    isRunning = true;

    let client;

    try {
        client = await pool.connect();

        await client.query("BEGIN");

        // Claim pending events and recover stale processing events.
        const result = await client.query(
            `WITH events AS (
                SELECT id
                FROM order_outbox
                WHERE status = 'PENDING'
                   OR (
                       status = 'PROCESSING'
                       AND updated_at < NOW() - INTERVAL '1 minute'
                   )
                ORDER BY created_at
                LIMIT $1
                FOR UPDATE SKIP LOCKED
            )
            UPDATE order_outbox AS outbox
            SET status = 'PROCESSING',
                attempts = outbox.attempts + 1,
                updated_at = NOW()
            FROM events
            WHERE outbox.id = events.id
            RETURNING outbox.id, outbox.order_id, outbox.payload`,
            [BATCH_SIZE]
        );

        await client.query("COMMIT");

        client.release();
        client = null;

        // Add claimed events to BullMQ.
        for (const event of result.rows) {
            try {
                await orderQueue.add(
                    "process-order",
                    {
                        ...event.payload,
                        orderId: event.order_id,
                        outboxId: event.id,
                    },
                    {
                        jobId: `outbox-${event.id}`,
                    }
                );
            } catch (error) {
                const retryClient = await pool.connect();

                try {
                    await retryClient.query(
                        `UPDATE order_outbox
                         SET status = 'PENDING',
                             last_error = $2,
                             updated_at = NOW()
                         WHERE id = $1
                           AND status = 'PROCESSING'`,
                        [event.id, error.message]
                    );
                } finally {
                    retryClient.release();
                }

                console.error(
                    `Could not queue outbox event ${event.id}`
                );
            }
        }
    } catch (error) {
        if (client) {
            try {
                await client.query("ROLLBACK");
            } catch {
                // Ignore rollback errors.
            }
        }

        console.error("Outbox dispatcher error:", error.message);
    } finally {
        if (client) client.release();
        isRunning = false;
    }
};

const start = () => {
    if (interval) return;

    console.log("Outbox dispatcher started");

    dispatchOutboxEvents();

    interval = setInterval(
        dispatchOutboxEvents,
        POLL_INTERVAL
    );

    interval.unref();
};

const stop = () => {
    if (interval) {
        clearInterval(interval);
        interval = null;
    }
};

module.exports = {
    start,
    stop,
    dispatchOutboxEvents,
};