const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const app = require("../src/app");

test("Customer API should handle create, read, validation and duplicate email", async () => {

    // Step 1: Admin login
    const loginResponse = await request(app)
        .post("/api/auth/login")
        .send({
            email: process.env.ADMIN_EMAIL,
            password: process.env.ADMIN_PASSWORD,
        });

    assert.equal(loginResponse.status, 200);

    const token = loginResponse.body.data.accessToken;

    assert.ok(token, "Admin JWT token should be generated");

    const email = `customer-${Date.now()}@example.com`;

    let customerId;

    try {
        // Step 2: Create customer
        const createResponse = await request(app)
            .post("/api/customers")
            .set("Authorization", `Bearer ${token}`)
            .send({
                name: "Test Customer",
                email,
                phone: "03001234567",
                company: "Test Company",
            });

        assert.equal(createResponse.status, 201);

        customerId = createResponse.body.data.id;

        assert.ok(customerId);
        assert.equal(createResponse.body.data.email, email);

        // Step 3: Get all customers
        const listResponse = await request(app)
            .get("/api/customers")
            .set("Authorization", `Bearer ${token}`);

        assert.equal(listResponse.status, 200);
        assert.ok(Array.isArray(listResponse.body.data));

        assert.ok(
            listResponse.body.data.some(
                (customer) => customer.email === email
            )
        );

        // Step 4: Get customer by ID
        const getResponse = await request(app)
            .get(`/api/customers/${customerId}`)
            .set("Authorization", `Bearer ${token}`);

        assert.equal(getResponse.status, 200);
        assert.equal(getResponse.body.data.email, email);

        // Step 5: Invalid customer data
        const invalidResponse = await request(app)
            .post("/api/customers")
            .set("Authorization", `Bearer ${token}`)
            .send({
                name: "Invalid Customer",
                email: `invalid-${Date.now()}@example.com`,
            });

        assert.equal(invalidResponse.status, 400);
        assert.equal(invalidResponse.body.message, "Validation failed");

        // Step 6: Duplicate email
        const duplicateResponse = await request(app)
            .post("/api/customers")
            .set("Authorization", `Bearer ${token}`)
            .send({
                name: "Duplicate Customer",
                email,
                company: "Another Company",
            });

        assert.equal(duplicateResponse.status, 409);

    } finally {
        // Cleanup: Delete test customer
        if (customerId) {
            const deleteResponse = await request(app)
                .delete(`/api/customers/${customerId}`)
                .set("Authorization", `Bearer ${token}`);

            assert.equal(deleteResponse.status, 204);
        }
    }
});

const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");

after(async () => {
    await Promise.all([
        orderQueue.close(),
        pool.end(),
    ]);
});