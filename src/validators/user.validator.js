const { z } = require("zod");

const assignCustomerSchema = z.object({
    customerId: z.string().uuid("Invalid customer ID"),
}).strict();

const userIdParamSchema = z.object({
    userId: z.string().uuid("Invalid user ID"),
}).strict();

module.exports = {
    assignCustomerSchema,
    userIdParamSchema,
};