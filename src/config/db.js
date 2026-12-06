
const { Pool } = require("pg");
if (
    process.env.NODE_ENV === "test" &&
    process.env.DB_NAME !== "distributor_test_db"
) {
    throw new Error(
        "Tests must use distributor_test_db. Check .env.test configuration."
    );
}
const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,

    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
});

pool.on("connect", () => {
    console.log("New PostgreSQL connection established.");
});

pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL pool error:", error.message);
});


module.exports = pool;
