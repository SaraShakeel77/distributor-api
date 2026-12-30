const AppError = require("../Errors/AppError");
const { getWithRetry } = require("../integrations/erpClient");

const {
    mapErpProduct,
    mapErpInventory,
} = require("../integrations/erpMapper");

const {
    upsertProduct,
    upsertInventory,
    markSyncRunRunning,
    completeSyncRun,
    failSyncRun,
} = require("../repositories/erpSync.repository");

// Validate ERP response
const extractErpRecords = (response, type) => {
    const records = response?.data?.data;

    if (!Array.isArray(records)) {
        throw new AppError(
            `Invalid ERP ${type} response format`,
            502,
            "ERP_INVALID_RESPONSE"
        );
    }

    return records;
};

// Determine final status
const getSyncStatus = (saved, skipped) => {
    if (skipped === 0) return "SUCCESS";
    if (saved === 0) return "FAILED";

    return "PARTIAL";
};

// Run product sync in background
const syncProducts = async (syncRunId) => {
    let products = [];
    let saved = 0;
    let skipped = 0;

    const errors = [];

    try {
        await markSyncRunRunning(syncRunId);

        const response = await getWithRetry("/external/products");

        products = extractErpRecords(response, "products");

        for (const record of products) {
            try {
                const mapped = mapErpProduct(record);

                if (!mapped.success) {
                    skipped++;

                    errors.push({
                        type: "product",
                        sku: record.MATNR || null,
                        errors: mapped.errors,
                    });

                    continue;
                }

                await upsertProduct(mapped.data);
                saved++;
            } catch (error) {
                skipped++;

                errors.push({
                    type: "product",
                    sku: record.MATNR || null,
                    message: error.message,
                });
            }
        }

        const status = getSyncStatus(saved, skipped);

        return await completeSyncRun({
            id: syncRunId,
            status,
            fetched: products.length,
            saved,
            skipped,
            errors,
        });
    } catch (error) {
        await failSyncRun(syncRunId, error);

        throw error;
    }
};

// Run inventory sync in background
const syncInventory = async (syncRunId) => {
    let inventory = [];
    let saved = 0;
    let skipped = 0;

    const errors = [];

    try {
        await markSyncRunRunning(syncRunId);

        const response = await getWithRetry("/external/inventory");

        inventory = extractErpRecords(response, "inventory");

        for (const record of inventory) {
            try {
                const mapped = mapErpInventory(record);

                if (!mapped.success) {
                    skipped++;

                    errors.push({
                        type: "inventory",
                        sku: record.MATNR || null,
                        errors: mapped.errors,
                    });

                    continue;
                }

                await upsertInventory(mapped.data);
                saved++;
            } catch (error) {
                skipped++;

                errors.push({
                    type: "inventory",
                    sku: record.MATNR || null,
                    message: error.message,
                });
            }
        }

        const status = getSyncStatus(saved, skipped);

        return await completeSyncRun({
            id: syncRunId,
            status,
            fetched: inventory.length,
            saved,
            skipped,
            errors,
        });
    } catch (error) {
        await failSyncRun(syncRunId, error);

        throw error;
    }
};

module.exports = {
    syncProducts,
    syncInventory,
};