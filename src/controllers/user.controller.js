
const userService = require("../services/user.service");

const assignCustomer = async (req, res, next) => {
    try {
        const { userId } = req.params;
        const { customerId } = req.validated.body;

        const result = await userService.assignCustomer(
            userId,
            customerId
        );

        return res.status(200).json({
            success: true,
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    assignCustomer,
};
