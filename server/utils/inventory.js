import mongoose from 'mongoose';
import Product from '../models/Product.js';
import Coupon from '../models/Coupon.js';
import Counter from '../models/Counter.js';
import Order from '../models/Order.js';
import { logEvent } from './logger.js';
import { buildOrderPolicySnapshot } from './returnPolicy.js';

/**
 * Checks whether a MongoDB error indicates transactions are not supported on the topology
 * (e.g., standalone mongod in local dev or CI).
 */
export function isTransactionUnsupportedError(err) {
  if (!err) return false;
  const msg = String(err.message || '');
  return (
    err.code === 20 ||
    err.codeName === 'IllegalOperation' ||
    msg.includes('Transaction numbers are only allowed on a replica set member or mongos') ||
    msg.includes('does not support transactions')
  );
}

/**
 * Detects whether current Mongoose connection topology supports multi-document transactions.
 */
export function supportsTransactions() {
  try {
    const descType = mongoose.connection?.client?.topology?.description?.type || '';
    return descType.includes('ReplicaSet') || descType === 'Sharded';
  } catch {
    return false;
  }
}

/**
 * Executes work inside a MongoDB transaction when supported, falling back cleanly
 * to non-session compensating execution on standalone topologies.
 */
export async function runWithOptionalTransaction(work) {
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Database connection unavailable.');
  }

  if (!supportsTransactions()) {
    return work(null);
  }

  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err) {
    if (isTransactionUnsupportedError(err)) {
      logEvent('WARN', 'INVENTORY', 'MongoDB topology does not support transactions; using compensating atomic fallback.');
      return work(null);
    }
    throw err;
  } finally {
    await session.endSession().catch(() => {});
  }
}

/**
 * Computes authoritative total stock for a product based on its variants (if any).
 */
export function computeProductTotalStock(product) {
  if (!product) return 0;
  if (Array.isArray(product.variants) && product.variants.length > 0) {
    return product.variants.reduce((sum, v) => sum + Math.max(0, Number(v?.stock) || 0), 0);
  }
  return Math.max(0, Number(product.stock) || 0);
}

export function resolveAvailabilityAfterStockChange(currentAvailability, totalStock) {
  if (totalStock <= 0) return 'out-of-stock';
  if (!currentAvailability || currentAvailability === 'out-of-stock') return 'in-stock';
  return currentAvailability;
}

/**
 * Resolves and aggregates cart items against fresh MongoDB Product documents so duplicate
 * line entries for the same SKU/variant cannot bypass stock validation.
 */
export async function resolveAndAggregateOrderItems(rawItems) {
  const productKeys = [...new Set(rawItems.map((it) => String(it.productId || '').trim()).filter(Boolean))];
  const freshProducts = await Product.find({
    $or: [{ id: { $in: productKeys } }, { slug: { $in: productKeys } }]
  }).lean();

  const aggregated = new Map();
  const resolvedProductMap = new Map();

  for (const item of rawItems) {
    const keyInput = String(item.productId || '').trim();
    const product = freshProducts.find((p) => p.id === keyInput || p.slug === keyInput);
    if (!product || product.status !== 'published' || product.visibility === false) {
      const err = new Error(`Product "${item.productId}" is no longer available.`);
      err.statusCode = 400;
      throw err;
    }

    const rawQty = Number(item.quantity);
    if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 100) {
      const err = new Error(`Invalid quantity requested for "${product.name}". Quantity must be a whole number between 1 and 100.`);
      err.statusCode = 400;
      throw err;
    }

    let variant = null;
    if (item.variantId) {
      variant = (product.variants || []).find((v) => v.id === item.variantId);
    } else if (item.variant && item.variant.id) {
      variant = (product.variants || []).find((v) => v.id === item.variant.id);
    } else if (item.variantName && item.variantName !== 'Standard') {
      variant = (product.variants || []).find(
        (v) => v.name?.toLowerCase() === String(item.variantName).toLowerCase()
      );
    }

    if ((item.variantId || item.variant?.id || (item.variantName && item.variantName !== 'Standard')) && Array.isArray(product.variants) && product.variants.length > 0 && !variant) {
      const err = new Error(`Selected variant for "${product.name}" is no longer available.`);
      err.statusCode = 400;
      throw err;
    }

    const compositeKey = `${product.id}__${variant ? variant.id : 'base'}`;
    resolvedProductMap.set(product.id, product);

    if (aggregated.has(compositeKey)) {
      aggregated.get(compositeKey).qty += rawQty;
    } else {
      aggregated.set(compositeKey, {
        product,
        variant,
        variantNameFallback: item.variantName || 'Standard',
        qty: rawQty
      });
    }
  }

  let subtotal = 0;
  const verifiedItems = [];
  const prepaidRequiring = [];
  const stockUpdates = [];

  for (const entry of aggregated.values()) {
    const { product, variant, variantNameFallback, qty } = entry;
    const availableStock = variant ? Math.max(0, Number(variant.stock) || 0) : Math.max(0, Number(product.stock) || 0);

    if (availableStock < qty) {
      const err = new Error(
        `Insufficient stock for "${product.name}${variant ? ' (' + variant.name + ')' : ''}". Available: ${availableStock}, requested: ${qty}.`
      );
      err.statusCode = 400;
      throw err;
    }

    const price = Number(variant?.salePrice || variant?.price || product.salePrice || product.price || 0);
    const itemTotal = price * qty;
    subtotal += itemTotal;

    if (product.paymentRule === 'PREPAID_ONLY' || product.paymentRule === 'COD_DISABLED') {
      prepaidRequiring.push(product.name);
    }

    verifiedItems.push({
      productId: product.id,
      name: product.name,
      variant: variant ? variant.name : variantNameFallback,
      variantId: variant ? variant.id : null,
      flavour: variant?.flavour || '',
      sku: variant?.sku || product.sku,
      price,
      quantity: qty,
      total: itemTotal,
      parentStockDeducted: qty,
      image: (product.images && product.images[0]) || product.image || '',
      returnPolicySnapshot: buildOrderPolicySnapshot(product.returnPolicy)
    });

    stockUpdates.push({ product, variant, qty });
  }

  return {
    subtotal,
    verifiedItems,
    prepaidRequiring,
    stockUpdates
  };
}

/**
 * Allocates the next strictly sequential order number atomically via MongoDB Counter.
 */
export async function allocateNextOrderNumber(session = null) {
  const findTopOpts = session ? { session } : {};
  const existingCounter = await Counter.findById('order_number', null, findTopOpts).lean();

  if (!existingCounter) {
    const topOrder = await Order.findOne({}, { orderNumber: 1 }, findTopOpts).sort({ orderNumber: -1 }).lean();
    const initialFloor = Math.max(1000, Number(topOrder?.orderNumber) || 1000);
    try {
      await Counter.create(
        [{ _id: 'order_number', seq: initialFloor }],
        session ? { session } : undefined
      );
    } catch (err) {
      // Ignore E11000 if another concurrent request seeded the counter first
      if (err?.code !== 11000) throw err;
    }
  }

  const updated = await Counter.findOneAndUpdate(
    { _id: 'order_number' },
    { $inc: { seq: 1 } },
    {
      returnDocument: 'after',
      upsert: true,
      ...(session ? { session } : {})
    }
  ).lean();

  // Safety check: if existing orders have a higher number (e.g. legacy DB), jump counter cleanly
  const topOrder = await Order.findOne({}, { orderNumber: 1 }, findTopOpts).sort({ orderNumber: -1 }).lean();
  const topExisting = Number(topOrder?.orderNumber) || 1000;
  if (updated.seq <= topExisting) {
    const fastForward = await Counter.findOneAndUpdate(
      { _id: 'order_number', seq: { $lte: topExisting } },
      { $set: { seq: topExisting + 1 } },
      { returnDocument: 'after', ...(session ? { session } : {}) }
    ).lean();
    if (fastForward) return fastForward.seq;
    // Re-increment if another thread just fast-forwarded it
    const nextDoc = await Counter.findOneAndUpdate(
      { _id: 'order_number' },
      { $inc: { seq: 1 } },
      { returnDocument: 'after', ...(session ? { session } : {}) }
    ).lean();
    return nextDoc.seq;
  }

  return updated.seq;
}

/**
 * Atomically deducts product/variant stock, claims coupon if present, allocates order number,
 * and inserts Order in MongoDB. Uses MongoDB transactions when supported, and strict
 * conditional updates + compensating rollback when running on standalone MongoDB.
 */
export async function executeAtomicOrderPlacement({
  stockUpdates,
  verifiedItems,
  targetCoupon,
  userId,
  buildOrderDoc
}) {
  return runWithOptionalTransaction(async (session) => {
    const deductedItems = [];
    let claimedCoupon = false;

    const rollbackNonTx = async () => {
      if (session) return; // MongoDB session rollback handles everything atomically
      for (const d of deductedItems) {
        try {
          if (d.variantId) {
            const restoredDoc = await Product.findOneAndUpdate(
              { id: d.productId, 'variants.id': d.variantId },
              {
                $inc: {
                  'variants.$.stock': d.qty,
                  ...(d.parentDeducted > 0 ? { stock: d.parentDeducted } : {})
                }
              },
              { returnDocument: 'after' }
            ).lean();
            if (restoredDoc) {
              const totalStock = computeProductTotalStock(restoredDoc);
              const nextAvail = resolveAvailabilityAfterStockChange(restoredDoc.availability, totalStock);
              await Product.updateOne(
                { id: d.productId },
                { $set: { stock: totalStock, availability: nextAvail } }
              );
            }
          } else {
            const restoredDoc = await Product.findOneAndUpdate(
              { id: d.productId },
              { $inc: { stock: d.parentDeducted } },
              { returnDocument: 'after' }
            ).lean();
            if (restoredDoc && restoredDoc.stock > 0 && restoredDoc.availability === 'out-of-stock') {
              await Product.updateOne({ id: d.productId }, { $set: { availability: 'in-stock' } });
            }
          }
        } catch (rbErr) {
          logEvent('ERROR', 'INVENTORY', 'Compensating stock rollback failed', {
            productId: d.productId,
            error: rbErr.message
          });
        }
      }

      if (claimedCoupon && targetCoupon) {
        try {
          await Coupon.findOneAndUpdate(
            { code: targetCoupon.code, usedCount: { $gt: 0 } },
            {
              $inc: { usedCount: -1 },
              $pull: { usedByCustomers: userId }
            }
          );
        } catch (rbErr) {
          logEvent('ERROR', 'COUPONS', 'Compensating coupon rollback failed', {
            code: targetCoupon.code,
            error: rbErr.message
          });
        }
      }
    };

    try {
      // 1. Atomic coupon claim enforcing global maxUses & perCustomerLimit
      if (targetCoupon) {
        const couponFilter = {
          code: targetCoupon.code,
          isActive: true,
          $and: [
            {
              $or: [
                { maxUses: { $lte: 0 } },
                { $expr: { $lt: ['$usedCount', '$maxUses'] } }
              ]
            },
            ...(targetCoupon.perCustomerLimit > 0
              ? [
                  {
                    $expr: {
                      $lt: [
                        {
                          $size: {
                            $filter: {
                              input: { $ifNull: ['$usedByCustomers', []] },
                              as: 'uid',
                              cond: { $eq: ['$$uid', userId] }
                            }
                          }
                        },
                        targetCoupon.perCustomerLimit
                      ]
                    }
                  }
                ]
              : [])
          ]
        };

        const claimed = await Coupon.findOneAndUpdate(
          couponFilter,
          {
            $inc: { usedCount: 1 },
            $push: { usedByCustomers: userId }
          },
          { returnDocument: 'after', ...(session ? { session } : {}) }
        );

        if (!claimed) {
          const err = new Error(`Coupon "${targetCoupon.code}" has reached its usage limit or is inactive.`);
          err.statusCode = 400;
          throw err;
        }
        claimedCoupon = true;
      }

      // 2. Atomic conditional stock deduction per aggregated item
      for (const { product, variant, qty } of stockUpdates) {
        const opts = { returnDocument: 'after', ...(session ? { session } : {}) };
        let updatedProd = null;
        let parentDeducted = qty;

        if (variant) {
          // Preferred: atomically decrement both variant stock and parent stock
          updatedProd = await Product.findOneAndUpdate(
            {
              id: product.id,
              variants: { $elemMatch: { id: variant.id, stock: { $gte: qty } } },
              stock: { $gte: qty }
            },
            {
              $inc: {
                'variants.$.stock': -qty,
                stock: -qty
              }
            },
            opts
          ).lean();

          // Handle historical drift where variant has stock >= qty but parent stock was stale lower
          if (!updatedProd) {
            const latestProd = await Product.findOne({ id: product.id }, null, session ? { session } : undefined).lean();
            const latestVar = latestProd?.variants?.find((v) => v.id === variant.id);
            if (latestProd && latestVar && Number(latestVar.stock) >= qty) {
              const adjustedParentTotal = computeProductTotalStock(latestProd);
              parentDeducted = Math.min(qty, adjustedParentTotal);
              updatedProd = await Product.findOneAndUpdate(
                {
                  id: product.id,
                  variants: { $elemMatch: { id: variant.id, stock: { $gte: qty } } }
                },
                {
                  $inc: { 'variants.$.stock': -qty },
                  $set: { stock: Math.max(0, adjustedParentTotal - qty) }
                },
                opts
              ).lean();
              logEvent('WARN', 'INVENTORY', 'Healed parent-variant stock drift during order deduction', {
                productId: product.id,
                variantId: variant.id,
                previousParentStock: latestProd.stock,
                reconciledParentStock: Math.max(0, adjustedParentTotal - qty)
              });
            }
          }

          if (!updatedProd) {
            const err = new Error(`Insufficient stock for "${product.name} (${variant.name})".`);
            err.statusCode = 400;
            throw err;
          }

          // Record exact parent deduction on the order item for deterministic restoration
          const targetItem = verifiedItems.find((it) => it.productId === product.id && it.variantId === variant.id);
          if (targetItem) targetItem.parentStockDeducted = parentDeducted;

          deductedItems.push({ productId: product.id, variantId: variant.id, qty, parentDeducted });

          const totalRemaining = computeProductTotalStock(updatedProd);
          const nextAvail = totalRemaining <= 0 ? 'out-of-stock' : updatedProd.availability;
          if (updatedProd.stock !== totalRemaining || updatedProd.availability !== nextAvail) {
            await Product.updateOne(
              { id: product.id },
              { $set: { stock: totalRemaining, availability: nextAvail } },
              session ? { session } : undefined
            );
          }
        } else {
          updatedProd = await Product.findOneAndUpdate(
            { id: product.id, stock: { $gte: qty } },
            { $inc: { stock: -qty } },
            opts
          ).lean();

          if (!updatedProd) {
            const err = new Error(`Insufficient stock for "${product.name}".`);
            err.statusCode = 400;
            throw err;
          }

          deductedItems.push({ productId: product.id, variantId: null, qty, parentDeducted: qty });

          if (updatedProd.stock <= 0 && updatedProd.availability !== 'out-of-stock') {
            await Product.updateOne(
              { id: product.id },
              { $set: { availability: 'out-of-stock' } },
              session ? { session } : undefined
            );
          }
        }
      }

      // 3. Allocate strictly sequential orderNumber & persist Order document
      const orderNumber = await allocateNextOrderNumber(session);
      const newOrderDoc = buildOrderDoc(orderNumber);

      await Order.create([newOrderDoc], session ? { session } : undefined);
      return newOrderDoc;
    } catch (err) {
      await rollbackNonTx();
      throw err;
    }
  });
}

/**
 * Restores inventory once for a cancelled order directly in authoritative MongoDB.
 */
export async function restoreInventoryForOrder(order, session = null) {
  const restoredProducts = [];
  const opts = { returnDocument: 'after', ...(session ? { session } : {}) };

  try {
    for (const item of order.items || []) {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const product = await Product.findOne(
        { $or: [{ id: item.productId }, { slug: item.productId }] },
        null,
        session ? { session } : undefined
      ).lean();

      if (!product) {
        logEvent('WARN', 'INVENTORY', 'Product missing during order cancellation restore', {
          orderId: order.id,
          productId: item.productId
        });
        continue;
      }

      let matchedVariant = null;
      if (Array.isArray(product.variants) && product.variants.length > 0) {
        matchedVariant =
          (item.variantId && product.variants.find((v) => v.id === item.variantId)) ||
          (item.sku && product.variants.find((v) => v.sku === item.sku)) ||
          (item.variant && product.variants.find((v) => v.name?.toLowerCase() === String(item.variant).toLowerCase())) ||
          null;
      }

      if (matchedVariant) {
        const updated = await Product.findOneAndUpdate(
          { id: product.id, 'variants.id': matchedVariant.id },
          { $inc: { 'variants.$.stock': qty, stock: qty } },
          opts
        ).lean();

        if (updated) {
          const totalStock = computeProductTotalStock(updated);
          const nextAvail = resolveAvailabilityAfterStockChange(updated.availability, totalStock);
          if (updated.stock !== totalStock || updated.availability !== nextAvail) {
            await Product.updateOne(
              { id: product.id },
              { $set: { stock: totalStock, availability: nextAvail } },
              session ? { session } : undefined
            );
          }
          restoredProducts.push({ productId: product.id, variantId: matchedVariant.id, qty });
        }
      } else {
        const updated = await Product.findOneAndUpdate(
          { id: product.id },
          { $inc: { stock: qty } },
          opts
        ).lean();

        if (updated && updated.stock > 0 && updated.availability === 'out-of-stock') {
          await Product.updateOne(
            { id: product.id },
            { $set: { availability: 'in-stock' } },
            session ? { session } : undefined
          );
        }
        if (updated) {
          restoredProducts.push({ productId: product.id, variantId: null, qty });
        }
      }
    }

    return restoredProducts;
  } catch (err) {
    if (!session) {
      // Compensate any partial restorations if Mongo failed mid-loop
      for (const r of restoredProducts) {
        try {
          if (r.variantId) {
            await Product.findOneAndUpdate(
              { id: r.productId, 'variants.id': r.variantId, 'variants.stock': { $gte: r.qty } },
              { $inc: { 'variants.$.stock': -r.qty, stock: -r.qty } }
            );
          } else {
            await Product.findOneAndUpdate(
              { id: r.productId, stock: { $gte: r.qty } },
              { $inc: { stock: -r.qty } }
            );
          }
        } catch {
          // Best-effort rollback
        }
      }
    }
    throw err;
  }
}

/**
 * Audits all products in MongoDB for parent-vs-variant stock mismatches or availability drift.
 * Optionally repairs inconsistencies safely when fix=true.
 */
export async function auditInventoryConsistency({ fix = false } = {}) {
  const products = await Product.find().lean();
  const discrepancies = [];

  for (const p of products) {
    const hasVariants = Array.isArray(p.variants) && p.variants.length > 0;
    const expectedStock = hasVariants ? computeProductTotalStock(p) : Math.max(0, Number(p.stock) || 0);
    const expectedAvailability = resolveAvailabilityAfterStockChange(p.availability, expectedStock);

    const stockMismatch = hasVariants && Number(p.stock) !== expectedStock;
    const availabilityMismatch = p.availability !== expectedAvailability && !(expectedStock > 0 && p.availability === 'coming-soon');

    if (stockMismatch || availabilityMismatch || Number(p.stock) < 0) {
      discrepancies.push({
        productId: p.id,
        name: p.name,
        sku: p.sku,
        recordedStock: p.stock,
        expectedStock,
        recordedAvailability: p.availability,
        expectedAvailability
      });

      if (fix) {
        await Product.updateOne(
          { id: p.id },
          {
            $set: {
              stock: expectedStock,
              availability: expectedAvailability
            }
          }
        );
      }
    }
  }

  return {
    totalScanned: products.length,
    inconsistentCount: discrepancies.length,
    discrepancies,
    fixed: Boolean(fix)
  };
}

export default {
  supportsTransactions,
  runWithOptionalTransaction,
  computeProductTotalStock,
  resolveAvailabilityAfterStockChange,
  resolveAndAggregateOrderItems,
  allocateNextOrderNumber,
  executeAtomicOrderPlacement,
  restoreInventoryForOrder,
  auditInventoryConsistency
};
