
const errorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    // Database connection errors
    const databaseConnectionErrors = [
        "ECONNREFUSED",
        "ECONNRESET",
        "ETIMEDOUT",
        "ENOTFOUND",
        "57P01",
        "57P02",
        "57P03",
    ];

    if (databaseConnectionErrors.includes(err.code)) {
        console.error("Database connection error:", err.message);

        return res.status(503).json({
            success: false,
            message: "Database service is currently unavailable",
            code: "DATABASE_UNAVAILABLE",
        });
    }

    // Client and application errors
    if (
        Number.isInteger(err.statusCode) &&
        err.statusCode >= 400 &&
        err.statusCode < 500
    ) {
        return res.status(err.statusCode).json({
            success: false,
            message: err.message,
            code: err.code || "APPLICATION_ERROR",
        });
    }

    // ERP upstream errors
    if (
        err.isOperational &&
        [502, 503, 504].includes(err.statusCode)
    ) {
        return res.status(err.statusCode).json({
            success: false,
            message: err.message,
            code: err.code || "EXTERNAL_SERVICE_ERROR",
        });
    }

    // Unexpected errors
    console.error("Unhandled application error:", err.message);

    return res.status(500).json({
        success: false,
        message: "Internal Server Error",
        code: "INTERNAL_SERVER_ERROR",
    });
};

module.exports = errorHandler;
