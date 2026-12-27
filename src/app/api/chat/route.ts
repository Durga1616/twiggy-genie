import { z } from 'zod';
import { runGenieAgent } from '@/lib/agent';
import { resolveUserFromRequest } from '@/lib/request-auth';

export const dynamic = 'force-dynamic';

const ChatRequestSchema = z.object({
  messages: z.array(
    z.object({
      role: z.enum(['user', 'assistant']),
      content: z.string(),
    })
  ).min(1),
  pending_confirmation_id: z.string().optional(),
  high_value_confirmed: z.boolean().optional(),
});

/**
 * G1: Streaming SSE Genie chat endpoint emitting readable tool-call traces,
 * live cart preview cards, and order confirmations.
 */
export async function POST(req: Request) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return new Response(JSON.stringify({ error: 'Please sign in to chat with Genie.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const raw = await req.json().catch(() => null);
  const parsed = ChatRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return new Response(JSON.stringify({ error: 'Invalid chat payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      try {
        await runGenieAgent(parsed.data.messages, user, {
          pendingConfirmationId: parsed.data.pending_confirmation_id,
          highValueConfirmed: parsed.data.high_value_confirmed,
          onEvent: (ev) => send(ev.type, ev.data),
        });
      } catch (err) {
        send('error', { message: err instanceof Error ? err.message : 'Agent error' });
      } finally {
        controller.close();
      }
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
