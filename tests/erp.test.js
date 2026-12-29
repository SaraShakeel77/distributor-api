
const request = require("supertest");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");

const app = require("../src/app");
const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");
const { erpClient } = require("../src/integrations/erpClient");

const productSku = `ERP-JEST-${randomUUID()}`;
const inventorySku = `ERP-INV-${randomUUID()}`;
const warehouse = `JEST-WH-${randomUUID().slice(0, 8)}`;

const suiteStartedAt = new Date();

let inventoryProductId;
let adminToken;
let distributorToken;

const userIds = [];

// Create a token using an actual database user
const createToken = async (role) => {
    const email = `erp-${role.toLowerCase()}-${randomUUID()}@example.com`;

    const result = await pool.query(
        `INSERT INTO users (email, password_hash, role, customer_id)
         VALUES ($1, $2, $3, NULL)
         RETURNING id`,
        [email, "test-password-hash", role]
    );

    const userId = result.rows[0].id;
    userIds.push(userId);

    return jwt.sign(
        {
            userId,
            role,
            customerId: null,
        },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    );
};

beforeAll(async () => {
    adminToken = await createToken("ADMIN");
    distributorToken = await createToken("DISTRIBUTOR");

    // Create a product for inventory synchronization
    const result = await pool.query(
        `INSERT INTO products
            (sku, name, category, price, status)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
            inventorySku,
            "ERP Inventory Test Product",
            "JEST-ERP",
            15.00,
            "ACTIVE",
        ]
    );

    inventoryProductId = result.rows[0].id;

    // Create inventory with existing reserved quantity
    await pool.query(
        `INSERT INTO inventory
            (product_id, warehouse, available_quantity, reserved_quantity)
         VALUES ($1, $2, $3, $4)`,
        [inventoryProductId, warehouse, 5, 3]
    );
});

afterAll(async () => {
    try {
        await pool.query(
            `DELETE FROM sync_runs
             WHERE started_at >= $1`,
            [suiteStartedAt]
        );

        if (inventoryProductId) {
            await pool.query(
                "DELETE FROM inventory WHERE product_id = $1",
                [inventoryProductId]
            );
        }

        await pool.query(
            "DELETE FROM products WHERE sku = ANY($1::text[])",
            [[productSku, inventorySku]]
        );

        // Delete test users
        if (userIds.length) {
            await pool.query(
                "DELETE FROM users WHERE id = ANY($1::uuid[])",
                [userIds]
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

test("ADMIN should successfully synchronize ERP products", async () => {
    const getSpy = jest.spyOn(erpClient, "get").mockResolvedValue({
        data: {
            success: true,
            data: [
                {
                    MATNR: productSku,
                    MAKTX: "ERP Test Product",
                    MATKL: "JEST-ERP",
                    NETPR: "12.50",
                },
            ],
        },
    });

    getSpy.mockClear();

    const response = await request(app)
        .post("/api/sync/products")
        .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("SUCCESS");
    expect(response.body.data.fetched).toBe(1);
    expect(response.body.data.saved).toBe(1);
    expect(response.body.data.skipped).toBe(0);

    const product = await pool.query(
        "SELECT * FROM products WHERE sku = $1",
        [productSku]
    );

    expect(product.rows).toHaveLength(1);
    expect(Number(product.rows[0].price)).toBe(12.5);
});

test("ADMIN should successfully synchronize ERP inventory", async () => {
    const getSpy = jest.spyOn(erpClient, "get").mockResolvedValue({
        data: {
            success: true,
            data: [
                {
                    MATNR: inventorySku,
                    WERKS: warehouse,
                    LABST: 20,
                },
            ],
        },
    });

    getSpy.mockClear();

    const response = await request(app)
        .post("/api/sync/inventory")
        .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe("SUCCESS");
    expect(response.body.data.saved).toBe(1);

    const inventory = await pool.query(
        `SELECT available_quantity, reserved_quantity
         FROM inventory
         WHERE product_id = $1 AND warehouse = $2`,
        [inventoryProductId, warehouse]
    );

    expect(inventory.rows).toHaveLength(1);
    expect(Number(inventory.rows[0].available_quantity)).toBe(20);
    expect(Number(inventory.rows[0].reserved_quantity)).toBe(3);
});

test("ADMIN should record a failed ERP product synchronization", async () => {
    jest.spyOn(erpClient, "get").mockRejectedValue(
        new Error("ERP test failure")
    );

    const response = await request(app)
        .post("/api/sync/products")
        .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(502);

    const syncRun = await pool.query(
        `SELECT *
         FROM sync_runs
         WHERE type = 'PRODUCTS'
         ORDER BY started_at DESC
         LIMIT 1`
    );

    expect(syncRun.rows).toHaveLength(1);
    expect(syncRun.rows[0].status).toBe("FAILED");
    expect(Number(syncRun.rows[0].saved)).toBe(0);
}, 10000);
