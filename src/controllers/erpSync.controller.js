const erpSyncQueue = require("../queues/erpSyncQueue");

const {
    createQueuedSyncRun,
    failSyncRun,
} = require("../repositories/erpSync.repository");

// Queue product sync
const syncProductsController = async (req, res, next) => {
    let syncRun;

    try {
        syncRun = await createQueuedSyncRun("PRODUCTS");

        try {
            await erpSyncQueue.add(
                "sync-products",
                {
                    syncRunId: syncRun.id,
                    type: "PRODUCTS",
                },
                {
                    jobId: syncRun.id,
                }
            );
        } catch (error) {
            await failSyncRun(syncRun.id, error);
            throw error;
        }

        return res.status(202).json({
            success: true,
            message: "Product sync has been queued",
            data: {
                syncRunId: syncRun.id,
                status: "QUEUED",
            },
        });
    } catch (error) {
        next(error);
    }
};

// Queue inventory sync
const syncInventoryController = async (req, res, next) => {
    let syncRun;

    try {
        syncRun = await createQueuedSyncRun("INVENTORY");

        try {
            await erpSyncQueue.add(
                "sync-inventory",
                {
                    syncRunId: syncRun.id,
                    type: "INVENTORY",
                },
                {
                    jobId: syncRun.id,
                }
            );
        } catch (error) {
            await failSyncRun(syncRun.id, error);
            throw error;
        }

        return res.status(202).json({
            success: true,
            message: "Inventory sync has been queued",
            data: {
                syncRunId: syncRun.id,
                status: "QUEUED",
            },
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    syncProducts: syncProductsController,
    syncInventory: syncInventoryController,
};