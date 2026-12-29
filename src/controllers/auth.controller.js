
const authService = require("../services/auth.service");

const register = async (req, res, next) => {
    try {
        const user = await authService.register(req.validated.body);

        return res.status(201).json({
            success: true,
            data: user,
        });
    } catch (error) {
        next(error);
    }
};

const login = async (req, res, next) => {
    try {
        const { email, password } = req.validated.body;

        const result = await authService.login(email, password);

        return res.status(200).json({
            success: true,
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

// Return authenticated user's current database details
const getMe = (req, res) => {
    return res.status(200).json({
        success: true,
        data: req.user,
    });
};

module.exports = {
    register,
    login,
    getMe,
};
