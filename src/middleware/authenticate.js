
const jwt = require("jsonwebtoken");
const userRepository = require("../repositories/user.repository");

const authenticate = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Authentication token is required",
            });
        }

        const token = authHeader.slice(7).trim();

        // Accept only HS256-signed tokens
        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET,
            { algorithms: ["HS256"] }
        );

        // Fetch latest user details from database
        const user = await userRepository.findById(decoded.userId);

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "User account not found",
            });
        }

        // Always use current database values
        req.user = {
            userId: user.id,
            id: user.id,
            email: user.email,
            role: user.role,
            customerId: user.customer_id,
        };

        return next();

    } catch (error) {
        if (
            error instanceof jwt.JsonWebTokenError ||
            error instanceof jwt.TokenExpiredError
        ) {
            return res.status(401).json({
                success: false,
                message: "Invalid or expired token",
            });
        }

        return next(error);
    }
};

module.exports = authenticate;
