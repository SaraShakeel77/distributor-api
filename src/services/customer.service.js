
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

const getAllCustomers = async () => {
    return await customerRepository.findAll();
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
