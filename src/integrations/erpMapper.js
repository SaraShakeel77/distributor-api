
const {
    erpProductSchema,
    erpInventorySchema,
} = require("../validators/erp.schema");

// ERP category code -> local category
const ERP_CATEGORY_MAP = {
    BEV: "Beverages",
};

// Convert ERP category codes into local category names
const mapErpCategory = (categoryCode) => {
    const normalizedCode = categoryCode.trim().toUpperCase();

    return ERP_CATEGORY_MAP[normalizedCode] || null;
};

const mapErpProduct = (record) => {
    const result = erpProductSchema.safeParse(record);

    if (!result.success) {
        return {
            success: false,
            errors: result.error.issues,
        };
    }

    const product = result.data;
    const category = mapErpCategory(product.MATKL);

    if (!category) {
        return {
            success: false,
            errors: [{
                field: "MATKL",
                message: `Unsupported ERP category code: ${product.MATKL}`,
            }],
        };
    }

    return {
        success: true,
        data: {
            sku: product.MATNR,
            name: product.MAKTX,
            category,
            price: product.NETPR,
        },
    };
};

const mapErpInventory = (record) => {
    const result = erpInventorySchema.safeParse(record);

    if (!result.success) {
        return {
            success: false,
            errors: result.error.issues,
        };
    }

    const inventory = result.data;

    return {
        success: true,
        data: {
            sku: inventory.MATNR,
            warehouse: inventory.WERKS,
            availableQuantity: inventory.LABST,
        },
    };
};

module.exports = {
    mapErpProduct,
    mapErpInventory,
    mapErpCategory,
};
