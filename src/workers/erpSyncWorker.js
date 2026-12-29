require("dotenv").config();

const { Worker } = require("bullmq");

const {
    syncProducts,
    syncInventory,
} = require("../services/erpSync.service");

const erpSyncWorker = new Worker(
    "erp-sync",
    async (job) => {
        const { syncRunId, type } = job.data;

        console.log(`Starting ${type} sync: ${syncRunId}`);

        if (type === "PRODUCTS") {
            return await syncProducts(syncRunId);
        }

        if (type === "INVENTORY") {
            return await syncInventory(syncRunId);
        }

        throw new Error(`Unknown ERP sync type: ${type}`);
    },
    {
        connection: {
            host: process.env.REDIS_HOST || "localhost",
            port: Number(process.env.REDIS_PORT) || 6379,
        },
        concurrency: 2,
    }
);

erpSyncWorker.on("completed", (job) => {
    console.log(`ERP sync job ${job.id} completed`);
});

erpSyncWorker.on("failed", (job, error) => {
    console.error(`ERP sync job ${job?.id} failed: ${error.message}`);
});

erpSyncWorker.on("error", (error) => {
    console.error("ERP worker error:", error.message);
});

module.exports = erpSyncWorker;