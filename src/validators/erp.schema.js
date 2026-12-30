
const { z } = require("zod");

// ERP Product Validation
const erpProductSchema = z.object({
    MATNR: z.string().trim().min(1, "Product number is required"),
    MAKTX: z.string().trim().min(1, "Product name is required"),
    MATKL: z.string().trim().min(1, "Product category is required"),

    NETPR: z.string()
        .trim()
        .regex(/^\d+(\.\d{1,2})?$/, "Price must be a valid non-negative number")
        .transform(Number),
}).strict();

// ERP Inventory Validation
const erpInventorySchema = z.object({
    MATNR: z.string().trim().min(1, "Product number is required"),
    WERKS: z.string().trim().min(1, "Warehouse is required"),
    LABST: z.number()
        .int()
        .min(0, "Stock cannot be negative"),
}).strict();

module.exports = {
    erpProductSchema,
    erpInventorySchema,
};
