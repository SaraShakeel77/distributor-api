
const {
    erpProductSchema,
    erpInventorySchema,
} = require("../validators/erp.schema");

// Validate and map ERP product
const mapErpProduct = (record) => {
    const result = erpProductSchema.safeParse(record);

    if (!result.success) {
        return {
            success: false,
            errors: result.error.issues,
        };
    }

    const product = result.data;

    return {
        success: true,
        data: {
            sku: product.MATNR,
            name: product.MAKTX,
            category: product.MATKL,
            price: product.NETPR,
        },
    };
};

// Validate and map ERP inventory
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
};
