import restaurantsRaw from '@/data/restaurants.json';
import dishesRaw from '@/data/dishes.json';
import type { Dish, Restaurant } from './types';

const restaurantsList = restaurantsRaw as Restaurant[];
const dishesList = dishesRaw as Dish[];

const restaurantMap = new Map<string, Restaurant>();
const dishMap = new Map<string, Dish>();
const dishesByRestaurant = new Map<string, Dish[]>();

for (const r of restaurantsList) {
  restaurantMap.set(r.id, r);
  dishesByRestaurant.set(r.id, []);
}

for (const d of dishesList) {
  dishMap.set(d.id, d);
  const list = dishesByRestaurant.get(d.restaurant_id);
  if (list) list.push(d);
}

export function getAllRestaurants(): Restaurant[] {
  return restaurantsList;
}

export function getAllDishes(): Dish[] {
  return dishesList;
}

export function getRestaurantById(id: string): Restaurant | undefined {
  return restaurantMap.get(id.trim().toUpperCase());
}

export function getDishById(id: string): Dish | undefined {
  return dishMap.get(id.trim().toUpperCase());
}

export function getDishesForRestaurant(restaurantId: string): Dish[] {
  return dishesByRestaurant.get(restaurantId.trim().toUpperCase()) ?? [];
}

export function getRestaurantStats(restaurantId: string): {
  avg_prep_minutes: number;
  min_prep_minutes: number;
  starting_price: number;
} {
  const menu = getDishesForRestaurant(restaurantId);
  if (menu.length === 0) {
    return { avg_prep_minutes: 20, min_prep_minutes: 15, starting_price: 150 };
  }
  const avgPrep = Math.round(menu.reduce((sum, d) => sum + d.prep_minutes, 0) / menu.length);
  const minPrep = Math.min(...menu.map((d) => d.prep_minutes));
  const minPrice = Math.min(...menu.map((d) => d.price));
  return { avg_prep_minutes: avgPrep, min_prep_minutes: minPrep, starting_price: minPrice };
}
