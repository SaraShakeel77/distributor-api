const AppError = require("../Errors/AppError");

const validate = (schema, source = "body") => {
    return (req, res, next) => {

        // Handle missing request body
        if (source === "body" && req.body === undefined) {
            return next(
                new AppError(
                    "Request body is required",
                    400,
                    "VALIDATION_ERROR"
                )
            );
        }

        const result = schema.safeParse(req[source]);

        if (!result.success) {
            const details = result.error.issues.map((issue) => ({
                field: issue.path.length
                    ? issue.path.join(".")
                    : source,
                message: issue.message,
            }));

            return next(
                new AppError(
                    "Validation failed",
                    400,
                    "VALIDATION_ERROR",
                    details
                )
            );
        }

        req.validated = req.validated || {};
req.validated[source] = result.data;
        next();
    };
};

module.exports = validate;