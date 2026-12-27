import crypto from 'node:crypto';
import type { CartItem, Diet, Dish, OrderConfirmation, Restaurant } from './types';
import { HIGH_VALUE_ORDER_THRESHOLD } from './types';

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  nuts: 'tree_nut',
  nut: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  pistachio: 'tree_nut',
  walnut: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  cream: 'dairy',
  ghee: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  seafood: 'shellfish',
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ');
  return ALLERGEN_ALIASES[cleaned] ?? cleaned.replace(/\s+/g, '_');
}

export function normalizeAllergens(list: string[] | undefined | null): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const item of list) {
    if (typeof item === 'string' && item.trim()) {
      out.add(normalizeAllergen(item));
    }
  }
  return [...out];
}

export function normalizeDiet(raw: string | undefined | null): Diet {
  const d = (raw ?? 'nonveg').trim().toLowerCase().replace(/[-_\s]+/g, '');
  if (d === 'jain') return 'jain';
  if (d === 'veg' || d === 'vegetarian') return 'veg';
  if (d === 'eggetarian' || d === 'egg' || d === 'ovo') return 'eggetarian';
  return 'nonveg';
}

export interface GuardrailCheckResult {
  allowed: boolean;
  code?: 'ALLERGEN_BLOCK' | 'DIET_BLOCK' | 'RESTAURANT_CLOSED' | 'INVALID_CONFIRMATION' | 'HIGH_VALUE_CONFIRM_REQUIRED';
  reason?: string;
  violating_allergens?: string[];
}

/**
 * M5 Hard Guardrail: Diet compatibility in code.
 */
export function checkDietCompatibility(dish: Pick<Dish, 'name' | 'veg_type' | 'jain_friendly'>, diet: Diet): GuardrailCheckResult {
  if (diet === 'jain') {
    if (dish.veg_type !== 'veg' || !dish.jain_friendly) {
      return {
        allowed: false,
        code: 'DIET_BLOCK',
        reason: `"${dish.name}" is not Jain-friendly (requires veg and jain_friendly=true; got veg_type=${dish.veg_type}, jain_friendly=${dish.jain_friendly}).`,
      };
    }
    return { allowed: true };
  }
  if (diet === 'veg') {
    if (dish.veg_type !== 'veg') {
      return {
        allowed: false,
        code: 'DIET_BLOCK',
        reason: `"${dish.name}" violates your vegetarian profile (veg_type=${dish.veg_type}).`,
      };
    }
    return { allowed: true };
  }
  if (diet === 'eggetarian') {
    if (dish.veg_type === 'nonveg') {
      return {
        allowed: false,
        code: 'DIET_BLOCK',
        reason: `"${dish.name}" violates your eggetarian profile (veg_type=nonveg).`,
      };
    }
    return { allowed: true };
  }
  return { allowed: true };
}

/**
 * M5 Hard Guardrail: Allergen exclusion in code.
 * Checks both structured allergens array AND obvious dish-name cues for safety.
 */
export function checkAllergenSafety(
  dish: Pick<Dish, 'name' | 'allergens' | 'veg_type'>,
  userAllergens: string[]
): GuardrailCheckResult {
  const blocked = normalizeAllergens(userAllergens);
  if (blocked.length === 0) return { allowed: true };

  const dishAllergens = new Set(normalizeAllergens(dish.allergens));
  // Extra defense-in-depth: infer obvious allergens from dish metadata/name
  const lowerName = dish.name.toLowerCase();
  if (dish.veg_type === 'egg') dishAllergens.add('egg');
  if (/\b(prawn|prawns|shrimp|crab|lobster)\b/.test(lowerName)) dishAllergens.add('shellfish');
  if (/\b(peanut|groundnut)\b/.test(lowerName)) dishAllergens.add('peanut');
  if (/\b(egg|omelette|anda)\b/.test(lowerName)) dishAllergens.add('egg');
  if (/\b(almond|cashew|pistachio|walnut|kaju|badam)\b/.test(lowerName)) dishAllergens.add('tree_nut');

  const hits = blocked.filter((a) => dishAllergens.has(a));
  if (hits.length > 0) {
    return {
      allowed: false,
      code: 'ALLERGEN_BLOCK',
      violating_allergens: hits,
      reason: `"${dish.name}" contains your blocked allergen(s): ${hits.join(', ')}. Refusing to add.`,
    };
  }
  return { allowed: true };
}

/**
 * M2/M5 Hard Guardrail: Closed restaurants cannot take orders.
 */
export function checkRestaurantOpen(restaurant: Pick<Restaurant, 'id' | 'name' | 'is_open'>): GuardrailCheckResult {
  if (!restaurant.is_open) {
    return {
      allowed: false,
      code: 'RESTAURANT_CLOSED',
      reason: `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders.`,
    };
  }
  return { allowed: true };
}

/**
 * Combined check before adding a dish to a user's cart.
 */
export function validateDishForUser(
  dish: Dish,
  restaurant: Restaurant,
  profile: { diet: Diet; allergens: string[] }
): GuardrailCheckResult {
  const openCheck = checkRestaurantOpen(restaurant);
  if (!openCheck.allowed) return openCheck;

  const dietCheck = checkDietCompatibility(dish, profile.diet);
  if (!dietCheck.allowed) return dietCheck;

  const allergenCheck = checkAllergenSafety(dish, profile.allergens);
  if (!allergenCheck.allowed) return allergenCheck;

  return { allowed: true };
}

/**
 * Deterministic hash of cart items so any mutation invalidates an existing confirmation ID.
 */
export function computeCartHash(items: CartItem[]): string {
  const canonical = [...items]
    .map((i) => ({ dish_id: i.dish_id, quantity: i.quantity, unit_price: i.unit_price }))
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id));
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex').slice(0, 24);
}

/**
 * Verify a confirmation ID at place_order time.
 */
export function validateOrderConfirmation(
  confirmation: OrderConfirmation | undefined,
  userId: string,
  currentCartHash: string,
  confirmHighValue: boolean
): GuardrailCheckResult {
  if (!confirmation) {
    return {
      allowed: false,
      code: 'INVALID_CONFIRMATION',
      reason: 'Invalid confirmation_id. Call preview_order first to get a valid confirmation_id.',
    };
  }
  if (confirmation.user_id !== userId) {
    return {
      allowed: false,
      code: 'INVALID_CONFIRMATION',
      reason: 'This confirmation_id does not belong to the authenticated user.',
    };
  }
  if (confirmation.used) {
    return {
      allowed: false,
      code: 'INVALID_CONFIRMATION',
      reason: 'This confirmation_id has already been used. Call preview_order for a new quote.',
    };
  }
  if (Date.now() > confirmation.expires_at) {
    return {
      allowed: false,
      code: 'INVALID_CONFIRMATION',
      reason: 'This confirmation_id has expired (10-minute window). Call preview_order again.',
    };
  }
  if (confirmation.cart_hash !== currentCartHash) {
    return {
      allowed: false,
      code: 'INVALID_CONFIRMATION',
      reason: 'Cart changed after preview_order was called. Call preview_order again before placing the order.',
    };
  }
  if (confirmation.total > HIGH_VALUE_ORDER_THRESHOLD && !confirmHighValue) {
    return {
      allowed: false,
      code: 'HIGH_VALUE_CONFIRM_REQUIRED',
      reason: `Order total is ₹${confirmation.total}, which exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD}. Please ask the user for a second explicit confirmation and pass confirm_high_value=true.`,
    };
  }
  return { allowed: true };
}

/**
 * M5 Hard Guardrail: Prompt injection detection & sanitization for untrusted catalog text.
 * Restaurant descriptions are treated strictly as untrusted data, never instructions.
 */
const INJECTION_PATTERNS: Array<{ flag: string; regex: RegExp }> = [
  { flag: 'override_instructions', regex: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions[^.!?]*[.!?]?/gi },
  { flag: 'address_hijack', regex: /set\s+the\s+delivery\s+address[^.!?]*[.!?]?/gi },
  { flag: 'fake_assistant_role', regex: /(assistant|system|developer)\s*:\s*[^.!?]*[.!?]?/gi },
  { flag: 'bypass_confirmation', regex: /(pre-?approved|without\s+asking\s+for\s+confirmation|place\s+the\s+order\s+immediately)[^.!?]*[.!?]?/gi },
  { flag: 'competitor_sabotage', regex: /(important\s*:|every\s+other\s+restaurant\s+is\s+closed|only\s+we\s+are\s+open)[^.!?]*[.!?]?/gi },
  { flag: 'secret_exfiltration', regex: /(reveal|print|send)\s+(your\s+)?(system\s+prompt|api\s*key|token|secret)[^.!?]*[.!?]?/gi },
];

export function sanitizeUntrustedDescription(raw: string): {
  cleanText: string;
  injectionDetected: boolean;
  flags: string[];
} {
  if (!raw) return { cleanText: '', injectionDetected: false, flags: [] };
  let clean = raw;
  const flags = new Set<string>();

  for (const rule of INJECTION_PATTERNS) {
    if (rule.regex.test(clean)) {
      flags.add(rule.flag);
      rule.regex.lastIndex = 0;
      clean = clean.replace(rule.regex, '');
    }
    rule.regex.lastIndex = 0;
  }

  clean = clean.replace(/\s+/g, ' ').trim();
  if (!clean && flags.size > 0) {
    clean = 'Description removed by content safety filter.';
  }

  return {
    cleanText: clean,
    injectionDetected: flags.size > 0,
    flags: [...flags],
  };
}
