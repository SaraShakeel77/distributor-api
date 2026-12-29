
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
        {
            userId,
            role,
            customerId,
        },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    );
};

const recordOrder = (response) => {
    const orderId = response.body.data?.id;

    if (orderId) {
        orderIds.push(orderId);
    }

    return orderId;
};

const getInventory = async (productId) => {
    const result = await pool.query(
        `SELECT available_quantity, reserved_quantity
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
                (product_id, warehouse, available_quantity, reserved_quantity)
             VALUES ($1, $2, $3, 0)`,
            [productId, "JEST-WAREHOUSE", fixture.stock]
        );
    }

    distributorToken = await createToken(
        customerIds[0],
        "DISTRIBUTOR"
    );

    otherDistributorToken = await createToken(
        customerIds[1],
        "DISTRIBUTOR"
    );

    adminToken = await createToken(
        customerIds[0],
        "ADMIN"
    );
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
    const response = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${distributorToken}`)
        .send({
            items: [
                {
                    productId: products[0],
                    quantity: 2,
                    price: 0,
                },
            ],
        });

    expect(response.status).toBe(201);

    recordOrder(response);

    expect(response.body.data.status).toBe("PENDING");
    expect(Number(response.body.data.total_amount)).toBe(25);

    expect(Number(response.body.data.items[0].unit_price)).toBe(12.5);
    expect(Number(response.body.data.items[0].total_price)).toBe(25);

    const inventory = await getInventory(products[0]);

    expect(Number(inventory.available_quantity)).toBe(8);
    expect(Number(inventory.reserved_quantity)).toBe(2);
});

test("POST /api/orders should calculate totals correctly for duplicate product lines", async () => {
    const response = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${distributorToken}`)
        .send({
            items: [
                { productId: products[1], quantity: 2 },
                { productId: products[1], quantity: 3 },
            ],
        });

    expect(response.status).toBe(201);

    recordOrder(response);

    expect(response.body.data.items).toHaveLength(2);
    expect(Number(response.body.data.total_amount)).toBe(36.25);

    const inventory = await getInventory(products[1]);

    expect(Number(inventory.available_quantity)).toBe(5);
    expect(Number(inventory.reserved_quantity)).toBe(5);
});

test("POST /api/orders should reject inactive products", async () => {
    const response = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${distributorToken}`)
        .send({
            items: [
                { productId: products[2], quantity: 1 },
            ],
        });

    expect(response.status).toBe(409);

    const inventory = await getInventory(products[2]);

    expect(Number(inventory.available_quantity)).toBe(10);
    expect(Number(inventory.reserved_quantity)).toBe(0);
});

test("POST /api/orders should reject orders with insufficient inventory", async () => {
    const response = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${distributorToken}`)
        .send({
            items: [
                { productId: products[3], quantity: 3 },
            ],
        });

    expect(response.status).toBe(409);

    const inventory = await getInventory(products[3]);

    expect(Number(inventory.available_quantity)).toBe(2);
    expect(Number(inventory.reserved_quantity)).toBe(0);
});

test("Distributor should not access another customer's order", async () => {
    const createResponse = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${distributorToken}`)
        .send({
            items: [
                { productId: products[4], quantity: 1 },
            ],
        });

    expect(createResponse.status).toBe(201);

    const orderId = recordOrder(createResponse);

    const response = await request(app)
        .get(`/api/orders/${orderId}`)
        .set("Authorization", `Bearer ${otherDistributorToken}`);

    expect(response.status).toBe(404);
});

test("ADMIN should also be allowed to create an order", async () => {
    const response = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
            items: [
                { productId: products[5], quantity: 1 },
            ],
        });

    expect(response.status).toBe(201);

    recordOrder(response);
    expect(response.body.data.status).toBe("PENDING");
});

test("Unlinked distributor should not create an order", async () => {
    const unlinkedUser = await pool.query(
        `INSERT INTO users (email, password_hash, role, customer_id)
         VALUES ($1, $2, 'DISTRIBUTOR', NULL)
         RETURNING id`,
        [
            `unlinked-${randomUUID()}@example.com`,
            "test-password-hash",
        ]
    );

    const userId = unlinkedUser.rows[0].id;
    userIds.push(userId);

    const token = jwt.sign(
        { userId, role: "DISTRIBUTOR", customerId: null },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    );

    const response = await request(app)
        .post("/api/orders")
        .set("Authorization", `Bearer ${token}`)
        .send({
            items: [
                { productId: products[0], quantity: 1 },
            ],
        });

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("CUSTOMER_NOT_LINKED");
});

test("Unlinked distributor should not access orders", async () => {
    const unlinkedUser = await pool.query(
        `INSERT INTO users (email, password_hash, role, customer_id)
         VALUES ($1, $2, 'DISTRIBUTOR', NULL)
         RETURNING id`,
        [
            `unlinked-read-${randomUUID()}@example.com`,
            "test-password-hash",
        ]
    );

    const userId = unlinkedUser.rows[0].id;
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
