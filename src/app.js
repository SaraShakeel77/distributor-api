
const express = require("express");
const app = express();

const healthRoutes = require("./routes/health.routes");
const customerRoutes = require("./routes/customer.routes");
const productRoutes = require("./routes/product.routes");
const authRoutes = require("./routes/auth.routes");
const orderRoutes = require("./routes/order.routes");
const erpSyncRoutes = require("./routes/erpSync.routes");
const requestLogger = require("./middleware/requestLogger");
const notfound = require("./middleware/notfound");
const errorHandler = require("./middleware/errorHandler");

app.use(express.json());
app.use(requestLogger);

app.use(healthRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/products", productRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/sync", erpSyncRoutes);

app.use(notfound);
app.use(errorHandler);

module.exports = app;
