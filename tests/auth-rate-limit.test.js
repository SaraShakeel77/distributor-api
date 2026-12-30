
const request = require("supertest");

const app = require("../src/app");
const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");

const registrationEmails = [];
const loginEmail = `rate-limit-login-${Date.now()}@example.com`;
const password = "TestPassword123!";

beforeAll(async () => {
    // Create an account for failed-login testing
    const response = await request(app)
        .post("/api/auth/register")
        .send({
            email: loginEmail,
            password,
        });

    expect(response.status).toBe(201);
});

afterAll(async () => {
    try {
        const emails = [...registrationEmails, loginEmail];

        await pool.query(
            "DELETE FROM users WHERE email = ANY($1::text[])",
            [emails]
        );
    } finally {
        await Promise.all([
            orderQueue.close(),
            pool.end(),
        ]);
    }
});

test("Registration should block requests after the IP limit", async () => {
    // One registration request was already made in beforeAll.
    // Four more requests reach the limit of five.
    for (let i = 0; i < 4; i++) {
        const email = `rate-limit-register-${Date.now()}-${i}@example.com`;
        registrationEmails.push(email);

        const response = await request(app)
            .post("/api/auth/register")
            .send({
                email,
                password,
            });

        expect(response.status).toBe(201);
    }

    // Sixth request should be blocked
    const blockedResponse = await request(app)
        .post("/api/auth/register")
        .send({
            email: `blocked-${Date.now()}@example.com`,
            password,
        });

    expect(blockedResponse.status).toBe(429);
    expect(blockedResponse.body.code).toBe("RATE_LIMIT_EXCEEDED");
});

test("Login should block repeated failed attempts for the same email", async () => {
    for (let i = 0; i < 5; i++) {
        const response = await request(app)
            .post("/api/auth/login")
            .send({
                email: loginEmail,
                password: "WrongPassword123!",
            });

        expect(response.status).toBe(401);
    }

    const blockedResponse = await request(app)
        .post("/api/auth/login")
        .send({
            email: loginEmail,
            password: "WrongPassword123!",
        });

    expect(blockedResponse.status).toBe(429);
    expect(blockedResponse.body.code).toBe("RATE_LIMIT_EXCEEDED");
});
