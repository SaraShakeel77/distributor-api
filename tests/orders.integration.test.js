
const request = require("supertest");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");

const app = require("../src/app");
const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");

const outboxDispatcher = require("../src/workers/outboxDispatcher");
const orderWorker = require("../src/workers/orderWorker");
const erpSyncWorker = require("../src/workers/erpSyncWorker");

const customerIds = [];
const userIds = [];
const productIds = [];
const orderIds = [];

let distributorToken;
let secondDistributorToken;

const wait = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms));

const waitForOutboxCompletion = async (outboxId, timeout = 20000) => {
    const startedAt = Date.now();

    while (Date.now() - startedAt < timeout) {
        const result = await pool.query(
            `SELECT status
             FROM order_outbox
             WHERE id = $1`,
            [outboxId]
        );

        if (result.rows[0]?.status === "COMPLETED") {
            return;
        }

        if (result.rows[0]?.status === "FAILED") {
            throw new Error("ERP notification permanently failed");
        }

        await wait(200);
    }

    throw new Error("Timed out waiting for ERP notification");
};

const createCustomer = async (label) => {
    const result = await pool.query(
        `INSERT INTO customers (name, email, company)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [
            `${label} Integration Customer`,
            `${label.toLowerCase()}-${randomUUID()}@example.com`,
            "Integration Test Company",
        ]
    );

    const customerId = result.rows[0].id;
    customerIds.push(customerId);

    return customerId;
};

const createToken = async (customerId) => {
    const result = await pool.query(
        `INSERT INTO users (email, password_hash, role, customer_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [
            `integration-${randomUUID()}@example.com`,
            "test-password-hash",
            "DISTRIBUTOR",
            customerId,
        ]
    );

    const userId = result.rows[0].id;
    userIds.push(userId);

    return jwt.sign(
        {
            userId,
            role: "DISTRIBUTOR",
            customerId,
        },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    );
};

const createProduct = async (name, stock) => {
    const result = await pool.query(
        `INSERT INTO products (sku, name, category, price, status)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
            `INT-${randomUUID()}`,
            name,
            "INTEGRATION-TEST",
            10,
            "ACTIVE",
        ]
    );

    const productId = result.rows[0].id;
    productIds.push(productId);

    await pool.query(
        `INSERT INTO inventory
            (product_id, warehouse, on_hand_quantity,
             available_quantity, reserved_quantity)
         VALUES ($1, $2, $3, $3, 0)`,
        [productId, "INTEGRATION-WAREHOUSE", stock]
    );

    return productId;
};

const createOrder = (token, productId, quantity) => {
    return request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", randomUUID())
        .send({
            items: [{ productId, quantity }],
        });
};

beforeAll(async () => {
    await Promise.all([
        orderQueue.waitUntilReady(),
        orderWorker.waitUntilReady(),
        erpSyncWorker.waitUntilReady(),
    ]);

    const firstCustomer = await createCustomer("First");
    const secondCustomer = await createCustomer("Second");

    distributorToken = await createToken(firstCustomer);
    secondDistributorToken = await createToken(secondCustomer);
}, 30000);

afterAll(async () => {
    try {
        if (orderIds.length) {
            // Remove audit records before deleting their orders.
            await pool.query(
                `DELETE FROM audit_logs
                 WHERE entity_type = 'ORDER'
                   AND entity_id = ANY($1::uuid[])`,
                [orderIds]
            );

            await pool.query(
                "DELETE FROM orders WHERE id = ANY($1::uuid[])",
                [orderIds]
            );
        }

        if (productIds.length) {
            await pool.query(
                "DELETE FROM inventory WHERE product_id = ANY($1::uuid[])",
                [productIds]
            );

            await pool.query(
                "DELETE FROM products WHERE id = ANY($1::uuid[])",
                [productIds]
            );
        }

        if (userIds.length) {
            await pool.query(
                "DELETE FROM users WHERE id = ANY($1::uuid[])",
                [userIds]
            );
        }

        if (customerIds.length) {
            await pool.query(
                "DELETE FROM customers WHERE id = ANY($1::uuid[])",
                [customerIds]
            );
        }
    } finally {
        outboxDispatcher.stop();

        await Promise.allSettled([
            orderWorker.close(),
            erpSyncWorker.close(),
            orderQueue.close(),
        ]);

        await pool.end();
    }
}, 30000);

test(
    "real Redis worker should deliver an order to Mock ERP and complete its outbox event",
    async () => {
        const productId = await createProduct(
            "ERP Integration Product",
            10
        );

        const response = await createOrder(
            distributorToken,
            productId,
            2
        );

        expect(response.status).toBe(201);

        const orderId = response.body.data.id;
        orderIds.push(orderId);

        const outboxResult = await pool.query(
            `SELECT id, status
             FROM order_outbox
             WHERE order_id = $1
               AND event_type = 'ORDER_CREATED'`,
            [orderId]
        );

        expect(outboxResult.rowCount).toBe(1);

        const outboxId = outboxResult.rows[0].id;

        expect(outboxResult.rows[0].status).toBe("PENDING");

        // Dispatch the real outbox event to the Redis queue.
        await outboxDispatcher.dispatchOutboxEvents();

        // Wait for the actual BullMQ worker and ERP HTTP request.
        await waitForOutboxCompletion(outboxId);

        const auditResult = await pool.query(
            `SELECT id
             FROM audit_logs
             WHERE entity_type = 'ORDER'
               AND entity_id = $1
               AND action = 'ERP_NOTIFICATION_SUCCESS'`,
            [orderId]
        );

        expect(auditResult.rowCount).toBe(1);

        const completedJob = await orderQueue.getJob(
            `outbox-${outboxId}`
        );

        expect(completedJob).not.toBeNull();
        expect(await completedJob.getState()).toBe("completed");

        const finalOutbox = await pool.query(
            "SELECT status FROM order_outbox WHERE id = $1",
            [outboxId]
        );

        expect(finalOutbox.rows[0].status).toBe("COMPLETED");
    },
    30000
);

test(
    "parallel orders should not oversell available inventory",
    async () => {
        const productId = await createProduct(
            "Parallel Overselling Product",
            5
        );

        // Two different customers request 4 units each.
        const responses = await Promise.all([
            createOrder(distributorToken, productId, 4),
            createOrder(secondDistributorToken, productId, 4),
        ]);

        const successfulOrders = responses.filter(
            (response) => response.status === 201
        );

        const rejectedOrders = responses.filter(
            (response) => response.status === 409
        );

        expect(successfulOrders).toHaveLength(1);
        expect(rejectedOrders).toHaveLength(1);

        orderIds.push(successfulOrders[0].body.data.id);

        const inventoryResult = await pool.query(
            `SELECT on_hand_quantity,
                    available_quantity,
                    reserved_quantity
             FROM inventory
             WHERE product_id = $1`,
            [productId]
        );

        const inventory = inventoryResult.rows[0];

        expect(Number(inventory.on_hand_quantity)).toBe(5);
        expect(Number(inventory.available_quantity)).toBe(1);
        expect(Number(inventory.reserved_quantity)).toBe(4);
    },
    30000
);
