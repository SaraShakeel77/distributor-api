
const request = require("supertest");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");

jest.mock("../src/integrations/erpClient", () => ({
    getWithRetry: jest.fn(),
}));

const app = require("../src/app");
const pool = require("../src/config/db");
const orderQueue = require("../src/queues/orderQueue");
const erpSyncQueue = require("../src/queues/erpSyncQueue");

const { getWithRetry } = require("../src/integrations/erpClient");

const {
    createQueuedSyncRun,
} = require("../src/repositories/erpSync.repository");

const {
    syncProducts,
    syncInventory,
} = require("../src/services/erpSync.service");

const productSku = `ERP-JEST-${randomUUID()}`;
const inventorySku = `ERP-INV-${randomUUID()}`;
const warehouse = `JEST-WH-${randomUUID().slice(0, 8)}`;

let inventoryProductId;
let adminToken;
let distributorToken;

const userIds = [];
const syncRunIds = [];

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

const createSyncRun = async (type) => {
    const syncRun = await createQueuedSyncRun(type);
    syncRunIds.push(syncRun.id);
    return syncRun;
};

beforeAll(async () => {
    adminToken = await createToken("ADMIN");
    distributorToken = await createToken("DISTRIBUTOR");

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

    await pool.query(
        `INSERT INTO inventory
            (
                product_id,
                warehouse,
                on_hand_quantity,
                available_quantity,
                reserved_quantity
            )
         VALUES ($1, $2, $3, $4, $5)`,
        [inventoryProductId, warehouse, 8, 5, 3]
    );
});

beforeEach(() => {
    getWithRetry.mockReset();
});

// Test 1: Product sync should be queued
test("ADMIN should successfully queue ERP product synchronization", async () => {
    const addSpy = jest
        .spyOn(erpSyncQueue, "add")
        .mockResolvedValue({ id: "mock-product-job" });

    const response = await request(app)
        .post("/api/sync/products")
        .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(202);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe("QUEUED");

    const syncRunId = response.body.data.syncRunId;

    expect(syncRunId).toBeDefined();

    expect(addSpy).toHaveBeenCalledWith(
        "sync-products",
        {
            syncRunId,
            type: "PRODUCTS",
        },
        {
            jobId: syncRunId,
        }
    );

    const syncRun = await pool.query(
        "SELECT * FROM sync_runs WHERE id = $1",
        [syncRunId]
    );

    expect(syncRun.rows).toHaveLength(1);
    expect(syncRun.rows[0].status).toBe("QUEUED");

    syncRunIds.push(syncRunId);
});

// Test 2: Inventory sync should be queued
test("ADMIN should successfully queue ERP inventory synchronization", async () => {
    const addSpy = jest
        .spyOn(erpSyncQueue, "add")
        .mockResolvedValue({ id: "mock-inventory-job" });

    const response = await request(app)
        .post("/api/sync/inventory")
        .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(202);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe("QUEUED");

    const syncRunId = response.body.data.syncRunId;

    expect(syncRunId).toBeDefined();

    expect(addSpy).toHaveBeenCalledWith(
        "sync-inventory",
        {
            syncRunId,
            type: "INVENTORY",
        },
        {
            jobId: syncRunId,
        }
    );

    const syncRun = await pool.query(
        "SELECT * FROM sync_runs WHERE id = $1",
        [syncRunId]
    );

    expect(syncRun.rows).toHaveLength(1);
    expect(syncRun.rows[0].status).toBe("QUEUED");

    syncRunIds.push(syncRunId);
});

// Test 3: Background product sync
test("ERP worker should successfully synchronize products", async () => {
    const syncRun = await createSyncRun("PRODUCTS");

    getWithRetry.mockResolvedValue({
        data: {
            success: true,
            data: [
                {
                    MATNR: productSku,
                    MAKTX: "ERP Test Product",
                    MATKL: "BEV",
                    NETPR: "12.50",
                },
            ],
        },
    });

    const result = await syncProducts(syncRun.id);

    expect(result.status).toBe("SUCCESS");
    expect(Number(result.fetched)).toBe(1);
    expect(Number(result.saved)).toBe(1);
    expect(Number(result.skipped)).toBe(0);

    expect(getWithRetry).toHaveBeenCalledWith("/external/products");

    const product = await pool.query(
        "SELECT * FROM products WHERE sku = $1",
        [productSku]
    );

    expect(product.rows).toHaveLength(1);
    expect(Number(product.rows[0].price)).toBe(12.5);
});

// Test 4: Background inventory sync preserves reservations
test("ERP worker should synchronize inventory without overwriting reserved stock", async () => {
    const syncRun = await createSyncRun("INVENTORY");

    getWithRetry.mockResolvedValue({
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

    const result = await syncInventory(syncRun.id);

    expect(result.status).toBe("SUCCESS");
    expect(Number(result.saved)).toBe(1);

    expect(getWithRetry).toHaveBeenCalledWith("/external/inventory");

    const inventory = await pool.query(
        `SELECT
            on_hand_quantity,
            available_quantity,
            reserved_quantity
         FROM inventory
         WHERE product_id = $1 AND warehouse = $2`,
        [inventoryProductId, warehouse]
    );

    expect(inventory.rows).toHaveLength(1);

    expect(Number(inventory.rows[0].on_hand_quantity)).toBe(20);
    expect(Number(inventory.rows[0].available_quantity)).toBe(17);
    expect(Number(inventory.rows[0].reserved_quantity)).toBe(3);
});

// Test 5: Failed background sync should be recorded
test("ERP worker should record a failed product synchronization", async () => {
    const syncRun = await createSyncRun("PRODUCTS");

    getWithRetry.mockRejectedValue(
        new Error("ERP test failure")
    );

    await expect(
        syncProducts(syncRun.id)
    ).rejects.toThrow("ERP test failure");

    const result = await pool.query(
        "SELECT * FROM sync_runs WHERE id = $1",
        [syncRun.id]
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].status).toBe("FAILED");
    expect(Number(result.rows[0].saved)).toBe(0);
    expect(result.rows[0].errors).toBeDefined();
});

afterAll(async () => {
    try {
        if (syncRunIds.length) {
            await pool.query(
                "DELETE FROM sync_runs WHERE id = ANY($1::uuid[])",
                [syncRunIds]
            );
        }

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
            erpSyncQueue.close(),
            pool.end(),
        ]);
    }
});
