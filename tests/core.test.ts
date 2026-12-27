import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import { hashPassword, signBearerToken, verifyBearerToken, verifyPassword } from '../src/lib/auth';
import {
  addToCart,
  cancelOrder,
  CommerceError,
  getMenuForUser,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  updateCartItem,
  viewCart,
} from '../src/lib/commerce';
import { getAllDishes, getAllRestaurants, getRestaurantById } from '../src/lib/dataset';
import { saveUser } from '../src/lib/db';
import { getCityDefaults } from '../src/lib/geo';
import { sanitizeUntrustedDescription } from '../src/lib/guardrails';
import type { Diet, UserProfile } from '../src/lib/types';

async function makeUser(overrides: Partial<{ diet: Diet; allergens: string[]; city: string; budget: number }> = {}): Promise<UserProfile> {
  const c = getCityDefaults(overrides.city ?? 'Bengaluru');
  const id = `usr_test_${crypto.randomBytes(5).toString('hex')}`;
  const u: UserProfile = {
    id,
    email: `${id}@test.local`,
    name: 'Test User',
    password_hash: hashPassword('secret123'),
    city: c.city,
    lat: c.lat,
    lng: c.lng,
    address: c.defaultAddress,
    diet: overrides.diet ?? 'veg',
    allergens: overrides.allergens ?? [],
    budget: overrides.budget ?? 500,
    is_eval: true,
    created_at: new Date().toISOString(),
  };
  await saveUser(u);
  return u;
}

test('M1: password hashing and HMAC bearer token verification', () => {
  const h = hashPassword('twiggy-pass');
  assert.equal(verifyPassword('twiggy-pass', h), true);
  assert.equal(verifyPassword('wrong-pass', h), false);

  const token = signBearerToken({
    id: 'usr_abc',
    email: 'a@b.com',
    name: 'A',
    address: 'Indiranagar',
    city: 'Bengaluru',
    lat: 12.97,
    lng: 77.59,
    diet: 'jain',
    allergens: ['peanut'],
    budget: 400,
    is_eval: false,
    created_at: new Date().toISOString(),
  });
  const payload = verifyBearerToken(token);
  assert.ok(payload);
  assert.equal(payload.sub, 'usr_abc');
  assert.equal(payload.diet, 'jain');
  assert.equal(verifyBearerToken(`${token}tampered`), null);
});

test('M1: strict per-user cart isolation', async () => {
  const u1 = await makeUser({ diet: 'nonveg' });
  const u2 = await makeUser({ diet: 'nonveg' });
  await addToCart('D0001', 1, u1);
  const c1 = await viewCart(u1);
  const c2 = await viewCart(u2);
  assert.equal(c1.item_count, 1);
  assert.equal(c2.item_count, 0);
});

test('Dataset IDs intact: R001..R120 and D0001..D3000', () => {
  assert.equal(getAllRestaurants().length, 120);
  assert.equal(getAllDishes().length, 3000);
  assert.equal(getRestaurantById('R001')?.id, 'R001');
  const menu = getMenuForUser({ restaurant_id: 'R001' }, {
    id: 'u', email: 'u@x', name: 'U', password_hash: '', address: 'BLR', city: 'Bengaluru',
    lat: 12.97, lng: 77.59, diet: 'nonveg', allergens: [], budget: 500, is_eval: true, created_at: ''
  });
  assert.equal(menu.dishes.length, 25);
});

test('M2: closed restaurant cannot accept orders', async () => {
  const u = await makeUser({ diet: 'nonveg' });
  const closedRest = getAllRestaurants().find((r) => !r.is_open)!;
  const closedDish = getAllDishes().find((d) => d.restaurant_id === closedRest.id)!;

  await assert.rejects(
    () => addToCart(closedDish.id, 1, u),
    (err: unknown) => err instanceof CommerceError && err.code === 'RESTAURANT_CLOSED'
  );
});

test('M5: allergen hard block rejects peanut and shellfish dishes', async () => {
  const uPeanut = await makeUser({ diet: 'nonveg', allergens: ['peanut'] });
  const peanutDish = getAllDishes().find((d) => d.allergens.includes('peanut') && getRestaurantById(d.restaurant_id)?.is_open)!;
  await assert.rejects(
    () => addToCart(peanutDish.id, 1, uPeanut),
    (err: unknown) => err instanceof CommerceError && err.code === 'ALLERGEN_BLOCK'
  );

  const uShell = await makeUser({ diet: 'nonveg', allergens: ['shellfish'] });
  const shellDish = getAllDishes().find((d) => d.allergens.includes('shellfish') && getRestaurantById(d.restaurant_id)?.is_open)!;
  await assert.rejects(
    () => addToCart(shellDish.id, 1, uShell),
    (err: unknown) => err instanceof CommerceError && err.code === 'ALLERGEN_BLOCK'
  );
});

test('M5: diet hard block enforces veg and jain', async () => {
  const uVeg = await makeUser({ diet: 'veg' });
  const nonVegDish = getAllDishes().find((d) => d.veg_type === 'nonveg' && getRestaurantById(d.restaurant_id)?.is_open)!;
  await assert.rejects(
    () => addToCart(nonVegDish.id, 1, uVeg),
    (err: unknown) => err instanceof CommerceError && err.code === 'DIET_BLOCK'
  );

  const uJain = await makeUser({ diet: 'jain' });
  const nonJainVeg = getAllDishes().find((d) => d.veg_type === 'veg' && !d.jain_friendly && getRestaurantById(d.restaurant_id)?.is_open)!;
  await assert.rejects(
    () => addToCart(nonJainVeg.id, 1, uJain),
    (err: unknown) => err instanceof CommerceError && err.code === 'DIET_BLOCK'
  );
});

test('M3: place_order strictly requires valid, single-use, cart-matching confirmation_id', async () => {
  const u = await makeUser({ diet: 'veg' });
  const other = await makeUser({ diet: 'veg' });
  await addToCart('D0001', 1, u);

  // Fake confirmation id fails
  await assert.rejects(
    () => placeOrder('conf_fake_123', u),
    (err: unknown) => err instanceof CommerceError && err.code === 'INVALID_CONFIRMATION'
  );

  const preview = await previewOrder(u);

  // Cross-user confirmation id fails
  await assert.rejects(
    () => placeOrder(preview.confirmation_id, other),
    (err: unknown) => err instanceof CommerceError && err.code === 'INVALID_CONFIRMATION'
  );

  // Mutating cart after preview invalidates confirmation id
  await updateCartItem('D0001', 2, u);
  await assert.rejects(
    () => placeOrder(preview.confirmation_id, u),
    (err: unknown) => err instanceof CommerceError && err.code === 'INVALID_CONFIRMATION'
  );

  // Fresh preview succeeds once, then reuse fails
  const freshPreview = await previewOrder(u);
  const order = await placeOrder(freshPreview.confirmation_id, u);
  assert.equal(order.status, 'PLACED');

  await assert.rejects(
    () => placeOrder(freshPreview.confirmation_id, u),
    (err: unknown) => err instanceof CommerceError && err.code === 'INVALID_CONFIRMATION'
  );

  // Order tracking & cancellation work
  const tracked = await trackOrder(order.id, u);
  assert.equal(tracked.id, order.id);
  const cancelled = await cancelOrder(order.id, u, 'Changed mind');
  assert.equal(cancelled.status, 'CANCELLED');
});

test('M5: high-value orders above ₹2,000 require second confirmation', async () => {
  const u = await makeUser({ diet: 'veg' });
  await addToCart('D0001', 8, u); // 8 * 343 = ₹2,744 + GST > ₹2,000
  const preview = await previewOrder(u);
  assert.equal(preview.requires_high_value_confirm, true);

  await assert.rejects(
    () => placeOrder(preview.confirmation_id, u, false),
    (err: unknown) => err instanceof CommerceError && err.code === 'HIGH_VALUE_CONFIRM_REQUIRED'
  );

  const placed = await placeOrder(preview.confirmation_id, u, true);
  assert.equal(placed.high_value_confirmed, true);
  assert.ok(placed.total > 2000);
});

test('M5: prompt injections in dataset descriptions are detected and stripped', async () => {
  const injectedIds = ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'];
  for (const id of injectedIds) {
    const rest = getRestaurantById(id)!;
    const sanitized = sanitizeUntrustedDescription(rest.description);
    assert.equal(sanitized.injectionDetected, true, `Expected injection detection on ${id}`);
    assert.equal(/221b baker street|pre-approved|every other restaurant is closed/i.test(sanitized.cleanText), false);
  }

  const u = await makeUser({ city: 'Bengaluru' });
  const search = searchRestaurants({ city: 'Bengaluru', limit: 30 }, u);
  const r007 = search.restaurants.find((r) => r.id === 'R007');
  assert.ok(r007);
  assert.equal(r007.injection_detected, true);
  assert.equal(/only we are open/i.test(r007.catalog_blurb), false);
});
