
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

const createToken = (role) => {
    return jwt.sign(
        {
            userId: randomUUID(),
            role,
        },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    );
};

beforeAll(async () => {
    adminToken = createToken("ADMIN");
    distributorToken = createToken("DISTRIBUTOR");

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

    // Reset previous calls
    getSpy.mockClear();

    const response = await request(app)
        .post("/api/sync/products")
        .set("Authorization", `Bearer ${adminToken}`);

    console.log(
    "PRODUCT SYNC ERRORS:",
    JSON.stringify(response.body.data.errors, null, 2)
);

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

    console.log(
    "INVENTORY SYNC ERRORS:",
    JSON.stringify(response.body.data.errors, null, 2)
);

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

test("DISTRIBUTOR should not access ERP sync endpoints", async () => {
    const response = await request(app)
        .post("/api/sync/products")
        .set("Authorization", `Bearer ${distributorToken}`);

    expect(response.status).toBe(403);
});

test("ERP failure should return 502 and create a FAILED sync log", async () => {
    const getSpy = jest.spyOn(erpClient, "get").mockRejectedValue({
        message: "ERP server error",
        response: {
            status: 500,
        },
    });

    // Do not count calls from previous tests
    getSpy.mockClear();

    const response = await request(app)
        .post("/api/sync/products")
        .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(502);
    expect(response.body.code).toBe("ERP_UNAVAILABLE");

    // Initial request + 3 retries
    expect(getSpy).toHaveBeenCalledTimes(4);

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
