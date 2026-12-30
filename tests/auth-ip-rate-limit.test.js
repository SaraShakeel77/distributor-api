
const request = require("supertest");

const app = require("../src/app");
const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");

const password = "TestPassword123!";

afterAll(async () => {
    await Promise.all([
        orderQueue.close(),
        pool.end(),
    ]);
});

test("Login should block requests after the IP limit", async () => {
    // First 10 requests should reach authentication
    for (let i = 0; i < 10; i++) {
        const response = await request(app)
            .post("/api/auth/login")
            .send({
                email: `ip-limit-user-${i}@example.com`,
                password,
            });

        expect(response.status).toBe(401);
    }

    // 11th request should be blocked
    const blockedResponse = await request(app)
        .post("/api/auth/login")
        .send({
            email: "ip-limit-another-user@example.com",
            password,
        });

    expect(blockedResponse.status).toBe(429);
    expect(blockedResponse.body.code).toBe("RATE_LIMIT_EXCEEDED");
});
