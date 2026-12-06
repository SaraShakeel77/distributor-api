const { test, after } = require("node:test");

const assert = require("node:assert/strict");
const request = require("supertest");

const app = require("../src/app");

test("GET /health should return 200 and service status", async () => {
    const response = await request(app).get("/health");

    assert.equal(response.status, 200);

    assert.deepEqual(response.body, {
        status: "ok",
        service: "distributor-api",
    });
});

const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");

after(async () => {
    await Promise.all([
        orderQueue.close(),
        pool.end(),
    ]);
});