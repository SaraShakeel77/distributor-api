
require("dotenv").config();

const app = require("./src/app");
const pool = require("./src/config/db");

const PORT = process.env.PORT || 5000;

const startServer = async () => {
    try {
        // Verify database connection before starting the server
        await pool.query("SELECT 1");
        console.log("Database connection established.");

        const server = app.listen(PORT, () => {
            console.log(`Server running on port ${PORT}`);
        });

        // Graceful shutdown
        const shutdown = async (signal) => {
            console.log(`${signal} received. Shutting down server...`);

            server.close(async () => {
                try {
                    await pool.end();
                    console.log("Database pool closed.");
                    process.exit(0);
                } catch (error) {
                    console.error("Error closing database pool:", error.message);
                    process.exit(1);
                }
            });
        };

        process.on("SIGTERM", () => shutdown("SIGTERM"));
        process.on("SIGINT", () => shutdown("SIGINT"));

    } catch (error) {
        console.error("Unable to start server:", error.message);
        await pool.end();
        process.exit(1);
    }
};

startServer();
