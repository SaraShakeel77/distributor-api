
const request = require("supertest");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");

const app = require("../src/app");
const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");

const customerIds = [];
const productIds = [];
const orderIds = [];
const userIds = [];

const ownerCustomer = {
    name: "Order Test Customer",
    email: `order-test-${randomUUID()}@example.com`,
    company: "Order Test Company",
};

const otherCustomer = {
    name: "Other Test Customer",
    email: `other-test-${randomUUID()}@example.com`,
    company: "Other Test Company",
};

const productFixtures = [
    { sku: `ORD-${randomUUID()}`, name: "Price Test Product", price: 12.50, status: "ACTIVE", stock: 10 },
    { sku: `ORD-${randomUUID()}`, name: "Duplicate Line Product", price: 7.25, status: "ACTIVE", stock: 10 },
    { sku: `ORD-${randomUUID()}`, name: "Inactive Test Product", price: 5.00, status: "INACTIVE", stock: 10 },
    { sku: `ORD-${randomUUID()}`, name: "Low Stock Product", price: 3.00, status: "ACTIVE", stock: 2 },
    { sku: `ORD-${randomUUID()}`, name: "Ownership Test Product", price: 8.00, status: "ACTIVE", stock: 10 },
    { sku: `ORD-${randomUUID()}`, name: "Admin Order Product", price: 9.00, status: "ACTIVE", stock: 10 },
    { sku: `ORD-${randomUUID()}`, name: "Cancellation Product", price: 6.00, status: "ACTIVE", stock: 10 },
    { sku: `ORD-${randomUUID()}`, name: "Shipping Product", price: 4.00, status: "ACTIVE", stock: 10 },
];

let products = [];
let distributorToken;
let otherDistributorToken;
let adminToken;

const createToken = async (customerId, role) => {
    const email = `order-${role.toLowerCase()}-${randomUUID()}@example.com`;

    const result = await pool.query(
        `INSERT INTO users (email, password_hash, role, customer_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [email, "test-password-hash", role, customerId]
    );

    const userId = result.rows[0].id;
    userIds.push(userId);

    return jwt.sign(
        { userId, role, customerId },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    );
};

const recordOrder = (response) => {
    const orderId = response.body.data?.id;

    if (orderId && !orderIds.includes(orderId)) {
        orderIds.push(orderId);
    }

    return orderId;
};

const createOrder = (token, items, key = randomUUID()) => {
    return request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", key)
        .send({ items });
};

const getInventory = async (productId) => {
    const result = await pool.query(
        `SELECT available_quantity, reserved_quantity, on_hand_quantity
         FROM inventory
         WHERE product_id = $1`,
        [productId]
    );

    return result.rows[0];
};

beforeAll(async () => {
    jest.spyOn(orderQueue, "add").mockResolvedValue({
        id: "mock-order-job",
    });

    for (const customer of [ownerCustomer, otherCustomer]) {
        const result = await pool.query(
            `INSERT INTO customers (name, email, company)
             VALUES ($1, $2, $3)
             RETURNING id`,
            [customer.name, customer.email, customer.company]
        );

        customerIds.push(result.rows[0].id);
    }

    for (const fixture of productFixtures) {
        const productResult = await pool.query(
            `INSERT INTO products (sku, name, category, price, status)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id`,
            [
                fixture.sku,
                fixture.name,
                "JEST-ORDERS",
                fixture.price,
                fixture.status,
            ]
        );

        const productId = productResult.rows[0].id;
        productIds.push(productId);
        products.push(productId);

        await pool.query(
            `INSERT INTO inventory
                (
                    product_id,
                    warehouse,
                    on_hand_quantity,
                    available_quantity,
                    reserved_quantity
                )
             VALUES ($1, $2, $3, $3, 0)`,
            [productId, "JEST-WAREHOUSE", fixture.stock]
        );
    }

    distributorToken = await createToken(customerIds[0], "DISTRIBUTOR");
    otherDistributorToken = await createToken(customerIds[1], "DISTRIBUTOR");
    adminToken = await createToken(customerIds[0], "ADMIN");
});

afterAll(async () => {
    try {
        if (orderIds.length) {
            await pool.query(
                "DELETE FROM order_items WHERE order_id = ANY($1::uuid[])",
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
        jest.restoreAllMocks();

        await Promise.all([
            orderQueue.close(),
            pool.end(),
        ]);
    }
});

test("POST /api/orders should create an order using database prices", async () => {
    const response = await createOrder(distributorToken, [
        { productId: products[0], quantity: 2 },
    ]);

    expect(response.status).toBe(201);
    recordOrder(response);

    expect(response.body.data.status).toBe("PENDING");
    expect(Number(response.body.data.total_amount)).toBe(25);
    expect(Number(response.body.data.items[0].unit_price)).toBe(12.5);
    expect(Number(response.body.data.items[0].total_price)).toBe(25);

    const inventory = await getInventory(products[0]);

    expect(Number(inventory.available_quantity)).toBe(8);
    expect(Number(inventory.reserved_quantity)).toBe(2);
    expect(Number(inventory.on_hand_quantity)).toBe(10);
});

test("POST /api/orders should combine duplicate product lines correctly", async () => {
    const response = await createOrder(distributorToken, [
        { productId: products[1], quantity: 2 },
        { productId: products[1], quantity: 3 },
    ]);

    expect(response.status).toBe(201);
    recordOrder(response);

    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.items[0].quantity).toBe(5);
    expect(Number(response.body.data.total_amount)).toBe(36.25);

    const inventory = await getInventory(products[1]);

    expect(Number(inventory.available_quantity)).toBe(5);
    expect(Number(inventory.reserved_quantity)).toBe(5);
});

test("POST /api/orders should reject inactive products", async () => {
    const response = await createOrder(distributorToken, [
        { productId: products[2], quantity: 1 },
    ]);

    expect(response.status).toBe(409);

    const inventory = await getInventory(products[2]);

    expect(Number(inventory.available_quantity)).toBe(10);
    expect(Number(inventory.reserved_quantity)).toBe(0);
});

test("POST /api/orders should reject insufficient inventory", async () => {
    const response = await createOrder(distributorToken, [
        { productId: products[3], quantity: 3 },
    ]);

    expect(response.status).toBe(409);

    const inventory = await getInventory(products[3]);

    expect(Number(inventory.available_quantity)).toBe(2);
    expect(Number(inventory.reserved_quantity)).toBe(0);
});

test("POST /api/orders should reject inactive customers", async () => {
    await pool.query(
        "UPDATE customers SET status = 'INACTIVE' WHERE id = $1",
        [customerIds[0]]
    );

    try {
        const response = await createOrder(distributorToken, [
            { productId: products[0], quantity: 1 },
        ]);

        expect(response.status).toBe(409);
        expect(response.body.code).toBe("CUSTOMER_INACTIVE");
    } finally {
        await pool.query(
            "UPDATE customers SET status = 'ACTIVE' WHERE id = $1",
            [customerIds[0]]
        );
    }
});

test("Repeated Idempotency-Key should return the original order without reserving stock again", async () => {
    const key = randomUUID();
    const items = [{ productId: products[4], quantity: 2 }];

    const firstResponse = await createOrder(distributorToken, items, key);
    expect(firstResponse.status).toBe(201);
    const firstOrderId = recordOrder(firstResponse);

    const inventoryAfterFirst = await getInventory(products[4]);

    const retryResponse = await createOrder(distributorToken, items, key);

    expect(retryResponse.status).toBe(201);
    expect(retryResponse.body.data.id).toBe(firstOrderId);

    const inventoryAfterRetry = await getInventory(products[4]);

    expect(Number(inventoryAfterRetry.available_quantity)).toBe(
        Number(inventoryAfterFirst.available_quantity)
    );

    expect(Number(inventoryAfterRetry.reserved_quantity)).toBe(
        Number(inventoryAfterFirst.reserved_quantity)
    );
});

test("Distributor should not access another customer's order", async () => {
    const createResponse = await createOrder(distributorToken, [
        { productId: products[5], quantity: 1 },
    ]);

    expect(createResponse.status).toBe(201);
    const orderId = recordOrder(createResponse);

    const response = await request(app)
        .get(`/api/orders/${orderId}`)
        .set("Authorization", `Bearer ${otherDistributorToken}`);

    expect(response.status).toBe(404);
});

test("ADMIN should also be allowed to create an order", async () => {
    const response = await createOrder(adminToken, [
        { productId: products[5], quantity: 1 },
    ]);

    expect(response.status).toBe(201);
    recordOrder(response);

    expect(response.body.data.status).toBe("PENDING");
});

test("Cancelling an order should release its reserved stock", async () => {
    const response = await createOrder(distributorToken, [
        { productId: products[6], quantity: 3 },
    ]);

    expect(response.status).toBe(201);
    const orderId = recordOrder(response);

    const beforeCancel = await getInventory(products[6]);

    expect(Number(beforeCancel.available_quantity)).toBe(7);
    expect(Number(beforeCancel.reserved_quantity)).toBe(3);

    const cancelResponse = await request(app)
        .patch(`/api/orders/${orderId}/status`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ status: "CANCELLED" });

    expect(cancelResponse.status).toBe(200);
    expect(cancelResponse.body.data.status).toBe("CANCELLED");

    const afterCancel = await getInventory(products[6]);

    expect(Number(afterCancel.available_quantity)).toBe(10);
    expect(Number(afterCancel.reserved_quantity)).toBe(0);
    expect(Number(afterCancel.on_hand_quantity)).toBe(10);
});

test("Shipping an order should consume reserved stock", async () => {
    const response = await createOrder(distributorToken, [
        { productId: products[7], quantity: 4 },
    ]);

    expect(response.status).toBe(201);
    const orderId = recordOrder(response);

    const confirmResponse = await request(app)
        .patch(`/api/orders/${orderId}/status`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ status: "CONFIRMED" });

    expect(confirmResponse.status).toBe(200);

    const shipResponse = await request(app)
        .patch(`/api/orders/${orderId}/status`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ status: "SHIPPED" });

    expect(shipResponse.status).toBe(200);
    expect(shipResponse.body.data.status).toBe("SHIPPED");

    const inventory = await getInventory(products[7]);

    expect(Number(inventory.available_quantity)).toBe(6);
    expect(Number(inventory.reserved_quantity)).toBe(0);
    expect(Number(inventory.on_hand_quantity)).toBe(6);
});

test("Unlinked distributor should not create an order", async () => {
    const result = await pool.query(
        `INSERT INTO users (email, password_hash, role, customer_id)
         VALUES ($1, $2, 'DISTRIBUTOR', NULL)
         RETURNING id`,
        [`unlinked-${randomUUID()}@example.com`, "test-password-hash"]
    );

    const userId = result.rows[0].id;
    userIds.push(userId);

    const token = jwt.sign(
        { userId, role: "DISTRIBUTOR", customerId: null },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    );

    const response = await createOrder(token, [
        { productId: products[0], quantity: 1 },
    ]);

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("CUSTOMER_NOT_LINKED");
});

test("Unlinked distributor should not access orders", async () => {
    const result = await pool.query(
        `INSERT INTO users (email, password_hash, role, customer_id)
         VALUES ($1, $2, 'DISTRIBUTOR', NULL)
         RETURNING id`,
        [`unlinked-read-${randomUUID()}@example.com`, "test-password-hash"]
    );

    const userId = result.rows[0].id;
    userIds.push(userId);

    const token = jwt.sign(
        { userId, role: "DISTRIBUTOR", customerId: null },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    );

    const response = await request(app)
        .get("/api/orders")
        .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("CUSTOMER_NOT_LINKED");
});

test("POST /api/orders should reject a missing Idempotency-Key", async () => {
    const response = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${distributorToken}`)
        .send({
            items: [{ productId: products[0], quantity: 1 }],
        });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe("INVALID_IDEMPOTENCY_KEY");
});

test("PATCH /api/orders/:orderId/status should reject an invalid status", async () => {
    const response = await request(app)
        .patch(`/api/orders/${randomUUID()}/status`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ status: "INVALID_STATUS" });

    expect(response.status).toBe(400);
});

test("Failed order should rollback all previous inventory reservations", async () => {
    const result = await pool.query(
        `SELECT
            p.id AS product_id,
            i.available_quantity,
            i.reserved_quantity
         FROM products p
         JOIN inventory i ON i.product_id = p.id
         WHERE p.id = ANY($1::uuid[])
           AND p.status = 'ACTIVE'
           AND i.available_quantity > 0
         ORDER BY p.id`,
        [products]
    );

    expect(result.rows.length).toBeGreaterThanOrEqual(2);

    const firstProduct = result.rows[0];
    const secondProduct = result.rows[1];

    const firstBefore = await getInventory(firstProduct.product_id);
    const secondBefore = await getInventory(secondProduct.product_id);

    try {
        await pool.query(
            `UPDATE inventory
             SET available_quantity = 0,
                 on_hand_quantity = reserved_quantity
             WHERE product_id = $1`,
            [secondProduct.product_id]
        );

        const response = await createOrder(distributorToken, [
            { productId: firstProduct.product_id, quantity: 1 },
            { productId: secondProduct.product_id, quantity: 1 },
        ]);

        expect(response.status).toBe(409);
        expect(response.body.code).toBe("INSUFFICIENT_INVENTORY");

        const firstAfter = await getInventory(firstProduct.product_id);

        expect(Number(firstAfter.available_quantity)).toBe(
            Number(firstBefore.available_quantity)
        );

        expect(Number(firstAfter.reserved_quantity)).toBe(
            Number(firstBefore.reserved_quantity)
        );

        const secondAfter = await getInventory(secondProduct.product_id);

        expect(Number(secondAfter.available_quantity)).toBe(0);
        expect(Number(secondAfter.reserved_quantity)).toBe(
            Number(secondBefore.reserved_quantity)
        );
    } finally {
        await pool.query(
            `UPDATE inventory
             SET available_quantity = $1,
                 on_hand_quantity = $1 + reserved_quantity
             WHERE product_id = $2`,
            [secondBefore.available_quantity, secondProduct.product_id]
        );
    }
});
