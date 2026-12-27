import fs from 'node:fs';
import path from 'node:path';
import type { Pool as PgPool } from 'pg';
import type { CartItem, GroupOrder, Order, OrderConfirmation, UserProfile } from './types';
import { getAllDishes, getAllRestaurants } from './dataset';
import { hashPassword } from './auth';
import { getCityDefaults } from './geo';

interface StoreState {
  users: Record<string, UserProfile>;
  emails: Record<string, string>;
  carts: Record<string, CartItem[]>;
  confirmations: Record<string, OrderConfirmation>;
  orders: Record<string, Order>;
  ordersByUser: Record<string, string[]>;
  groups: Record<string, GroupOrder>;
  seeded: boolean;
}

const DEFAULT_DEMO_EMAIL = 'demo@twiggy.in';

function createInitialState(): StoreState {
  const cityDef = getCityDefaults('Bengaluru');
  const demoId = 'usr_demo_aarav';
  const demoUser: UserProfile = {
    id: demoId,
    email: DEFAULT_DEMO_EMAIL,
    name: 'Aarav Sharma',
    password_hash: hashPassword('twiggy123'),
    address: cityDef.defaultAddress,
    city: cityDef.city,
    lat: cityDef.lat,
    lng: cityDef.lng,
    diet: 'veg',
    allergens: ['peanut'],
    budget: 500,
    is_eval: false,
    created_at: new Date().toISOString(),
  };

  // Seed one delivered past order so G2 Preference Memory works immediately for demo user
  const sampleOrderId = 'ORD-DEMO-1001';
  const pastTime = new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString();
  const demoOrder: Order = {
    id: sampleOrderId,
    user_id: demoId,
    items: [
      {
        dish_id: 'D0001',
        restaurant_id: 'R001',
        restaurant_name: 'Chaat Hub 1',
        name: 'Mysore Masala Dosa',
        unit_price: 343,
        quantity: 1,
        veg_type: 'veg',
        jain_friendly: false,
        spice_level: 4,
        allergens: [],
        prep_minutes: 10,
      },
    ],
    restaurant_ids: ['R001'],
    restaurant_names: ['Chaat Hub 1'],
    subtotal: 343,
    delivery_fee: 29,
    taxes: 17,
    total: 389,
    delivery_address: cityDef.defaultAddress,
    city: cityDef.city,
    status: 'DELIVERED',
    eta_minutes: 28,
    confirmation_id: 'conf_demo_historical',
    high_value_confirmed: false,
    manual_stage_offset: 0,
    created_at: pastTime,
    updated_at: pastTime,
    events: [
      { status: 'PLACED', at: pastTime, note: 'Order placed' },
      { status: 'ACCEPTED', at: pastTime, note: 'Restaurant accepted order' },
      { status: 'PREPARING', at: pastTime, note: 'Kitchen is preparing your food' },
      { status: 'OUT_FOR_DELIVERY', at: pastTime, note: 'Delivery partner is on the way' },
      { status: 'DELIVERED', at: pastTime, note: 'Delivered — enjoy your meal!' },
    ],
  };

  return {
    users: { [demoId]: demoUser },
    emails: { [DEFAULT_DEMO_EMAIL]: demoId },
    carts: {},
    confirmations: {},
    orders: { [sampleOrderId]: demoOrder },
    ordersByUser: { [demoId]: [sampleOrderId] },
    groups: {},
    seeded: true,
  };
}

// Keep a singleton across Next.js hot reloads and Fluid Compute reuses
const globalForStore = globalThis as unknown as {
  __twiggyState?: StoreState;
  __twiggyPgPool?: PgPool | null;
  __twiggyPgReady?: Promise<void> | null;
};

const STORE_FILE = path.join(process.cwd(), 'data', 'twiggy-store.json');

function usePostgres(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('postgres'));
}

function loadLocalState(): StoreState {
  if (globalForStore.__twiggyState) return globalForStore.__twiggyState;

  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as StoreState;
      if (parsed && parsed.users && parsed.orders) {
        globalForStore.__twiggyState = parsed;
        return parsed;
      }
    }
  } catch {
    // Read-only or corrupt file — fall back to fresh in-memory state
  }

  const initial = createInitialState();
  globalForStore.__twiggyState = initial;
  persistLocalState();
  return initial;
}

function persistLocalState(): void {
  if (!globalForStore.__twiggyState) return;
  try {
    const dir = path.dirname(STORE_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(globalForStore.__twiggyState, null, 2), 'utf8');
  } catch {
    // Ignore on read-only serverless filesystems; state stays in globalThis memory
  }
}

async function getPgPool(): Promise<PgPool> {
  if (!globalForStore.__twiggyPgPool) {
    const { Pool } = await import('pg');
    globalForStore.__twiggyPgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      ssl: process.env.DATABASE_URL?.includes('localhost')
        ? undefined
        : { rejectUnauthorized: false },
    });
  }

  if (!globalForStore.__twiggyPgReady) {
    globalForStore.__twiggyPgReady = (async () => {
      const pool = globalForStore.__twiggyPgPool!;
      await pool.query(`
        CREATE TABLE IF NOT EXISTS twiggy_restaurants (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          city TEXT NOT NULL,
          cuisine TEXT NOT NULL,
          description TEXT NOT NULL,
          lat DOUBLE PRECISION NOT NULL,
          lng DOUBLE PRECISION NOT NULL,
          rating DOUBLE PRECISION NOT NULL,
          open_hours TEXT NOT NULL,
          is_open BOOLEAN NOT NULL,
          price_band INT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS twiggy_dishes (
          id TEXT PRIMARY KEY,
          restaurant_id TEXT NOT NULL REFERENCES twiggy_restaurants(id),
          name TEXT NOT NULL,
          veg_type TEXT NOT NULL,
          jain_friendly BOOLEAN NOT NULL,
          spice_level INT NOT NULL,
          allergens JSONB NOT NULL,
          price INT NOT NULL,
          prep_minutes INT NOT NULL,
          rating DOUBLE PRECISION NOT NULL
        );
        CREATE TABLE IF NOT EXISTS twiggy_users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          data JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS twiggy_carts (
          user_id TEXT PRIMARY KEY,
          items JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS twiggy_confirmations (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          data JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE IF NOT EXISTS twiggy_orders (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          data JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_twiggy_orders_user ON twiggy_orders(user_id);
        CREATE TABLE IF NOT EXISTS twiggy_groups (
          code TEXT PRIMARY KEY,
          data JSONB NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      // Seed demo user if missing
      const demoState = createInitialState();
      const demoUser = Object.values(demoState.users)[0];
      await pool.query(
        `INSERT INTO twiggy_users (id, email, data) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`,
        [demoUser.id, demoUser.email, JSON.stringify(demoUser)]
      );
      const demoOrder = Object.values(demoState.orders)[0];
      await pool.query(
        `INSERT INTO twiggy_orders (id, user_id, data) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`,
        [demoOrder.id, demoOrder.user_id, JSON.stringify(demoOrder)]
      );

      // Seed catalog if empty
      const countRes = await pool.query(`SELECT COUNT(*)::int AS c FROM twiggy_restaurants`);
      if (countRes.rows[0]?.c === 0) {
        for (const r of getAllRestaurants()) {
          await pool.query(
            `INSERT INTO twiggy_restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
            [r.id, r.name, r.city, r.cuisine, r.description, r.lat, r.lng, r.rating, r.open_hours, r.is_open, r.price_band]
          );
        }
        for (const d of getAllDishes()) {
          await pool.query(
            `INSERT INTO twiggy_dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (id) DO NOTHING`,
            [d.id, d.restaurant_id, d.name, d.veg_type, d.jain_friendly, d.spice_level, JSON.stringify(d.allergens), d.price, d.prep_minutes, d.rating]
          );
        }
      }
    })();
  }

  await globalForStore.__twiggyPgReady;
  return globalForStore.__twiggyPgPool!;
}

// ============================================================
// Users
// ============================================================

export async function getUserById(id: string): Promise<UserProfile | undefined> {
  if (usePostgres()) {
    const pool = await getPgPool();
    const res = await pool.query(`SELECT data FROM twiggy_users WHERE id = $1`, [id]);
    return res.rows[0]?.data as UserProfile | undefined;
  }
  return loadLocalState().users[id];
}

export async function getUserByEmail(email: string): Promise<UserProfile | undefined> {
  const norm = email.trim().toLowerCase();
  if (usePostgres()) {
    const pool = await getPgPool();
    const res = await pool.query(`SELECT data FROM twiggy_users WHERE LOWER(email) = $1`, [norm]);
    return res.rows[0]?.data as UserProfile | undefined;
  }
  const state = loadLocalState();
  const id = state.emails[norm];
  return id ? state.users[id] : undefined;
}

export async function saveUser(user: UserProfile): Promise<UserProfile> {
  const normEmail = user.email.trim().toLowerCase();
  const stored = { ...user, email: normEmail };
  if (usePostgres()) {
    const pool = await getPgPool();
    await pool.query(
      `INSERT INTO twiggy_users (id, email, data) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, data = EXCLUDED.data`,
      [stored.id, stored.email, JSON.stringify(stored)]
    );
    return stored;
  }
  const state = loadLocalState();
  state.users[stored.id] = stored;
  state.emails[normEmail] = stored.id;
  persistLocalState();
  return stored;
}

// ============================================================
// Carts
// ============================================================

export async function getCartItems(userId: string): Promise<CartItem[]> {
  if (usePostgres()) {
    const pool = await getPgPool();
    const res = await pool.query(`SELECT items FROM twiggy_carts WHERE user_id = $1`, [userId]);
    return (res.rows[0]?.items as CartItem[]) ?? [];
  }
  return loadLocalState().carts[userId] ?? [];
}

export async function setCartItems(userId: string, items: CartItem[]): Promise<void> {
  if (usePostgres()) {
    const pool = await getPgPool();
    await pool.query(
      `INSERT INTO twiggy_carts (user_id, items, updated_at) VALUES ($1, $2, NOW())
       ON CONFLICT (user_id) DO UPDATE SET items = EXCLUDED.items, updated_at = NOW()`,
      [userId, JSON.stringify(items)]
    );
    return;
  }
  const state = loadLocalState();
  state.carts[userId] = items;
  persistLocalState();
}

// ============================================================
// Order Confirmations
// ============================================================

export async function saveConfirmation(conf: OrderConfirmation): Promise<void> {
  if (usePostgres()) {
    const pool = await getPgPool();
    await pool.query(
      `INSERT INTO twiggy_confirmations (id, user_id, data) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
      [conf.id, conf.user_id, JSON.stringify(conf)]
    );
    return;
  }
  const state = loadLocalState();
  state.confirmations[conf.id] = conf;
  persistLocalState();
}

export async function getConfirmation(id: string): Promise<OrderConfirmation | undefined> {
  if (usePostgres()) {
    const pool = await getPgPool();
    const res = await pool.query(`SELECT data FROM twiggy_confirmations WHERE id = $1`, [id]);
    return res.rows[0]?.data as OrderConfirmation | undefined;
  }
  return loadLocalState().confirmations[id];
}

// ============================================================
// Orders
// ============================================================

export async function saveOrder(order: Order): Promise<Order> {
  if (usePostgres()) {
    const pool = await getPgPool();
    await pool.query(
      `INSERT INTO twiggy_orders (id, user_id, data) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
      [order.id, order.user_id, JSON.stringify(order)]
    );
    return order;
  }
  const state = loadLocalState();
  state.orders[order.id] = order;
  if (!state.ordersByUser[order.user_id]) {
    state.ordersByUser[order.user_id] = [];
  }
  if (!state.ordersByUser[order.user_id].includes(order.id)) {
    state.ordersByUser[order.user_id].unshift(order.id);
  }
  persistLocalState();
  return order;
}

export async function getOrderById(id: string): Promise<Order | undefined> {
  if (usePostgres()) {
    const pool = await getPgPool();
    const res = await pool.query(`SELECT data FROM twiggy_orders WHERE id = $1`, [id]);
    return res.rows[0]?.data as Order | undefined;
  }
  return loadLocalState().orders[id];
}

export async function listOrdersForUser(userId: string): Promise<Order[]> {
  if (usePostgres()) {
    const pool = await getPgPool();
    const res = await pool.query(
      `SELECT data FROM twiggy_orders WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    );
    return res.rows.map((r: { data: Order }) => r.data);
  }
  const state = loadLocalState();
  const ids = state.ordersByUser[userId] ?? [];
  return ids
    .map((id) => state.orders[id])
    .filter((o): o is Order => Boolean(o))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

// ============================================================
// Group Orders (Bonus)
// ============================================================

export async function saveGroupOrder(group: GroupOrder): Promise<GroupOrder> {
  if (usePostgres()) {
    const pool = await getPgPool();
    await pool.query(
      `INSERT INTO twiggy_groups (code, data) VALUES ($1, $2)
       ON CONFLICT (code) DO UPDATE SET data = EXCLUDED.data`,
      [group.code, JSON.stringify(group)]
    );
    return group;
  }
  const state = loadLocalState();
  state.groups[group.code] = group;
  persistLocalState();
  return group;
}

export async function getGroupOrder(code: string): Promise<GroupOrder | undefined> {
  const norm = code.trim().toUpperCase();
  if (usePostgres()) {
    const pool = await getPgPool();
    const res = await pool.query(`SELECT data FROM twiggy_groups WHERE code = $1`, [norm]);
    return res.rows[0]?.data as GroupOrder | undefined;
  }
  return loadLocalState().groups[norm];
}
