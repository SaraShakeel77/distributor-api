
require("dotenv").config();

const fs = require("fs");
const path = require("path");
const pool = require("../src/config/db");

const runMigrations = async () => {
    let client;

    try {
        client = await pool.connect();

        await client.query(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
                filename VARCHAR(255) PRIMARY KEY,
                applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
        `);

        const migrationsDirectory = path.join(
            __dirname,
            "..",
            "db",
            "migrations"
        );

        const files = fs
            .readdirSync(migrationsDirectory)
            .filter((file) => file.endsWith(".sql"))
            .sort();

        for (const file of files) {
            const existing = await client.query(
                `SELECT filename
                 FROM schema_migrations
                 WHERE filename = $1`,
                [file]
            );

            if (existing.rowCount > 0) {
                console.log(`Already applied: ${file}`);
                continue;
            }

            const migrationPath = path.join(
                migrationsDirectory,
                file
            );

            const sql = fs.readFileSync(migrationPath, "utf8");

            await client.query("BEGIN");

            try {
                await client.query(sql);

                await client.query(
                    `INSERT INTO schema_migrations (filename)
                     VALUES ($1)`,
                    [file]
                );

                await client.query("COMMIT");

                console.log(`Applied: ${file}`);
            } catch (error) {
                await client.query("ROLLBACK");
                throw error;
            }
        }

        console.log("Database migrations completed.");
    } catch (error) {
        console.error("Migration failed:", error.message);
        process.exitCode = 1;
    } finally {
        if (client) {
            client.release();
        }

        await pool.end();
    }
};

runMigrations();
