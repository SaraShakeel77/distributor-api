
const { z } = require("zod");

const createOrderSchema = z.object({
    items: z.array(
        z.object({
            productId: z.string().uuid(),
            quantity: z.number().int().positive()
        }).strict()
    ).min(1, "Order must contain at least one item")
}).strict();

const updateOrderStatusSchema = z.object({
    status: z.enum([
        "PENDING",
        "CONFIRMED",
        "SHIPPED",
        "DELIVERED",
        "CANCELLED"
    ])
}).strict();

module.exports = {
    createOrderSchema,
    updateOrderStatusSchema
};
