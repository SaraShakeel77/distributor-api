
const express = require("express");
const swaggerUi = require("swagger-ui-express");
const YAML = require("yaml");
const fs = require("node:fs");
const path = require("node:path");

const app = express();

// Load OpenAPI documentation
const openApiDocument = YAML.parse(
    fs.readFileSync(
        path.join(__dirname, "../docs/openapi.yaml"),
        "utf8"
    )
);

// Routes
const healthRoutes = require("./routes/health.routes");
const userRoutes = require("./routes/user.routes");
const customerRoutes = require("./routes/customer.routes");
const productRoutes = require("./routes/product.routes");
const authRoutes = require("./routes/auth.routes");
const orderRoutes = require("./routes/order.routes");
const erpSyncRoutes = require("./routes/erpSync.routes");

// Middleware
const requestLogger = require("./middleware/requestLogger");
const notfound = require("./middleware/notfound");
const errorHandler = require("./middleware/errorHandler");

app.use(express.json());
app.use(requestLogger);

// API routes
app.use(healthRoutes);
app.use("/api/users", userRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/products", productRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/sync", erpSyncRoutes);

// Swagger documentation
if (
    process.env.NODE_ENV !== "production" ||
    process.env.ENABLE_API_DOCS === "true"
) {
    app.use(
        "/docs",
        swaggerUi.serve,
        swaggerUi.setup(openApiDocument)
    );
}

// Error handling
app.use(notfound);
app.use(errorHandler);

module.exports = app;
