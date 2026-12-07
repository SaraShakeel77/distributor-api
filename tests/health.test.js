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

test("GET /health should return 200 when database is available", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
        status: "ok",
        service: "distributor-api",
    });
});

test("GET /health should return 503 when database is unavailable", async () => {
    const originalQuery = pool.query;

    pool.query = async () => {
        throw new Error("Simulated database failure");
    };

    try {
        const response = await request(app).get("/health");

        expect(response.status).toBe(503);
        expect(response.body.error.code).toBe("DATABASE_UNAVAILABLE");
        expect(JSON.stringify(response.body)).not.toContain("stack");
    } finally {
        pool.query = originalQuery;
    }
});