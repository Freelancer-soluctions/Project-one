import { describe, it, expect } from 'vitest';
import {
  ProductsCreate,
  ProductOfferCreate,
  ProductOfferUpdate,
} from './products.joi.js';

/**
 * Unit coverage for the multi-provider offer contracts: offer bodies carry
 * price/cost and optional reorder hints, and a product must be created with
 * either offers or the legacy provider link.
 */

const offer = {
  providerId: 1,
  price: 9.5,
  cost: 4,
};

const product = {
  sku: 'SKU-1',
  name: 'Product',
  productCategoryId: 1,
  price: 10,
  cost: 5,
  productStatusId: 1,
};

describe('ProductsCreate offers', () => {
  it('accepts a product with an offers array', () => {
    const { error } = ProductsCreate.validate({
      ...product,
      offers: [offer, { ...offer, providerId: 2, isPrimary: true }],
    });

    expect(error).toBeUndefined();
  });

  it('accepts the legacy single-provider body', () => {
    const { error } = ProductsCreate.validate({
      ...product,
      productProviderId: 1,
    });

    expect(error).toBeUndefined();
  });

  it('requires offers or a legacy provider', () => {
    const { error } = ProductsCreate.validate({ ...product });

    expect(error).toBeDefined();
  });

  it('rejects an offer without price', () => {
    const { error } = ProductsCreate.validate({
      ...product,
      offers: [{ providerId: 1, cost: 4 }],
    });

    expect(error).toBeDefined();
  });
});

describe('ProductOfferCreate', () => {
  it('accepts a valid offer', () => {
    const { error } = ProductOfferCreate.validate({
      ...offer,
      minOrderQuantity: 12,
      leadTimeDays: 7,
      isPrimary: true,
      active: true,
    });

    expect(error).toBeUndefined();
  });

  it('rejects a negative price, unknown fields and non-integer MOQ', () => {
    expect(
      ProductOfferCreate.validate({ ...offer, price: -1 }).error
    ).toBeDefined();
    expect(
      ProductOfferCreate.validate({ ...offer, extra: 1 }).error
    ).toBeDefined();
    expect(
      ProductOfferCreate.validate({ ...offer, minOrderQuantity: 1.5 }).error
    ).toBeDefined();
  });
});

describe('ProductOfferUpdate', () => {
  it('accepts a partial body', () => {
    expect(ProductOfferUpdate.validate({ price: 11 }).error).toBeUndefined();
    expect(
      ProductOfferUpdate.validate({ isPrimary: false }).error
    ).toBeUndefined();
  });

  it('rejects an empty body', () => {
    expect(ProductOfferUpdate.validate({}).error).toBeDefined();
  });
});
