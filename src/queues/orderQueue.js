
const { Queue } = require("bullmq");

const orderQueue = new Queue("order-events", {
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

        // Keep completed jobs for 24 hours, up to 1000 jobs.
        removeOnComplete: {
            age: 86400,
            count: 1000,
        },

        // Keep failed jobs for 7 days, up to 1000 jobs.
        removeOnFail: {
            age: 604800,
            count: 1000,
        },
    },
});

module.exports = orderQueue;
