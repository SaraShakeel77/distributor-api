
const pool = require("../config/db");

const MAX_RETRIES = 3;
const RETRYABLE_ERRORS = ["40P01", "40001"];

const delay = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms));

const withTransaction = async (callback) => {
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        const client = await pool.connect();

        try {
            await client.query("BEGIN");

            const result = await callback(client);

            await client.query("COMMIT");

            return result;
        } catch (error) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                // Preserve the original transaction error
            }

            const shouldRetry =
                RETRYABLE_ERRORS.includes(error.code) &&
                attempt < MAX_RETRIES;

            if (!shouldRetry) {
                throw error;
            }

            await delay(100 * attempt);
        } finally {
            client.release();
        }
    }
};

module.exports = withTransaction;
