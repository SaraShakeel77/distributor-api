
const userRepository = require("../repositories/user.repository");
const customerRepository = require("../repositories/customer.repository");
const AppError = require("../Errors/AppError");

// Assign a customer to an existing distributor
const assignCustomer = async (userId, customerId) => {

    // Check whether user exists
    const user = await userRepository.findById(userId);

    if (!user) {
        throw new AppError(
            "User not found",
            404,
            "USER_NOT_FOUND"
        );
    }

    // Only distributors can be linked
    if (user.role !== "DISTRIBUTOR") {
        throw new AppError(
            "Customer can only be assigned to a distributor",
            400,
            "INVALID_USER_ROLE"
        );
    }

    // Check whether customer exists
    const customer = await customerRepository.findById(customerId);

    if (!customer) {
        throw new AppError(
            "Customer not found",
            404,
            "CUSTOMER_NOT_FOUND"
        );
    }

    // Only active customers can be assigned
    if (customer.status !== "ACTIVE") {
        throw new AppError(
            "Cannot assign an inactive customer",
            409,
            "CUSTOMER_INACTIVE"
        );
    }

    // Perform assignment
    const updatedUser = await userRepository.assignCustomer(
        userId,
        customerId
    );

    if (!updatedUser) {
        throw new AppError(
            "Unable to assign customer to user",
            404,
            "ASSIGNMENT_FAILED"
        );
    }

    return {
        id: updatedUser.id,
        email: updatedUser.email,
        role: updatedUser.role,
        customerId: updatedUser.customer_id,
        message: "Customer assigned successfully",
    };
};

module.exports = {
    assignCustomer,
};
