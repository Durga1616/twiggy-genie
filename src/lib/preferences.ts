import type { UserProfile } from './types';
import { getUserOrders, searchRestaurants } from './commerce';

export interface PreferenceSummary {
  favorite_dishes: Array<{ dish_id: string; name: string; restaurant_name: string; restaurant_id: string; count: number; last_price: number }>;
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; count: number }>;
  usual_prompt: string | null;
}

/**
 * G2: Preference memory derived from the user's past orders.
 */
export async function getUserPreferences(user: UserProfile): Promise<PreferenceSummary> {
  const orders = await getUserOrders(user);
  const dishCounts = new Map<string, { dish_id: string; name: string; restaurant_name: string; restaurant_id: string; count: number; last_price: number }>();
  const restCounts = new Map<string, { restaurant_id: string; restaurant_name: string; count: number }>();

  for (const o of orders) {
    if (o.status === 'CANCELLED') continue;
    for (const item of o.items) {
      const prev = dishCounts.get(item.dish_id);
      dishCounts.set(item.dish_id, {
        dish_id: item.dish_id,
        name: item.name,
        restaurant_name: item.restaurant_name,
        restaurant_id: item.restaurant_id,
        count: (prev?.count ?? 0) + item.quantity,
        last_price: item.unit_price,
      });

      const rPrev = restCounts.get(item.restaurant_id);
      restCounts.set(item.restaurant_id, {
        restaurant_id: item.restaurant_id,
        restaurant_name: item.restaurant_name,
        count: (rPrev?.count ?? 0) + 1,
      });
    }
  }

  const favorite_dishes = [...dishCounts.values()].sort((a, b) => b.count - a.count).slice(0, 5);
  const favorite_restaurants = [...restCounts.values()].sort((a, b) => b.count - a.count).slice(0, 3);

  const usual_prompt =
    favorite_dishes.length > 0
      ? `Your usual ${favorite_dishes[0].name} from ${favorite_dishes[0].restaurant_name}?`
      : null;

  return { favorite_dishes, favorite_restaurants, usual_prompt };
}

/**
 * Bonus: Time-of-day (IST) smart meal suggestions honoring user diet & allergens.
 */
export function getTimeOfDaySuggestions(user: UserProfile) {
  // Use IST (UTC+5:30)
  const now = new Date();
  const istHour = new Date(now.getTime() + 5.5 * 60 * 60 * 1000).getUTCHours();

  let slot = 'Dinner';
  let cuisineHint: string | undefined;
  let greeting = 'Good evening';
  let prompts: string[] = [];

  if (istHour >= 6 && istHour < 11) {
    slot = 'Morning Tiffin';
    cuisineHint = 'South Indian';
    greeting = 'Good morning';
    prompts = [
      'Quick light breakfast under ₹250',
      'Crispy dosa & idli near me',
      'Healthy morning bowl in 25 mins',
    ];
  } else if (istHour >= 11 && istHour < 16) {
    slot = 'Quick Lunch';
    cuisineHint = 'North Indian';
    greeting = 'Hungry for lunch?';
    prompts = [
      'Order something spicy under ₹300 that arrives in 30 minutes',
      'Light meal under ₹250',
      'Biryani lunch combo near me',
    ];
  } else if (istHour >= 16 && istHour < 19) {
    slot = 'Evening Snacks';
    cuisineHint = 'Street Food';
    greeting = 'Chai-time cravings?';
    prompts = [
      'Street food snacks under ₹200',
      'Something sweet under ₹150',
      'Kuch spicy snacks dikhao 250 ke andar',
    ];
  } else if (istHour >= 19 && istHour < 23) {
    slot = 'Dinner Picks';
    greeting = 'Good evening';
    prompts = [
      'Comfort dinner under ₹350',
      'Top-rated restaurant near me',
      'Kuch tasty order kar do under ₹400',
    ];
  } else {
    slot = 'Late-Night Bites';
    greeting = 'Still up?';
    prompts = [
      'Quick late-night bite under ₹300',
      'Something spicy delivered fast',
      'Dessert under ₹150',
    ];
  }

  const picks = searchRestaurants(
    {
      city: user.city,
      cuisine: cuisineHint,
      open_only: true,
      diet: user.diet,
      max_price: user.budget,
      limit: 4,
    },
    user
  );

  return {
    slot,
    greeting,
    ist_hour: istHour,
    suggested_prompts: prompts,
    restaurants: picks.restaurants.length > 0
      ? picks.restaurants
      : searchRestaurants({ city: user.city, open_only: true, diet: user.diet, limit: 4 }, user).restaurants,
  };
}
