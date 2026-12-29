
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const userRepository = require("../repositories/user.repository");
const AppError = require("../Errors/AppError");

// Register a new user
const register = async (userData) => {
    const { email, password } = userData;

    if (typeof password !== "string" || password.length < 8) {
        throw new AppError(
            "Password must be at least 8 characters long",
            400,
            "VALIDATION_ERROR"
        );
    }

    const existingUser = await userRepository.findByEmail(email);

    if (existingUser) {
        throw new AppError(
            "Email already registered",
            409,
            "EMAIL_ALREADY_REGISTERED"
        );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const newUser = await userRepository.create({
        email,
        passwordHash,
        role: "DISTRIBUTOR",
        customerId: null,
    });

    const { password_hash, ...safeUser } = newUser;

    return safeUser;
};

// Login an existing user
const login = async (email, password) => {
    const user = await userRepository.findByEmail(email);

    if (!user) {
        throw new AppError(
            "Invalid email or password",
            401,
            "INVALID_CREDENTIALS"
        );
    }

    const isPasswordValid = await bcrypt.compare(
        password,
        user.password_hash
    );

    if (!isPasswordValid) {
        throw new AppError(
            "Invalid email or password",
            401,
            "INVALID_CREDENTIALS"
        );
    }

    if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET is not configured");
    }

    const token = jwt.sign(
        {
            userId: user.id,
            role: user.role,
            customerId: user.customer_id,
        },
        process.env.JWT_SECRET,
        {
            expiresIn: "24hr",
        }
    );

    return {
        accessToken: token,
        user: {
            id: user.id,
            email: user.email,
            role: user.role,
            customerId: user.customer_id,
        },
    };
};

module.exports = {
    register,
    login,
};
