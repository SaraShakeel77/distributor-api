
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

// IP-based protection for registration
const registerLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many registration attempts. Please try again after 15 minutes.",
        code: "RATE_LIMIT_EXCEEDED",
    },
});

// IP-based protection for login
const loginIpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many login attempts from this IP. Please try again after 15 minutes.",
        code: "RATE_LIMIT_EXCEEDED",
    },
});

// Email-based protection for failed login attempts
const loginEmailLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => {
        const email = req.body?.email;

        if (typeof email !== "string") {
            return ipKeyGenerator(req.ip);
        }

        return `${ipKeyGenerator(req.ip)}:${email.trim().toLowerCase()}`;
    },
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        success: false,
        message: "Too many login attempts for this email. Please try again after 15 minutes.",
        code: "RATE_LIMIT_EXCEEDED",
    },
});

module.exports = {
    registerLimiter,
    loginIpLimiter,
    loginEmailLimiter,
};
