
const request = require("supertest");
const bcrypt = require("bcrypt");

const app = require("../src/app");
const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");
const userRepository = require("../src/repositories/user.repository");

const email = `auth-test-${Date.now()}@example.com`;
const password = "TestPassword123!";

let accessToken;

afterAll(async () => {
    try {
        await pool.query(
            "DELETE FROM users WHERE LOWER(email) = LOWER($1)",
            [email]
        );
    } finally {
        await Promise.all([
            orderQueue.close(),
            pool.end(),
        ]);
    }
});

test("POST /api/auth/register should create a distributor", async () => {
    const response = await request(app)
        .post("/api/auth/register")
        .send({ email, password });

    expect(response.status).toBe(201);
    expect(response.body.data.email).toBe(email);
    expect(response.body.data.role).toBe("DISTRIBUTOR");
    expect(response.body.data.password_hash).toBeUndefined();

    const user = await userRepository.findByEmail(email);

    expect(user).toBeTruthy();
    expect(user.password_hash).not.toBe(password);
    expect(user.customer_id).toBeNull();

    const passwordMatches = await bcrypt.compare(
        password,
        user.password_hash
    );

    expect(passwordMatches).toBe(true);
});

test("Registration should reject duplicate emails with different casing", async () => {
    const response = await request(app)
        .post("/api/auth/register")
        .send({
            email: email.toUpperCase(),
            password,
        });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe("EMAIL_ALREADY_REGISTERED");
});

test("Public registration should reject a client-supplied customerId", async () => {
    const unauthorizedEmail = `unauthorized-${Date.now()}@example.com`;

    const response = await request(app)
        .post("/api/auth/register")
        .send({
            email: unauthorizedEmail,
            password,
            customerId: "550e8400-e29b-41d4-a716-446655440000",
        });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe("VALIDATION_ERROR");

    const user = await userRepository.findByEmail(unauthorizedEmail);

    expect(user).toBeFalsy();
});

test("POST /api/auth/login should return a JWT token", async () => {
    const response = await request(app)
        .post("/api/auth/login")
        .send({ email, password });

    expect(response.status).toBe(200);

    accessToken = response.body.data.accessToken;

    expect(accessToken).toBeTruthy();
    expect(response.body.data.user.role).toBe("DISTRIBUTOR");
});

test("Login should reject a missing password with 400", async () => {
    const response = await request(app)
        .post("/api/auth/login")
        .send({ email });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.code).toBe("VALIDATION_ERROR");
});

test("Login should return the same error for invalid credentials", async () => {
    const wrongPassword = await request(app)
        .post("/api/auth/login")
        .send({
            email,
            password: "WrongPassword123!",
        });

    const unknownEmail = await request(app)
        .post("/api/auth/login")
        .send({
            email: "unknown-user@example.com",
            password,
        });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);

    expect(wrongPassword.body.message).toBeTruthy();
    expect(wrongPassword.body.message)
        .toBe(unknownEmail.body.message);

    expect(wrongPassword.body.code)
        .toBe("INVALID_CREDENTIALS");

    expect(unknownEmail.body.code)
        .toBe("INVALID_CREDENTIALS");
});

test("Login should compare password against a dummy hash for an unknown email", async () => {
    const compareSpy = jest.spyOn(bcrypt, "compare");

    try {
        const response = await request(app)
            .post("/api/auth/login")
            .send({
                email: "another-unknown-user@example.com",
                password,
            });

        expect(response.status).toBe(401);

        expect(compareSpy).toHaveBeenCalledWith(
            password,
            expect.stringMatching(/^\$2[aby]\$12\$/)
        );
    } finally {
        compareSpy.mockRestore();
    }
});

test("GET /api/auth/me should return the authenticated user", async () => {
    const response = await request(app)
        .get("/api/auth/me")
        .set("Authorization", `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.role).toBe("DISTRIBUTOR");
    expect(response.body.data.userId).toBeTruthy();
});

test("Protected routes should reject a missing token", async () => {
    const response = await request(app)
        .get("/api/auth/me");

    expect(response.status).toBe(401);
});

test("Protected routes should reject an invalid token", async () => {
    const response = await request(app)
        .get("/api/auth/me")
        .set("Authorization", "Bearer invalid-token");

    expect(response.status).toBe(401);
});

test("Distributor should not access admin-only customer routes", async () => {
    const response = await request(app)
        .get("/api/customers")
        .set("Authorization", `Bearer ${accessToken}`);

    expect(response.status).toBe(403);
});
