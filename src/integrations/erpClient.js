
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

const getRetryAfterDelay = (error) => {
    const retryAfter = error.response?.headers?.["retry-after"];

    if (!retryAfter) return null;

    const seconds = Number(retryAfter);

    if (Number.isFinite(seconds)) {
        return Math.max(0, seconds * 1000);
    }

    const retryDate = Date.parse(retryAfter);

    if (!Number.isNaN(retryDate)) {
        return Math.max(0, retryDate - Date.now());
    }

    return null;
};

// Existing retry logic for ERP synchronization
const requestWithRetry = async (request) => {
    const maxRetries = 3;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
            return await request();
        } catch (error) {
            const status = error.response?.status;

            const isServerError = status >= 500;
            const isRateLimited = status === 429;
            const isNetworkError = !error.response;

            const shouldRetry =
                isServerError || isRateLimited || isNetworkError;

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

                if (status === 429) {
                    throw new AppError(
                        "External ERP rate limit exceeded",
                        502,
                        "ERP_RATE_LIMITED"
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

            const retryAfterDelay = isRateLimited
                ? getRetryAfterDelay(error)
                : null;

            const exponentialDelay =
                500 * Math.pow(2, attempt);

            const jitter = Math.floor(
                Math.random() * 500
            );

            const delay =
                retryAfterDelay !== null
                    ? retryAfterDelay
                    : exponentialDelay + jitter;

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

// Single-attempt request for BullMQ order processing
const postOnce = async (endpoint, data, idempotencyKey) => {
    try {
        return await erpClient.post(endpoint, data, {
            headers: {
                "Idempotency-Key": idempotencyKey,
            },
        });
    } catch (error) {
        const status = error.response?.status;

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

        if (status === 429) {
            throw new AppError(
                "External ERP rate limit exceeded",
                502,
                "ERP_RATE_LIMITED"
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
};

module.exports = {
    erpClient,
    getWithRetry,
    postWithRetry,
    postOnce,
};
