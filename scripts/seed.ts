import { getAllDishes, getAllRestaurants } from '../src/lib/dataset';
import { getUserByEmail } from '../src/lib/db';

async function main() {
  const restaurants = getAllRestaurants();
  const dishes = getAllDishes();
  // Trigger DB bootstrap (creates tables + seeds Postgres if DATABASE_URL is set, or initializes local JSON store)
  const demo = await getUserByEmail('demo@twiggy.in');
  console.log(
    `[seed] Ready: ${restaurants.length} restaurants, ${dishes.length} dishes, demo user=${demo?.email ?? 'missing'}`
  );
  console.log(
    `[seed] Storage mode: ${process.env.DATABASE_URL ? 'PostgreSQL (DATABASE_URL)' : 'Local JSON / in-memory store'}`
  );
}

main().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});
