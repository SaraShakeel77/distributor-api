
const request = require("supertest");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");

const app = require("../src/app");
const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");

const customerIds = [];
const userIds = [];

let adminToken;
let distributorToken;
let distributorUserId;

const createUser = async (role) => {
    const email = `user-test-${randomUUID()}@example.com`;

    const result = await pool.query(
        `INSERT INTO users (email, password_hash, role, customer_id)
         VALUES ($1, $2, $3, NULL)
         RETURNING id`,
        [email, "test-password-hash", role]
    );

    const userId = result.rows[0].id;
    userIds.push(userId);

    return {
        userId,
        token: jwt.sign(
            { userId, role, customerId: null },
            process.env.JWT_SECRET,
            { expiresIn: "1h" }
        ),
    };
};

const createCustomer = async (status = "ACTIVE") => {
    const result = await pool.query(
        `INSERT INTO customers (name, email, company, status)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [
            "User Assignment Test",
            `customer-${randomUUID()}@example.com`,
            "Test Company",
            status,
        ]
    );

    const customerId = result.rows[0].id;
    customerIds.push(customerId);

    return customerId;
};

beforeAll(async () => {
    const admin = await createUser("ADMIN");
    const distributor = await createUser("DISTRIBUTOR");

    adminToken = admin.token;
    distributorToken = distributor.token;
    distributorUserId = distributor.userId;

    await createCustomer("ACTIVE");
    await createCustomer("INACTIVE");
});

afterAll(async () => {
    try {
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

test("ADMIN should successfully assign an active customer to a distributor", async () => {
    const response = await request(app)
        .patch(`/api/users/${distributorUserId}/customer`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
            customerId: customerIds[0],
        });

    expect(response.status).toBe(200);
    expect(response.body.data.customerId).toBe(customerIds[0]);
    expect(response.body.data.message).toBe(
        "Customer assigned successfully"
    );

    const user = await pool.query(
        "SELECT customer_id FROM users WHERE id = $1",
        [distributorUserId]
    );

    expect(user.rows[0].customer_id).toBe(customerIds[0]);
});

test("DISTRIBUTOR should not assign a customer", async () => {
    const response = await request(app)
        .patch(`/api/users/${distributorUserId}/customer`)
        .set("Authorization", `Bearer ${distributorToken}`)
        .send({
            customerId: customerIds[0],
        });

    expect(response.status).toBe(403);
});

test("Customer assignment should reject a missing token", async () => {
    const response = await request(app)
        .patch(`/api/users/${distributorUserId}/customer`)
        .send({
            customerId: customerIds[0],
        });

    expect(response.status).toBe(401);
});

test("Customer assignment should reject an invalid customer UUID", async () => {
    const response = await request(app)
        .patch(`/api/users/${distributorUserId}/customer`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
            customerId: "invalid-uuid",
        });

    expect(response.status).toBe(400);
});

test("ADMIN should not assign an inactive customer", async () => {
    const response = await request(app)
        .patch(`/api/users/${distributorUserId}/customer`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({
            customerId: customerIds[1],
        });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe("CUSTOMER_INACTIVE");
});
