const errorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    // Malformed JSON
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({
            success: false,
            message: "Invalid JSON request body",
            code: "INVALID_JSON",
        });
    }

    // PostgreSQL errors
    switch (err.code) {
        case "23505": // Duplicate key
            return res.status(409).json({
                success: false,
                message: "A record with this value already exists",
                code: "DUPLICATE_RESOURCE",
            });

        case "22P02": // Invalid UUID or data format
            return res.status(400).json({
                success: false,
                message: "Invalid identifier or data format",
                code: "INVALID_IDENTIFIER",
            });

        case "23503": // Foreign key violation
            return res.status(409).json({
                success: false,
                message: "Operation conflicts with an existing relationship",
                code: "FOREIGN_KEY_CONFLICT",
            });

        case "40P01": // Deadlock detected
            return res.status(503).json({
                success: false,
                message: "Database deadlock detected. Please retry the operation.",
                code: "DATABASE_DEADLOCK",
            });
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
        return res.status(503).json({
            success: false,
            message: "Database service is currently unavailable",
            code: "DATABASE_UNAVAILABLE",
        });
    }

    // Operational client errors
    if (
        err.isOperational &&
        Number.isInteger(err.statusCode) &&
        err.statusCode >= 400 &&
        err.statusCode < 500
    ) {
        return res.status(err.statusCode).json({
            success: false,
            message: err.message,
            code: err.code || "APPLICATION_ERROR",
            ...(err.details ? { details: err.details } : {}),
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

    console.error("Unhandled application error:", err);

    return res.status(500).json({
        success: false,
        message: "Internal Server Error",
        code: "INTERNAL_SERVER_ERROR",
    });
};

module.exports = errorHandler;