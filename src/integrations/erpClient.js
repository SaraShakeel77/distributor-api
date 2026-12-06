
const axios = require("axios");
const AppError = require("../Errors/AppError");

const erpClient = axios.create({
    baseURL: process.env.ERP_BASE_URL,
    timeout: 5000,
    headers: {
        "Content-Type": "application/json",
    },
});

const sleep = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms));

const requestWithRetry = async (request) => {
    const maxRetries = 3;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            console.log(`ERP request attempt: ${attempt + 1}`);

            return await request();

        } catch (error) {
            const status = error.response?.status;

            const isServerError = status >= 500;
            const isNetworkError = !error.response;

            const shouldRetry = isServerError || isNetworkError;

            if (!shouldRetry || attempt === maxRetries) {

                if (
                    error.code === "ECONNABORTED" ||
                    error.code === "ETIMEDOUT"
                ) {
                    throw new AppError(
                        "External ERP request timed out",
                        502,
                        "ERP_TIMEOUT"
                    );
                }

                if (status >= 400 && status < 500) {
                    throw new AppError(
                        "External ERP rejected the request",
                        502,
                        "ERP_REQUEST_FAILED"
                    );
                }

                throw new AppError(
                    "External ERP service is unavailable",
                    502,
                    "ERP_UNAVAILABLE"
                );
            }

            const delay = 500 * Math.pow(2, attempt);

            console.log(`Retrying after ${delay}ms...`);

            await sleep(delay);
        }
    }
};

const getWithRetry = async (endpoint) => {
    return requestWithRetry(() => erpClient.get(endpoint));
};

const postWithRetry = async (endpoint, data) => {
    return requestWithRetry(() => erpClient.post(endpoint, data));
};

module.exports = {
    erpClient,
    getWithRetry,
    postWithRetry,
};
