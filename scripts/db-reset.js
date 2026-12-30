
const fs = require("fs");
const path = require("path");
const pool = require("../src/config/db");

const ALLOWED_DATABASE = "distributor_db";

const resetDatabase = async () => {
    let client;

    try {
        // Block production database reset
        if (process.env.NODE_ENV === "production") {
            throw new Error(
                "Database reset is not allowed in production."
            );
        }

        // Verify database name before connecting
        if (process.env.DB_NAME !== ALLOWED_DATABASE) {
            throw new Error(
                `Database reset blocked. Only ${ALLOWED_DATABASE} is allowed.`
            );
        }

        client = await pool.connect();

        // Verify actual connected database
        const result = await client.query(
            "SELECT current_database() AS database_name"
        );

        if (result.rows[0].database_name !== ALLOWED_DATABASE) {
            throw new Error(
                "Connected to an unexpected database."
            );
        }

        console.log("Connected database verified.");

        await client.query("BEGIN");

        // Drop existing public tables
        await client.query(`
            DO $$ DECLARE
                table_record RECORD;
            BEGIN
                FOR table_record IN
                    SELECT tablename
                    FROM pg_tables
                    WHERE schemaname = 'public'
                LOOP
                    EXECUTE format(
                        'DROP TABLE IF EXISTS public.%I CASCADE',
                        table_record.tablename
                    );
                END LOOP;
            END $$;
        `);

        console.log("Existing tables dropped.");

        // Execute schema.sql
        const schemaPath = path.join(
            __dirname,
            "..",
            "db",
            "schema.sql"
        );

        const schema = fs.readFileSync(schemaPath, "utf8");

        await client.query(schema);

        console.log("schema.sql executed successfully.");

        // Execute seed.sql if it exists
        const seedPath = path.join(
            __dirname,
            "..",
            "db",
            "seed.sql"
        );

        if (fs.existsSync(seedPath)) {
            const seed = fs.readFileSync(seedPath, "utf8");

            await client.query(seed);

            console.log("seed.sql executed successfully.");
        } else {
            console.log("seed.sql not found. Skipping seed.");
        }

        await client.query("COMMIT");

        console.log("Database reset completed successfully.");

    } catch (error) {
        if (client) {
            try {
                await client.query("ROLLBACK");
            } catch (rollbackError) {
                console.error(
                    "Rollback failed:",
                    rollbackError.message
                );
            }
        }

        console.error("Database reset failed:", error.message);
        process.exitCode = 1;

    } finally {
        if (client) {
            client.release();
        }

        await pool.end();
    }
};

resetDatabase();
