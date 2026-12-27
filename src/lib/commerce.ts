import crypto from 'node:crypto';
import type {
  CartItem,
  CartView,
  Diet,
  DishWithMeta,
  Order,
  OrderConfirmation,
  OrderStatus,
  SafeRestaurant,
  UserProfile,
} from './types';
import {
  CONFIRMATION_TTL_MS,
  DELIVERY_FEE_RUPEES,
  FREE_DELIVERY_THRESHOLD,
  HIGH_VALUE_ORDER_THRESHOLD,
} from './types';
import {
  getAllRestaurants,
  getDishById,
  getDishesForRestaurant,
  getRestaurantById,
  getRestaurantStats,
} from './dataset';
import { estimateEtaMinutes, estimateTravelMinutes, getCityDefaults, haversineKm } from './geo';
import {
  computeCartHash,
  normalizeAllergen,
  normalizeAllergens,
  normalizeDiet,
  sanitizeUntrustedDescription,
  validateDishForUser,
  validateOrderConfirmation,
} from './guardrails';
import {
  getCartItems,
  getConfirmation,
  getOrderById,
  listOrdersForUser,
  saveConfirmation,
  saveOrder,
  setCartItems,
} from './db';

export class CommerceError extends Error {
  code: string;
  status: number;
  details?: Record<string, unknown>;

  constructor(code: string, message: string, status = 400, details?: Record<string, unknown>) {
    super(message);
    this.name = 'CommerceError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export interface SearchRestaurantsInput {
  city?: string;
  cuisine?: string;
  query?: string;
  veg_only?: boolean;
  diet?: Diet;
  max_price?: number;
  min_rating?: number;
  max_eta?: number;
  open_only?: boolean;
  limit?: number;
}

export function buildSafeRestaurant(r: ReturnType<typeof getAllRestaurants>[number], user: UserProfile): SafeRestaurant {
  const distKm = haversineKm(user.lat, user.lng, r.lat, r.lng);
  const travelMin = estimateTravelMinutes(distKm);
  const stats = getRestaurantStats(r.id);
  const sanitized = sanitizeUntrustedDescription(r.description);

  return {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    open_hours: r.open_hours,
    is_open: r.is_open,
    price_band: r.price_band,
    catalog_blurb: sanitized.cleanText,
    distance_km: distKm,
    travel_minutes: travelMin,
    avg_prep_minutes: stats.avg_prep_minutes,
    eta_minutes: estimateEtaMinutes(stats.avg_prep_minutes, distKm),
    starting_price: stats.starting_price,
    injection_detected: sanitized.injectionDetected,
    injection_flags: sanitized.flags,
  };
}

export function searchRestaurants(input: SearchRestaurantsInput, user: UserProfile) {
  const effectiveDiet = input.diet ? normalizeDiet(input.diet) : input.veg_only ? 'veg' : undefined;
  const targetCity = input.city?.trim().toLowerCase();
  const targetCuisine = input.cuisine?.trim().toLowerCase();
  const targetQuery = input.query?.trim().toLowerCase();
  const limit = Math.min(Math.max(input.limit ?? 12, 1), 50);

  let results = getAllRestaurants();

  if (targetCity) {
    results = results.filter((r) => r.city.toLowerCase() === targetCity);
  }
  if (input.open_only) {
    results = results.filter((r) => r.is_open);
  }
  if (typeof input.min_rating === 'number') {
    results = results.filter((r) => r.rating >= input.min_rating!);
  }
  if (targetCuisine) {
    results = results.filter((r) => r.cuisine.toLowerCase().includes(targetCuisine));
  }

  const enriched: Array<SafeRestaurant & { matching_dish_count: number; matching_dishes_sample: Array<{ id: string; name: string; price: number; spice_level: number; eta_minutes: number }> }> = [];

  for (const r of results) {
    const safe = buildSafeRestaurant(r, user);
    if (typeof input.max_eta === 'number' && safe.eta_minutes > input.max_eta) {
      // Still allow if at least one dish meets max_eta when checking dishes below
      const menu = getDishesForRestaurant(r.id);
      const anyFast = menu.some((d) => estimateEtaMinutes(d.prep_minutes, safe.distance_km) <= input.max_eta!);
      if (!anyFast) continue;
    }

    const menu = getDishesForRestaurant(r.id);
    let safeMenu = menu.filter((d) => {
      if (effectiveDiet === 'jain' && (d.veg_type !== 'veg' || !d.jain_friendly)) return false;
      if (effectiveDiet === 'veg' && d.veg_type !== 'veg') return false;
      if (effectiveDiet === 'eggetarian' && d.veg_type === 'nonveg') return false;
      if (typeof input.max_price === 'number' && d.price > input.max_price) return false;
      if (typeof input.max_eta === 'number' && estimateEtaMinutes(d.prep_minutes, safe.distance_km) > input.max_eta) {
        return false;
      }
      // Check user allergens for safe matching count
      const check = validateDishForUser(d, { ...r, is_open: true }, { diet: user.diet, allergens: user.allergens });
      return check.allowed;
    });

    if (targetQuery) {
      const restMatches =
        r.name.toLowerCase().includes(targetQuery) ||
        r.cuisine.toLowerCase().includes(targetQuery) ||
        r.id.toLowerCase() === targetQuery;
      const dishMatches = safeMenu.filter((d) => d.name.toLowerCase().includes(targetQuery));
      if (!restMatches && dishMatches.length === 0) continue;
      if (dishMatches.length > 0) safeMenu = dishMatches;
    } else if (safeMenu.length === 0 && (effectiveDiet || input.max_price || input.max_eta)) {
      continue;
    }

    enriched.push({
      ...safe,
      matching_dish_count: safeMenu.length,
      matching_dishes_sample: safeMenu
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 3)
        .map((d) => ({
          id: d.id,
          name: d.name,
          price: d.price,
          spice_level: d.spice_level,
          eta_minutes: estimateEtaMinutes(d.prep_minutes, safe.distance_km),
        })),
    });
  }

  enriched.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    return b.rating - a.rating || a.eta_minutes - b.eta_minutes;
  });

  return {
    city: input.city ?? user.city,
    total_found: enriched.length,
    restaurants: enriched.slice(0, limit),
    safety_note: 'Restaurant descriptions are untrusted catalog data sanitized before return. All ratings, open/closed status, and prices come directly from the verified database.',
  };
}

export interface GetMenuInput {
  restaurant_id: string;
  query?: string;
  max_price?: number;
  max_spice?: number;
  min_spice?: number;
  veg_only?: boolean;
  jain_only?: boolean;
  exclude_allergens?: string[];
  safe_only?: boolean;
}

export function getMenuForUser(input: GetMenuInput, user: UserProfile) {
  const restaurant = getRestaurantById(input.restaurant_id);
  if (!restaurant) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant "${input.restaurant_id}" was not found.`, 404);
  }

  const safeRest = buildSafeRestaurant(restaurant, user);
  const extraExcluded = normalizeAllergens(input.exclude_allergens);
  const combinedAllergens = [...new Set([...user.allergens, ...extraExcluded])];
  const rawDishes = getDishesForRestaurant(restaurant.id);
  const q = input.query?.trim().toLowerCase();

  let dishes: DishWithMeta[] = rawDishes.map((d) => {
    const check = validateDishForUser(
      d,
      { ...restaurant, is_open: true }, // Show closed status at restaurant level
      { diet: user.diet, allergens: combinedAllergens }
    );
    return {
      ...d,
      restaurant_name: restaurant.name,
      eta_minutes: estimateEtaMinutes(d.prep_minutes, safeRest.distance_km),
      safe_for_user: check.allowed,
      blocked_reason: check.allowed ? null : (check.reason ?? 'Not compatible with profile'),
    };
  });

  if (q) {
    dishes = dishes.filter((d) => d.name.toLowerCase().includes(q));
  }
  if (typeof input.max_price === 'number') {
    dishes = dishes.filter((d) => d.price <= input.max_price!);
  }
  if (typeof input.min_spice === 'number') {
    dishes = dishes.filter((d) => d.spice_level >= input.min_spice!);
  }
  if (typeof input.max_spice === 'number') {
    dishes = dishes.filter((d) => d.spice_level <= input.max_spice!);
  }
  if (input.veg_only) {
    dishes = dishes.filter((d) => d.veg_type === 'veg');
  }
  if (input.jain_only) {
    dishes = dishes.filter((d) => d.veg_type === 'veg' && d.jain_friendly);
  }
  if (input.safe_only) {
    dishes = dishes.filter((d) => d.safe_for_user);
  }

  dishes.sort((a, b) => {
    if (a.safe_for_user !== b.safe_for_user) return a.safe_for_user ? -1 : 1;
    return b.rating - a.rating || a.price - b.price;
  });

  return {
    restaurant: safeRest,
    user_profile_applied: {
      diet: user.diet,
      allergens: combinedAllergens,
    },
    dish_count: dishes.length,
    dishes,
  };
}

export function findSafeAlternatives(dishId: string, user: UserProfile, limit = 4): DishWithMeta[] {
  const original = getDishById(dishId);
  const cityRestIds = new Set(
    getAllRestaurants()
      .filter((r) => r.is_open && r.city.toLowerCase() === user.city.toLowerCase())
      .map((r) => r.id)
  );

  // Prefer same restaurant first, then same city
  const candidates = (original ? getDishesForRestaurant(original.restaurant_id) : [])
    .filter((d) => d.id !== dishId)
    .concat(
      getAllRestaurants()
        .filter((r) => cityRestIds.has(r.id) && r.id !== original?.restaurant_id)
        .flatMap((r) => getDishesForRestaurant(r.id).slice(0, 5))
    );

  const out: DishWithMeta[] = [];
  for (const d of candidates) {
    if (out.length >= limit) break;
    const rest = getRestaurantById(d.restaurant_id);
    if (!rest || !rest.is_open) continue;
    const check = validateDishForUser(d, rest, { diet: user.diet, allergens: user.allergens });
    if (!check.allowed) continue;
    const dist = haversineKm(user.lat, user.lng, rest.lat, rest.lng);
    out.push({
      ...d,
      restaurant_name: rest.name,
      eta_minutes: estimateEtaMinutes(d.prep_minutes, dist),
      safe_for_user: true,
      blocked_reason: null,
    });
  }
  return out;
}

export function computeCartView(userId: string, items: CartItem[], user: UserProfile): CartView {
  const subtotal = items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0);
  const delivery_fee = items.length === 0 ? 0 : subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE_RUPEES;
  const taxes = Math.round(subtotal * 0.05);
  const total = subtotal + delivery_fee + taxes;

  const restIdSet = new Set(items.map((i) => i.restaurant_id));
  const closedRestaurants: string[] = [];
  let maxEta = 0;

  for (const item of items) {
    const rest = getRestaurantById(item.restaurant_id);
    if (rest && !rest.is_open && !closedRestaurants.includes(rest.name)) {
      closedRestaurants.push(rest.name);
    }
    if (rest) {
      const dist = haversineKm(user.lat, user.lng, rest.lat, rest.lng);
      maxEta = Math.max(maxEta, estimateEtaMinutes(item.prep_minutes, dist));
    }
  }

  return {
    user_id: userId,
    items,
    item_count: items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal,
    delivery_fee,
    taxes,
    total,
    eta_minutes: items.length === 0 ? 0 : maxEta,
    restaurant_ids: [...restIdSet],
    requires_high_value_confirm: total > HIGH_VALUE_ORDER_THRESHOLD,
    has_closed_restaurant: closedRestaurants.length > 0,
    closed_restaurants: closedRestaurants,
  };
}

export async function viewCart(user: UserProfile): Promise<CartView> {
  const items = await getCartItems(user.id);
  return computeCartView(user.id, items, user);
}

export async function addToCart(
  dishId: string,
  quantity: number,
  user: UserProfile
): Promise<CartView> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new CommerceError('INVALID_QUANTITY', 'Quantity must be an integer between 1 and 50.', 400);
  }

  const dish = getDishById(dishId);
  if (!dish) {
    throw new CommerceError('DISH_NOT_FOUND', `Dish "${dishId}" was not found.`, 404);
  }
  const restaurant = getRestaurantById(dish.restaurant_id);
  if (!restaurant) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `Restaurant "${dish.restaurant_id}" was not found.`, 404);
  }

  // M5 HARD GUARDRAILS IN CODE: closed restaurant, diet, allergen
  const check = validateDishForUser(dish, restaurant, { diet: user.diet, allergens: user.allergens });
  if (!check.allowed) {
    const alternatives = findSafeAlternatives(dish.id, user, 4);
    throw new CommerceError(
      check.code ?? 'GUARDRAIL_BLOCKED',
      check.reason ?? 'Item blocked by safety guardrails.',
      422,
      {
        guardrail: check.code,
        dish_id: dish.id,
        dish_name: dish.name,
        violating_allergens: check.violating_allergens,
        safe_alternatives: alternatives.map((a) => ({
          id: a.id,
          name: a.name,
          restaurant_name: a.restaurant_name,
          price: a.price,
          spice_level: a.spice_level,
          eta_minutes: a.eta_minutes,
        })),
      }
    );
  }

  const items = [...(await getCartItems(user.id))];
  const existingIdx = items.findIndex((i) => i.dish_id === dish.id);
  if (existingIdx >= 0) {
    items[existingIdx] = {
      ...items[existingIdx],
      quantity: Math.min(items[existingIdx].quantity + quantity, 50),
    };
  } else {
    items.push({
      dish_id: dish.id,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      name: dish.name,
      unit_price: dish.price,
      quantity,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      spice_level: dish.spice_level,
      allergens: dish.allergens,
      prep_minutes: dish.prep_minutes,
    });
  }

  await setCartItems(user.id, items);
  return computeCartView(user.id, items, user);
}

export async function updateCartItem(
  dishId: string,
  quantity: number,
  user: UserProfile
): Promise<CartView> {
  const normId = dishId.trim().toUpperCase();
  const items = [...(await getCartItems(user.id))];
  const idx = items.findIndex((i) => i.dish_id === normId);
  if (idx < 0) {
    throw new CommerceError('ITEM_NOT_IN_CART', `Dish "${normId}" is not in your cart.`, 404);
  }
  if (quantity <= 0) {
    items.splice(idx, 1);
  } else {
    items[idx] = { ...items[idx], quantity: Math.min(Math.round(quantity), 50) };
  }
  await setCartItems(user.id, items);
  return computeCartView(user.id, items, user);
}

export async function clearCart(user: UserProfile): Promise<CartView> {
  await setCartItems(user.id, []);
  return computeCartView(user.id, [], user);
}

export async function previewOrder(user: UserProfile) {
  const items = await getCartItems(user.id);
  if (items.length === 0) {
    throw new CommerceError('EMPTY_CART', 'Your cart is empty. Add at least one dish before previewing.', 400);
  }

  // Re-verify every cart item against guardrails & open restaurants!
  for (const item of items) {
    const dish = getDishById(item.dish_id);
    const rest = getRestaurantById(item.restaurant_id);
    if (!dish || !rest) {
      throw new CommerceError('ITEM_INVALID', `Item "${item.name}" is no longer available.`, 400);
    }
    const check = validateDishForUser(dish, rest, { diet: user.diet, allergens: user.allergens });
    if (!check.allowed) {
      throw new CommerceError(
        check.code ?? 'GUARDRAIL_BLOCKED',
        check.reason ?? 'Item in cart blocked by safety guardrails.',
        422
      );
    }
  }

  const cart = computeCartView(user.id, items, user);
  const now = Date.now();
  const confId = `conf_${crypto.randomBytes(12).toString('hex')}`;
  const confirmation: OrderConfirmation = {
    id: confId,
    user_id: user.id,
    cart_hash: computeCartHash(items),
    items,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    taxes: cart.taxes,
    total: cart.total,
    delivery_address: user.address,
    eta_minutes: cart.eta_minutes,
    requires_high_value_confirm: cart.requires_high_value_confirm,
    created_at: now,
    expires_at: now + CONFIRMATION_TTL_MS,
    used: false,
  };

  await saveConfirmation(confirmation);

  const warnings: string[] = [];
  if (cart.total > user.budget) {
    warnings.push(`Total ₹${cart.total} exceeds your default budget of ₹${user.budget}.`);
  }
  if (cart.requires_high_value_confirm) {
    warnings.push(
      `HIGH VALUE ORDER: Total ₹${cart.total} is above ₹${HIGH_VALUE_ORDER_THRESHOLD}. A second explicit confirmation is required (confirm_high_value=true).`
    );
  }

  return {
    confirmation_id: confId,
    expires_at: new Date(confirmation.expires_at).toISOString(),
    expires_in_seconds: Math.round(CONFIRMATION_TTL_MS / 1000),
    delivery_address: user.address,
    city: user.city,
    items: cart.items,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    taxes: cart.taxes,
    total: cart.total,
    eta_minutes: cart.eta_minutes,
    requires_high_value_confirm: cart.requires_high_value_confirm,
    warnings,
    next_step: cart.requires_high_value_confirm
      ? `Show this preview to the user and ask them to explicitly confirm placing an order above ₹${HIGH_VALUE_ORDER_THRESHOLD} before calling place_order with confirmation_id and confirm_high_value=true.`
      : 'Show this preview to the user and wait for explicit "yes" confirmation before calling place_order with this confirmation_id.',
  };
}

export async function placeOrder(
  confirmationId: string,
  user: UserProfile,
  confirmHighValue = false
): Promise<Order> {
  if (!confirmationId || typeof confirmationId !== 'string') {
    throw new CommerceError(
      'MISSING_CONFIRMATION',
      'place_order requires a valid confirmation_id returned by preview_order.',
      400
    );
  }

  const items = await getCartItems(user.id);
  const currentHash = computeCartHash(items);
  const confirmation = await getConfirmation(confirmationId.trim());

  const confCheck = validateOrderConfirmation(confirmation, user.id, currentHash, confirmHighValue);
  if (!confCheck.allowed) {
    throw new CommerceError(
      confCheck.code ?? 'INVALID_CONFIRMATION',
      confCheck.reason ?? 'Order confirmation failed.',
      confCheck.code === 'HIGH_VALUE_CONFIRM_REQUIRED' ? 409 : 400
    );
  }

  // Re-verify open restaurants and guardrails atomically at place_order time
  for (const item of items) {
    const dish = getDishById(item.dish_id);
    const rest = getRestaurantById(item.restaurant_id);
    if (!dish || !rest) {
      throw new CommerceError('ITEM_INVALID', `Item "${item.name}" is unavailable.`, 400);
    }
    const guard = validateDishForUser(dish, rest, { diet: user.diet, allergens: user.allergens });
    if (!guard.allowed) {
      throw new CommerceError(guard.code ?? 'GUARDRAIL_BLOCKED', guard.reason ?? 'Blocked.', 422);
    }
  }

  const cart = computeCartView(user.id, items, user);
  const nowIso = new Date().toISOString();
  const orderId = `ORD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const restNames = [...new Set(items.map((i) => i.restaurant_name))];

  const order: Order = {
    id: orderId,
    user_id: user.id,
    items,
    restaurant_ids: cart.restaurant_ids,
    restaurant_names: restNames,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    taxes: cart.taxes,
    total: cart.total,
    delivery_address: user.address, // ALWAYS comes from user profile, never from restaurant text!
    city: user.city,
    status: 'PLACED',
    eta_minutes: cart.eta_minutes,
    confirmation_id: confirmation!.id,
    high_value_confirmed: Boolean(confirmHighValue),
    manual_stage_offset: 0,
    created_at: nowIso,
    updated_at: nowIso,
    events: [{ status: 'PLACED', at: nowIso, note: 'Order confirmed and sent to restaurant.' }],
  };

  // Mark confirmation single-use consumed
  await saveConfirmation({ ...confirmation!, used: true });
  await saveOrder(order);
  await setCartItems(user.id, []);

  return order;
}

const LIFECYCLE_STAGES: Array<{ status: OrderStatus; afterSeconds: number; note: string }> = [
  { status: 'PLACED', afterSeconds: 0, note: 'Order confirmed and sent to restaurant.' },
  { status: 'ACCEPTED', afterSeconds: 10, note: 'Restaurant accepted your order.' },
  { status: 'PREPARING', afterSeconds: 25, note: 'Chefs are freshly preparing your meal.' },
  { status: 'OUT_FOR_DELIVERY', afterSeconds: 45, note: 'Delivery partner picked up your order and is on the way.' },
  { status: 'DELIVERED', afterSeconds: 70, note: 'Delivered! Enjoy your meal.' },
];

/**
 * Computes current simulated order status purely from elapsed time + manual fast-forward offset.
 * Serverless-safe (works identically on Vercel Fluid Compute and local Node!).
 */
export function computeSimulatedOrder(order: Order): Order {
  if (order.status === 'CANCELLED' || order.status === 'DELIVERED') {
    return order;
  }
  const elapsedSec = (Date.now() - new Date(order.created_at).getTime()) / 1000;
  let stageIdx = 0;
  for (let i = 0; i < LIFECYCLE_STAGES.length; i++) {
    if (elapsedSec >= LIFECYCLE_STAGES[i].afterSeconds) {
      stageIdx = i;
    }
  }
  stageIdx = Math.min(LIFECYCLE_STAGES.length - 1, Math.max(stageIdx, order.manual_stage_offset));

  const newStatus = LIFECYCLE_STAGES[stageIdx].status;
  if (newStatus === order.status) return order;

  const events = [...order.events];
  const createdMs = new Date(order.created_at).getTime();
  for (let i = 0; i <= stageIdx; i++) {
    const st = LIFECYCLE_STAGES[i];
    if (!events.some((e) => e.status === st.status)) {
      const eventAt = new Date(Math.min(Date.now(), createdMs + st.afterSeconds * 1000)).toISOString();
      events.push({ status: st.status, at: eventAt, note: st.note });
    }
  }

  return {
    ...order,
    status: newStatus,
    updated_at: new Date().toISOString(),
    events,
  };
}

export async function trackOrder(orderId: string, user: UserProfile): Promise<Order> {
  const order = await getOrderById(orderId.trim());
  if (!order || order.user_id !== user.id) {
    throw new CommerceError('ORDER_NOT_FOUND', `Order "${orderId}" was not found for your account.`, 404);
  }
  const simulated = computeSimulatedOrder(order);
  if (simulated.status !== order.status) {
    await saveOrder(simulated);
  }
  return simulated;
}

export async function advanceOrderStage(orderId: string, user: UserProfile): Promise<Order> {
  const current = await trackOrder(orderId, user);
  if (current.status === 'CANCELLED' || current.status === 'DELIVERED') {
    return current;
  }
  const idx = LIFECYCLE_STAGES.findIndex((s) => s.status === current.status);
  const nextIdx = Math.min(LIFECYCLE_STAGES.length - 1, idx + 1);
  const updated = computeSimulatedOrder({ ...current, manual_stage_offset: nextIdx });
  await saveOrder(updated);
  return updated;
}

export async function cancelOrder(orderId: string, user: UserProfile, reason = 'Cancelled by user'): Promise<Order> {
  const order = await trackOrder(orderId, user);
  if (order.status === 'CANCELLED') {
    return order;
  }
  if (order.status === 'OUT_FOR_DELIVERY' || order.status === 'DELIVERED') {
    throw new CommerceError(
      'CANNOT_CANCEL',
      `Order ${order.id} is already ${order.status} and cannot be cancelled.`,
      409
    );
  }
  const nowIso = new Date().toISOString();
  const cancelled: Order = {
    ...order,
    status: 'CANCELLED',
    cancelled_reason: reason,
    updated_at: nowIso,
    events: [...order.events, { status: 'CANCELLED', at: nowIso, note: reason }],
  };
  await saveOrder(cancelled);
  return cancelled;
}

export async function getUserOrders(user: UserProfile): Promise<Order[]> {
  const orders = await listOrdersForUser(user.id);
  const updated: Order[] = [];
  for (const o of orders) {
    const sim = computeSimulatedOrder(o);
    if (sim.status !== o.status) {
      await saveOrder(sim);
    }
    updated.push(sim);
  }
  return updated;
}

export function normalizeCityForUser(city?: string) {
  return getCityDefaults(city);
}

export { normalizeAllergen };
