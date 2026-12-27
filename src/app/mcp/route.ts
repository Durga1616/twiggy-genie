import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { createTwiggyMcpServer } from '@/lib/mcp-server';
import { resolveUserFromRequest } from '@/lib/request-auth';

export const dynamic = 'force-dynamic';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, Last-Event-ID, Accept',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id',
};

async function handleMcpRequest(req: Request): Promise<Response> {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        error: {
          code: -32001,
          message:
            'Unauthorized. Provide Authorization: Bearer <token>. Get a test token via POST /api/eval/token.',
        },
        id: null,
      }),
      {
        status: 401,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      }
    );
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // Stateless mode — works reliably across serverless instances
    enableJsonResponse: true,
  });

  const server = createTwiggyMcpServer(user);
  await server.connect(transport);

  try {
    const response = await transport.handleRequest(req);
    // Attach CORS headers to response
    const headers = new Headers(response.headers);
    for (const [k, v] of Object.entries(CORS_HEADERS)) {
      headers.set(k, v);
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } finally {
    // Cleanup transport & server when JSON request completes
    if (req.method === 'POST' || req.method === 'DELETE') {
      await server.close().catch(() => {});
    }
  }
}

export async function POST(req: Request) {
  return handleMcpRequest(req);
}

export async function GET(req: Request) {
  // Some MCP clients open GET for SSE notifications or health probes.
  // Require auth for real MCP sessions; allow clean 405/401 JSON for unauthenticated probes.
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return new Response(
      JSON.stringify({
        server: 'twiggy-mcp-server',
        transport: 'streamable-http',
        endpoint: '/mcp',
        auth: 'Bearer token required (POST /api/eval/token)',
        tools: [
          'search_restaurants',
          'get_menu',
          'add_to_cart',
          'update_cart_item',
          'clear_cart',
          'view_cart',
          'preview_order',
          'place_order',
          'track_order',
          'cancel_order',
        ],
      }),
      {
        status: 401,
        headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
      }
    );
  }
  return handleMcpRequest(req);
}

export async function DELETE(req: Request) {
  return handleMcpRequest(req);
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
