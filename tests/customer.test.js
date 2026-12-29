
const request = require("supertest");
const app = require("../src/app");

const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");

afterAll(async () => {
    await Promise.all([
        orderQueue.close(),
        pool.end(),
    ]);
});

test("Customer API should handle create, read, update, validation and duplicate email", async () => {
    // Step 1: Admin login
    const loginResponse = await request(app)
        .post("/api/auth/login")
        .send({
            email: process.env.ADMIN_EMAIL,
            password: process.env.ADMIN_PASSWORD,
        });

    expect(loginResponse.status).toBe(200);

    const token = loginResponse.body.data.accessToken;

    expect(token).toBeTruthy();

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

        expect(createResponse.status).toBe(201);

        customerId = createResponse.body.data.id;

        expect(customerId).toBeTruthy();
        expect(createResponse.body.data.email).toBe(email);

        // Step 3: Get all customers
        const listResponse = await request(app)
            .get("/api/customers")
            .set("Authorization", `Bearer ${token}`);

        expect(listResponse.status).toBe(200);
        expect(Array.isArray(listResponse.body.data)).toBe(true);

        expect(
            listResponse.body.data.some(
                (customer) => customer.email === email
            )
        ).toBe(true);

        // Step 4: Get customer by ID
        const getResponse = await request(app)
            .get(`/api/customers/${customerId}`)
            .set("Authorization", `Bearer ${token}`);

        expect(getResponse.status).toBe(200);
        expect(getResponse.body.data.email).toBe(email);

        // Step 5: Partially update customer
        const updateResponse = await request(app)
            .patch(`/api/customers/${customerId}`)
            .set("Authorization", `Bearer ${token}`)
            .send({
                name: "Updated Test Customer",
            });

        expect(updateResponse.status).toBe(200);
        expect(updateResponse.body.data.name).toBe("Updated Test Customer");
        expect(updateResponse.body.data.email).toBe(email);

        // Step 6: Invalid customer data
        const invalidResponse = await request(app)
            .post("/api/customers")
            .set("Authorization", `Bearer ${token}`)
            .send({
                name: "Invalid Customer",
                email: `invalid-${Date.now()}@example.com`,
            });

        expect(invalidResponse.status).toBe(400);
        expect(invalidResponse.body.message).toBe("Validation failed");

        // Step 7: Duplicate email
        const duplicateResponse = await request(app)
            .post("/api/customers")
            .set("Authorization", `Bearer ${token}`)
            .send({
                name: "Duplicate Customer",
                email,
                company: "Another Company",
            });

        expect(duplicateResponse.status).toBe(409);

    } finally {
        // Cleanup: Delete test customer
        if (customerId) {
            const deleteResponse = await request(app)
                .delete(`/api/customers/${customerId}`)
                .set("Authorization", `Bearer ${token}`);

            expect(deleteResponse.status).toBe(204);
        }
    }
});
