
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const pool = require("../src/config/db");

const BASE_URL = "http://localhost:5000";
const TOKEN = process.env.TEST_TOKEN;
const PRODUCT_A_ID = process.env.TEST_PRODUCT_A_ID;
const PRODUCT_B_ID = process.env.TEST_PRODUCT_B_ID;

const TOTAL_REQUESTS = 20;

async function getStock(productId) {
    const result = await pool.query(
        `SELECT
            COALESCE(SUM(available_quantity), 0) AS available,
            COALESCE(SUM(reserved_quantity), 0) AS reserved
         FROM inventory
         WHERE product_id = $1`,
        [productId]
    );

    return {
        available: Number(result.rows[0].available),
        reserved: Number(result.rows[0].reserved)
    };
}

async function placeOrder(number) {
    // Alternate product order to test opposite locking sequences
    const items = number % 2 === 0
        ? [
            { productId: PRODUCT_A_ID, quantity: 1 },
            { productId: PRODUCT_B_ID, quantity: 1 }
        ]
        : [
            { productId: PRODUCT_B_ID, quantity: 1 },
            { productId: PRODUCT_A_ID, quantity: 1 }
        ];

    try {
        const response = await fetch(`${BASE_URL}/api/orders`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${TOKEN}`,
                "Idempotency-Key": randomUUID()
            },
            body: JSON.stringify({ items })
        });

        const data = await response.json();

        return {
            request: number,
            status: response.status,
            success: response.ok,
            message:
                data.message ||
                data.error ||
                data.code ||
                JSON.stringify(data) ||
                "No message returned"
        };
    } catch (error) {
        return {
            request: number,
            status: "NETWORK ERROR",
            success: false,
            message: error.message
        };
    }
}

async function runTest() {
    try {
        // Validate environment variables
        if (!TOKEN || !PRODUCT_A_ID || !PRODUCT_B_ID) {
            throw new Error(
                "TEST_TOKEN, TEST_PRODUCT_A_ID or TEST_PRODUCT_B_ID is missing."
            );
        }

        assert.notEqual(
            PRODUCT_A_ID,
            PRODUCT_B_ID,
            "Product A and Product B must be different."
        );

        // Capture initial stock
        const initialA = await getStock(PRODUCT_A_ID);
        const initialB = await getStock(PRODUCT_B_ID);

        console.log("========== INITIAL STOCK ==========");
        console.log("Product A:", initialA);
        console.log("Product B:", initialB);

        console.log(
            `\nSending ${TOTAL_REQUESTS} mixed orders simultaneously...\n`
        );

        const results = await Promise.all(
            Array.from(
                { length: TOTAL_REQUESTS },
                (_, index) => placeOrder(index + 1)
            )
        );

        const successful = results.filter(
            result => result.success
        );

        const rejected = results.filter(
            result => result.status === 409
        );

        const otherFailures = results.filter(
            result => !result.success && result.status !== 409
        );

        // Display status AND response message for every request
        console.log("\n========== INDIVIDUAL RESULTS ==========");

        results.forEach(result => {
            console.log(
                `Request ${result.request}: ${result.status} - ${result.message}`
            );
        });

        // Read final stock after all requests complete
        const finalA = await getStock(PRODUCT_A_ID);
        const finalB = await getStock(PRODUCT_B_ID);

        // Each successful order reserves one unit of each product
        const expectedAvailableA =
            initialA.available - successful.length;

        const expectedAvailableB =
            initialB.available - successful.length;

        const expectedReservedA =
            initialA.reserved + successful.length;

        const expectedReservedB =
            initialB.reserved + successful.length;

        console.log("\n========== STOCK VERIFICATION ==========");
        console.log("Product A final stock:", finalA);
        console.log("Product B final stock:", finalB);

        // Verify available stock
        assert.equal(
            finalA.available,
            expectedAvailableA,
            "Product A available stock does not match successful orders."
        );

        assert.equal(
            finalB.available,
            expectedAvailableB,
            "Product B available stock does not match successful orders."
        );

        // Verify reserved stock
        assert.equal(
            finalA.reserved,
            expectedReservedA,
            "Product A reserved stock is incorrect."
        );

        assert.equal(
            finalB.reserved,
            expectedReservedB,
            "Product B reserved stock is incorrect."
        );

        // Stock must never become negative
        assert.ok(
            finalA.available >= 0 && finalB.available >= 0,
            "Available stock must never be negative."
        );

        assert.ok(
            finalA.reserved >= 0 && finalB.reserved >= 0,
            "Reserved stock must never be negative."
        );

        // No unexpected failures should occur
        assert.equal(
            otherFailures.length,
            0,
            "Unexpected request failures occurred."
        );

        console.log("\n========== SUMMARY ==========");
        console.log("Total requests:", TOTAL_REQUESTS);
        console.log("Successful orders:", successful.length);
        console.log("Rejected (409):", rejected.length);
        console.log("Other failures:", otherFailures.length);

        console.log("\nAll concurrency assertions passed!");
    } finally {
        await pool.end();
    }
}

runTest().catch(error => {
    console.error("\nCONCURRENCY TEST FAILED:");
    console.error(error);
    process.exitCode = 1;
});
