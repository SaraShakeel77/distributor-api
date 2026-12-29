const { Queue } = require("bullmq");

const erpSyncQueue = new Queue("erp-sync", {
    connection: {
        host: process.env.REDIS_HOST || "localhost",
        port: Number(process.env.REDIS_PORT) || 6379,
    },

    defaultJobOptions: {
        attempts: 3,

        backoff: {
            type: "exponential",
            delay: 2000,
        },

        removeOnComplete: false,
        removeOnFail: false,
    },
});

module.exports = erpSyncQueue;