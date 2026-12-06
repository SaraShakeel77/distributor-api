require("dotenv").config();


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

        removeOnComplete: false,
        removeOnFail: false,
    },
});

module.exports = orderQueue;
