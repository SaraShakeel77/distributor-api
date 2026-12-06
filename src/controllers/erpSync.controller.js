const {
    syncProducts,
    syncInventory,
} = require("../services/erpSync.service");

const syncProductsController = async (req, res, next) => {
    try {
        const result = await syncProducts();

        res.status(200).json({
            success: true,
            message: "Products synced successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const syncInventoryController = async (req, res, next) => {
    try {
        const result = await syncInventory();

        res.status(200).json({
            success: true,
            message: "Inventory synced successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    syncProducts: syncProductsController,
    syncInventory: syncInventoryController,
};