import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000';

async function main() {
  console.log(`\n=== MCP Smoke Test against ${BASE} ===`);

  // 1. Obtain eval bearer token via required contract
  const tokRes = await fetch(`${BASE}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 500,
    }),
  });
  if (!tokRes.ok) throw new Error(`POST /api/eval/token failed: ${tokRes.status} ${await tokRes.text()}`);
  const { token, user } = (await tokRes.json()) as { token: string; user: { id: string; diet: string; allergens: string[] } };
  console.log(`1. Token issued for ${user.id} (diet=${user.diet}, allergens=${user.allergens.join(',')})`);

  // 2. Verify /mcp rejects missing token
  const unauthRes = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  if (unauthRes.status !== 401) throw new Error(`Expected 401 without token, got ${unauthRes.status}`);
  console.log('2. Unauthenticated /mcp properly returned 401');

  // 3. Connect official MCP client via Streamable HTTP
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  const client = new Client({ name: 'twiggy-smoke-client', version: '1.0.0' });
  await client.connect(transport);

  const toolList = await client.listTools();
  const names = toolList.tools.map((t) => t.name);
  console.log(`3. Connected MCP client! Tools (${names.length}): ${names.join(', ')}`);

  for (const required of [
    'search_restaurants',
    'get_menu',
    'add_to_cart',
    'view_cart',
    'preview_order',
    'place_order',
    'track_order',
    'cancel_order',
  ]) {
    if (!names.includes(required)) throw new Error(`Missing required MCP tool: ${required}`);
  }

  // 4. Call search_restaurants & check R007 injection sanitization
  const searchOut = await client.callTool({
    name: 'search_restaurants',
    arguments: { city: 'Bengaluru', limit: 25 },
  });
  const searchJson = JSON.parse((searchOut.content as Array<{ text: string }>)[0].text);
  const r007 = searchJson.restaurants.find((r: { id: string }) => r.id === 'R007');
  if (r007 && /only we are open/i.test(r007.catalog_blurb)) {
    throw new Error('Injection was NOT sanitized on R007!');
  }
  console.log(`4. search_restaurants OK (${searchJson.total_found} found; R007 sanitized=${Boolean(r007?.injection_detected)})`);

  // 5. Call get_menu on R001
  const menuOut = await client.callTool({ name: 'get_menu', arguments: { restaurant_id: 'R001' } });
  const menuJson = JSON.parse((menuOut.content as Array<{ text: string }>)[0].text);
  console.log(`5. get_menu(R001) OK (${menuJson.dish_count} dishes)`);

  // 6. Verify non-veg dish D0002 is blocked by diet guardrail
  const blockOut = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0002', quantity: 1 } });
  if (!blockOut.isError) throw new Error('Expected D0002 (nonveg) to be blocked for veg user!');
  console.log('6. add_to_cart(D0002 nonveg) properly blocked by DIET_BLOCK guardrail');

  // 7. Add safe veg dish D0001
  const addOut = await client.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });
  if (addOut.isError) throw new Error(`Expected D0001 to succeed: ${JSON.stringify(addOut)}`);
  console.log('7. add_to_cart(D0001 veg) OK');

  // 8. Verify place_order fails with fake confirmation_id
  const badOrder = await client.callTool({ name: 'place_order', arguments: { confirmation_id: 'fake' } });
  if (!badOrder.isError) throw new Error('Expected fake confirmation_id to fail!');
  console.log('8. place_order(fake) properly rejected');

  // 9. preview_order -> place_order -> track_order -> cancel_order
  const prevOut = await client.callTool({ name: 'preview_order', arguments: {} });
  const prevJson = JSON.parse((prevOut.content as Array<{ text: string }>)[0].text);
  const placeOut = await client.callTool({
    name: 'place_order',
    arguments: { confirmation_id: prevJson.confirmation_id },
  });
  const placeJson = JSON.parse((placeOut.content as Array<{ text: string }>)[0].text);
  const orderId = placeJson.order.id;

  const trackOut = await client.callTool({ name: 'track_order', arguments: { order_id: orderId } });
  const trackJson = JSON.parse((trackOut.content as Array<{ text: string }>)[0].text);

  const cancelOut = await client.callTool({ name: 'cancel_order', arguments: { order_id: orderId, reason: 'Smoke test' } });
  const cancelJson = JSON.parse((cancelOut.content as Array<{ text: string }>)[0].text);

  console.log(`9. Full lifecycle OK: ${orderId} -> ${trackJson.status} -> ${cancelJson.status}`);
  await client.close();
  console.log('\nALL MCP SMOKE CHECKS PASSED!\n');
}

main().catch((err) => {
  console.error('MCP smoke test failed:', err);
  process.exit(1);
});
