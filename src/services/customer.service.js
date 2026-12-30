
const customerRepository = require("../repositories/customer.repository");
const AppError = require("../Errors/AppError");

const handleDatabaseError = (error) => {
    if (error.code === "23505") {
        throw new AppError(
            "Email already exists",
            409,
            "DUPLICATE_EMAIL"
        );
    }

    throw error;
};

const createCustomer = async (customerData) => {
    try {
        return await customerRepository.create(customerData);
    } catch (error) {
        handleDatabaseError(error);
    }
};

const getAllCustomers = async (page = 1, limit = 10) => {
    if (
        !Number.isSafeInteger(page) ||
        page < 1
    ) {
        throw new AppError(
            "Page must be a positive integer",
            400,
            "VALIDATION_ERROR"
        );
    }

    if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        throw new AppError(
            "Limit must be between 1 and 100",
            400,
            "VALIDATION_ERROR"
        );
    }

    const offset = (page - 1) * limit;

    if (!Number.isSafeInteger(offset)) {
        throw new AppError(
            "Invalid pagination parameters",
            400,
            "VALIDATION_ERROR"
        );
    }

    const [customers, totalRecords] = await Promise.all([
        customerRepository.findAll(limit, offset),
        customerRepository.countAll(),
    ]);

    return {
        customers,
        pagination: {
            page,
            limit,
            totalRecords,
            totalPages: Math.ceil(totalRecords / limit),
        },
    };
};

const getCustomerById = async (id) => {
    const customer = await customerRepository.findById(id);

    if (!customer) {
        throw new AppError(
            "Customer not found",
            404,
            "CUSTOMER_NOT_FOUND"
        );
    }

    return customer;
};

const updateCustomer = async (id, updatedData) => {
    const existingCustomer = await customerRepository.findById(id);

    if (!existingCustomer) {
        throw new AppError(
            "Customer not found",
            404,
            "CUSTOMER_NOT_FOUND"
        );
    }

    const customerData = {
        ...updatedData,
    };

    if (customerData.email && customerData.email !== existingCustomer.email) {
        const existingEmail = await customerRepository.findByEmail(
            customerData.email
        );

        if (
            existingEmail &&
            String(existingEmail.id) !== String(id)
        ) {
            throw new AppError(
                "Email already exists",
                409,
                "DUPLICATE_EMAIL"
            );
        }
    }

    try {
        return await customerRepository.update(id, customerData);
    } catch (error) {
        handleDatabaseError(error);
    }
};

const deleteCustomer = async (id) => {
    const existingCustomer = await customerRepository.findById(id);

    if (!existingCustomer) {
        throw new AppError(
            "Customer not found",
            404,
            "CUSTOMER_NOT_FOUND"
        );
    }

    return await customerRepository.remove(id);
};

module.exports = {
    createCustomer,
    getAllCustomers,
    getCustomerById,
    updateCustomer,
    deleteCustomer,
};
