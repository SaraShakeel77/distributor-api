
const BASE_URL = "http://localhost:5000";
const TOKEN = process.env.TEST_TOKEN;
const PRODUCT_ID = process.env.TEST_PRODUCT_ID;

const TOTAL_REQUESTS = 20;

async function placeOrder(number) {
    try {
        const response = await fetch(`${BASE_URL}/api/orders`, {
            method: "POST",

            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${TOKEN}`,
            },

            body: JSON.stringify({
                items: [
                    {
                        productId: PRODUCT_ID,
                        quantity: 1,
                    },
                ],
            }),
        });

        const data = await response.json();

        return {
            request: number,
            status: response.status,
            success: response.ok,
            message: data.message || data.error || "",
        };

    } catch (error) {
        return {
            request: number,
            status: "NETWORK ERROR",
            success: false,
            message: error.message,
        };
    }
}

async function runTest() {

    if (!TOKEN || !PRODUCT_ID) {
        throw new Error("TEST_TOKEN or TEST_PRODUCT_ID is missing.");
    }

    console.log(`Sending ${TOTAL_REQUESTS} orders simultaneously...\n`);

    const results = await Promise.all(
        Array.from(
            { length: TOTAL_REQUESTS },
            (_, index) => placeOrder(index + 1)
        )
    );

    const successful = results.filter(result => result.success);

    const rejected = results.filter(
        result => result.status === 409
    );

    const otherFailures = results.filter(
        result => !result.success && result.status !== 409
    );

    console.log("========== INDIVIDUAL RESULTS ==========");

    results.forEach(result => {
        console.log(
            `Request ${result.request}: ${result.status}`
        );
    });

    console.log("\n========== SUMMARY ==========");

    console.log("Total requests:", TOTAL_REQUESTS);
    console.log("Successful orders:", successful.length);
    console.log("Rejected (409):", rejected.length);
    console.log("Other failures:", otherFailures.length);
}

runTest().catch(console.error);
