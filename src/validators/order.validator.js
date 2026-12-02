
const { z } = require("zod");

const createOrderSchema = z.object({
    items: z.array(
        z.object({
            productId: z.string().uuid(),
            quantity: z.number().int().positive()
        })
    ).min(1, "Order must contain at least one item")
});

module.exports = {
    createOrderSchema
};
