
const request = require("supertest");
const { randomUUID } = require("node:crypto");

const app = require("../src/app");
const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");

const category = `JEST-${randomUUID().slice(0, 8)}`;

const products = [
    {
        sku: `JEST-${randomUUID()}`,
        name: "Test Product A",
        price: 10.50,
        status: "ACTIVE",
    },
    {
        sku: `JEST-${randomUUID()}`,
        name: "Test Product B",
        price: 15.00,
        status: "ACTIVE",
    },
    {
        sku: `JEST-${randomUUID()}`,
        name: "Test Product C",
        price: 20.00,
        status: "INACTIVE",
    },
];

let adminToken;
let productIds = [];

beforeAll(async () => {
    for (const product of products) {
        const result = await pool.query(
            `INSERT INTO products
                (sku, name, category, price, status)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id`,
            [
                product.sku,
                product.name,
                category,
                product.price,
                product.status,
            ]
        );

        productIds.push(result.rows[0].id);
    }

    const loginResponse = await request(app)
        .post("/api/auth/login")
        .send({
            email: process.env.ADMIN_EMAIL,
            password: process.env.ADMIN_PASSWORD,
        });

    expect(loginResponse.status).toBe(200);

    adminToken = loginResponse.body.data.accessToken;
});

afterAll(async () => {
    try {
        if (productIds.length > 0) {
            await pool.query(
                "DELETE FROM inventory WHERE product_id = ANY($1::uuid[])",
                [productIds]
            );

            await pool.query(
                "DELETE FROM products WHERE id = ANY($1::uuid[])",
                [productIds]
            );
        }
    } finally {
        await Promise.all([
            orderQueue.close(),
            pool.end(),
        ]);
    }
});

test("GET products should return a product list", async () => {
    const response = await request(app)
        .get("/api/products")
        .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.data)).toBe(true);
});

test("GET products should filter by category and status", async () => {
    const response = await request(app)
        .get("/api/products")
        .query({ category, status: "ACTIVE" })
        .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(2);

    response.body.data.forEach((product) => {
        expect(product.category).toBe(category);
        expect(product.status).toBe("ACTIVE");
    });
});

test("GET products should support pagination", async () => {
    const response = await request(app)
        .get("/api/products")
        .query({ category, page: 2, limit: 1 })
        .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);

    expect(response.body.pagination).toMatchObject({
        page: 2,
        limit: 1,
        totalItems: 3,
        totalPages: 3,
    });
});

test("GET products should reject invalid pagination", async () => {
    const response = await request(app)
        .get("/api/products")
        .query({ page: 0, limit: 101 })
        .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(400);
});

test("GET product by ID should return 404 when missing", async () => {
    const response = await request(app)
        .get(`/api/products/${randomUUID()}`)
        .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(404);
});

test("GET products should reject missing authentication", async () => {
    const response = await request(app)
        .get("/api/products");

    expect(response.status).toBe(401);
});

test("POST product should return 409 when SKU already exists", async () => {
    const response = await request(app)
        .post("/api/products")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
            sku: products[0].sku,
            name: "Duplicate SKU Product",
            price: "25.50",
            category,
            status: "ACTIVE",
        });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe("DUPLICATE_SKU");
});

test("POST product should reject prices with more than 2 decimal places", async () => {
    const response = await request(app)
        .post("/api/products")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
            sku: `JEST-${randomUUID()}`,
            name: "Invalid Price Product",
            price: "25.999",
            category,
            status: "ACTIVE",
        });

    expect(response.status).toBe(400);
});
