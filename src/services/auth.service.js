
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");

const userRepository = require("../repositories/user.repository");


const register = async (userData) => {
    const { email, password, customerId } = userData;

    
    if (typeof password !== "string" || password.length < 8) {
        const error = new Error(
            "Password must be at least 8 characters long"
        );
        error.statusCode = 400;
        throw error;
    }

    
    const existingUser = await userRepository.findByEmail(email);

    if (existingUser) {
        const error = new Error("Email already registered");
        error.statusCode = 409;
        throw error;
    }

    
    const passwordHash = await bcrypt.hash(password, 12);

    
    const newUser = await userRepository.create({
        email,
        passwordHash,
        role: "DISTRIBUTOR",
        customerId,
    });

    
    const { password_hash, ...safeUser } = newUser;

    return safeUser;
};

// Login an existing user
const login = async (email, password) => {

    // Find user by email
    const user = await userRepository.findByEmail(email);

    if (!user) {
        const error = new Error("Invalid email or password");
        error.statusCode = 401;
        throw error;
    }

    // Verification of password
    const isPasswordValid = await bcrypt.compare(
        password,
        user.password_hash
    );

    if (!isPasswordValid) {
        const error = new Error("Invalid email or password");
        error.statusCode = 401;
        throw error;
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
