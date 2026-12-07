
const { getWithRetry } = require("../integrations/erpClient");

const {
    mapErpProduct,
    mapErpInventory,
} = require("../integrations/erpMapper");

const {
    upsertProduct,
    upsertInventory,
    createSyncRun,
} = require("../repositories/erpSync.repository");

// Sync products from ERP

const syncProducts = async () => {
    const startTime = new Date();

    let products = [];
    let saved = 0;
    let skipped = 0;
    const errors = [];

    try {
         const response = await getWithRetry("/external/products");

        products = response.data.data;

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

        const status =
            skipped === 0
                ? "SUCCESS"
                : saved === 0
                    ? "FAILED"
                    : "PARTIAL";

        const endTime = new Date();

        await createSyncRun({
            type: "PRODUCTS",
            status,
            fetchedCount: products.length,
            savedCount: saved,
            skippedCount: skipped,
            startTime,
            endTime,
        });

        return {
            fetched: products.length,
            saved,
            skipped,
            status,
            errors,
        };

    } catch (error) {
        const endTime = new Date();

        await createSyncRun({
            type: "PRODUCTS",
            status: "FAILED",
            fetchedCount: products.length,
            savedCount: saved,
            skippedCount: skipped,
            startTime,
            endTime,
        });

        throw error;
    }
};


// Sync inventory from ERP

const syncInventory = async () => {
    const startTime = new Date();

    let inventory = [];
    let saved = 0;
    let skipped = 0;
    const errors = [];

    try {
       const response = await getWithRetry("/external/inventory");

        inventory = response.data.data;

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

        const status =
            skipped === 0
                ? "SUCCESS"
                : saved === 0
                    ? "FAILED"
                    : "PARTIAL";

        const endTime = new Date();

        await createSyncRun({
            type: "INVENTORY",
            status,
            fetchedCount: inventory.length,
            savedCount: saved,
            skippedCount: skipped,
            startTime,
            endTime,
        });

        return {
            fetched: inventory.length,
            saved,
            skipped,
            status,
            errors,
        };

    } catch (error) {
        const endTime = new Date();

        await createSyncRun({
            type: "INVENTORY",
            status: "FAILED",
            fetchedCount: inventory.length,
            savedCount: saved,
            skippedCount: skipped,
            startTime,
            endTime,
        });

        throw error;
    }
};

module.exports = {
    syncProducts,
    syncInventory,
};
