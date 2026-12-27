import { trackOrder } from '@/lib/commerce';
import { resolveUserFromRequest } from '@/lib/request-auth';

export const dynamic = 'force-dynamic';

/**
 * G3: Live order tracking pushed via Server-Sent Events (SSE).
 */
export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const { id } = await context.params;
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let lastStatus = '';
      let closed = false;

      const send = (event: string, data: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      const poll = async () => {
        try {
          const order = await trackOrder(id, user);
          if (order.status !== lastStatus) {
            lastStatus = order.status;
            send('status', order);
          } else {
            send('heartbeat', { status: order.status, at: new Date().toISOString() });
          }
          if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
            send('done', order);
            closed = true;
            clearInterval(timer);
            controller.close();
          }
        } catch (err) {
          send('error', { message: err instanceof Error ? err.message : 'Order not found' });
          closed = true;
          clearInterval(timer);
          controller.close();
        }
      };

      await poll();
      const timer = setInterval(() => {
        if (!closed) void poll();
      }, 3000);

      req.signal.addEventListener('abort', () => {
        closed = true;
        clearInterval(timer);
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
