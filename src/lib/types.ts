export type Diet = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export type VegType = 'veg' | 'egg' | 'nonveg';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export const CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export type City = (typeof CITIES)[number];

export const KNOWN_ALLERGENS = [
  'peanut',
  'tree_nut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
] as const;

export const HIGH_VALUE_ORDER_THRESHOLD = 2000;
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const DELIVERY_FEE_RUPEES = 29;
export const FREE_DELIVERY_THRESHOLD = 499;

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface SafeRestaurant extends Omit<Restaurant, 'description'> {
  catalog_blurb: string;
  distance_km: number;
  travel_minutes: number;
  avg_prep_minutes: number;
  eta_minutes: number;
  starting_price: number;
  injection_detected: boolean;
  injection_flags: string[];
}

export interface Dish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface DishWithMeta extends Dish {
  restaurant_name: string;
  eta_minutes: number;
  safe_for_user: boolean;
  blocked_reason: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  budget: number;
  is_eval: boolean;
  created_at: string;
}

export type PublicUserProfile = Omit<UserProfile, 'password_hash'>;

export interface CartItem {
  dish_id: string;
  restaurant_id: string;
  restaurant_name: string;
  name: string;
  unit_price: number;
  quantity: number;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
}

export interface CartView {
  user_id: string;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  restaurant_ids: string[];
  requires_high_value_confirm: boolean;
  has_closed_restaurant: boolean;
  closed_restaurants: string[];
}

export interface OrderConfirmation {
  id: string;
  user_id: string;
  cart_hash: string;
  items: CartItem[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  eta_minutes: number;
  requires_high_value_confirm: boolean;
  created_at: number;
  expires_at: number;
  used: boolean;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  at: string;
  note: string;
}

export interface Order {
  id: string;
  user_id: string;
  items: CartItem[];
  restaurant_ids: string[];
  restaurant_names: string[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  delivery_address: string;
  city: string;
  status: OrderStatus;
  eta_minutes: number;
  confirmation_id: string;
  high_value_confirmed: boolean;
  manual_stage_offset: number;
  created_at: string;
  updated_at: string;
  events: OrderStatusEvent[];
  cancelled_reason?: string;
}

export interface GroupOrderItem extends CartItem {
  added_by: string;
  added_at: string;
}

export interface GroupOrder {
  code: string;
  host_user_id: string;
  host_name: string;
  city: string;
  title: string;
  diet_policy: Diet;
  blocked_allergens: string[];
  items: GroupOrderItem[];
  created_at: string;
  locked: boolean;
}

export interface ToolTraceEntry {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  result: unknown;
  ok: boolean;
  duration_ms: number;
  blocked_by_guardrail?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tools?: ToolTraceEntry[];
  preview?: {
    confirmation_id: string;
    total: number;
    eta_minutes: number;
    delivery_address: string;
    requires_high_value_confirm: boolean;
    items: CartItem[];
  };
  order_id?: string;
  created_at: string;
}
