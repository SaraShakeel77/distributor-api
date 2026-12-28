
const { z } = require("zod");

const customerSchema = z.object({
    name: z.string().trim().min(1, "Name is required"),

    email: z.string().trim().toLowerCase().pipe(z.email()),

    phone: z.string().optional(),

    company: z.string().trim().min(1, "Company is required"),

    status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
}).strict();

const updateCustomerSchema = z.object({
    name: z.string().trim().min(1, "Name is required").optional(),

    email: z.string().trim().toLowerCase().pipe(z.email()).optional(),

    phone: z.string().optional(),

    company: z.string().trim().min(1, "Company is required").optional(),

    status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
}).strict().refine(
    (data) => Object.keys(data).length > 0,
    {
        message: "At least one field is required for update",
    }
);

module.exports = {
    customerSchema,
    updateCustomerSchema,
};
