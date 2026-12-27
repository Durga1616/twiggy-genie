'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  RotateCcw,
  Clock,
  MapPin,
  CheckCircle2,
} from 'lucide-react';
import type { ChatMessage, PublicUserProfile, ToolTraceEntry } from '@/lib/types';
import { ToolCallCard } from './ToolCallCard';
import { OrderTracker } from './OrderTracker';

interface SuggestionData {
  preferences?: {
    usual_prompt: string | null;
  };
  timeSuggestions?: {
    slot: string;
    greeting: string;
    suggested_prompts: string[];
  };
}

function renderFormattedText(text: string) {
  // Lightweight bold/italic renderer (no raw HTML injection risk)
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**')) {
      return (
        <strong key={i} className="font-semibold text-stone-900">
          {p.slice(2, -2)}
        </strong>
      );
    }
    if (p.startsWith('*') && p.endsWith('*')) {
      return <em key={i}>{p.slice(1, -1)}</em>;
    }
    return <span key={i}>{p}</span>;
  });
}

export function GenieChat({
  user,
  suggestions,
  onCartChanged,
  onOrderPlaced,
  onRequireAuth,
  externalTrigger,
}: {
  user: PublicUserProfile | null;
  suggestions: SuggestionData | null;
  onCartChanged: () => Promise<void>;
  onOrderPlaced: (orderId: string) => void;
  onRequireAuth: () => void;
  externalTrigger?: { id: number; prompt: string } | null;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [pendingConfId, setPendingConfId] = useState<string | null>(null);
  const [agentMeta, setAgentMeta] = useState<{ mode: string; provider?: string; model?: string } | null>(null);
  const [listening, setListening] = useState(false);
  const [speakEnabled, setSpeakEnabled] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<unknown>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  useEffect(() => {
    if (externalTrigger && user) {
      void sendMessage(externalTrigger.prompt);
    }
  }, [externalTrigger?.id]);

  const speak = (text: string) => {
    if (!speakEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const cleaned = text.replace(/\*\*/g, '').replace(/\*/g, '').replace(/₹/g, 'rupees ');
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.lang = 'en-IN';
    window.speechSynthesis.speak(utter);
  };

  const toggleVoice = () => {
    if (typeof window === 'undefined') return;
    const SpeechRec = (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
      .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      alert('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    if (listening && recognitionRef.current) {
      (recognitionRef.current as { stop: () => void }).stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onend: () => void;
      onerror: () => void;
      start: () => void;
      stop: () => void;
    };
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript ?? '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendMessage = async (textOverride?: string, highValueConfirmed = false) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    const content = (textOverride ?? input).trim();
    if (!content || streaming) return;

    setInput('');
    const userMsg: ChatMessage = {
      id: `m_${Date.now()}_u`,
      role: 'user',
      content,
      created_at: new Date().toISOString(),
    };

    const assistantId = `m_${Date.now()}_a`;
    const placeholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      tools: [],
      created_at: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, placeholder]);
    setStreaming(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          pending_confirmation_id: pendingConfId ?? undefined,
          high_value_confirmed: highValueConfirmed,
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() ?? '';

        for (const block of blocks) {
          const eventMatch = block.match(/^event:\s*(.+)$/m);
          const dataMatch = block.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;
          const eventName = eventMatch[1].trim();
          const data = JSON.parse(dataMatch[1]);

          if (eventName === 'meta') {
            setAgentMeta(data);
          } else if (eventName === 'tool_result') {
            const entry = data as ToolTraceEntry;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, tools: [...(m.tools ?? []), entry] } : m))
            );
          } else if (eventName === 'preview') {
            setPendingConfId(data.confirmation_id);
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, preview: data } : m))
            );
          } else if (eventName === 'order') {
            setPendingConfId(null);
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, order_id: data.id } : m))
            );
            onOrderPlaced(data.id);
          } else if (eventName === 'text') {
            finalText += data.chunk ?? '';
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: finalText } : m))
            );
          } else if (eventName === 'error') {
            finalText = `Error: ${data.message}`;
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: finalText } : m))
            );
          }
        }
      }

      if (finalText) speak(finalText);
      await onCartChanged();
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: `Something went wrong: ${err instanceof Error ? err.message : 'Unknown error'}` }
            : m
        )
      );
    } finally {
      setStreaming(false);
    }
  };

  const defaultPrompts = [
    'Order something spicy under ₹300 that arrives in 30 minutes',
    'Get me a light meal under ₹250',
    'Make it two',
    'Kuch tasty veg dikhao 350 ke andar',
  ];

  const promptChips = suggestions?.timeSuggestions?.suggested_prompts ?? defaultPrompts;

  return (
    <section className="flex h-full flex-col rounded-2xl border border-[var(--border)] bg-white shadow-xs overflow-hidden">
      {/* Chat header */}
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-stone-900">Genie Assistant</h2>
              {agentMeta && (
                <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-600">
                  {agentMeta.mode === 'llm' ? `${agentMeta.provider} • ${agentMeta.model}` : 'Guardrail Planner (No LLM key)'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500">
              MCP-powered • Streaming tool traces • English & Hinglish
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSpeakEnabled((s) => !s)}
            className={`rounded-lg p-1.5 transition ${
              speakEnabled ? 'bg-orange-100 text-orange-700' : 'text-stone-400 hover:bg-stone-100'
            }`}
            title={speakEnabled ? 'Voice read-aloud ON' : 'Enable voice read-aloud'}
          >
            {speakEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          {messages.length > 0 && (
            <button
              onClick={() => { setMessages([]); setPendingConfId(null); }}
              className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
              title="New conversation"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center py-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-100 to-amber-100 text-orange-600">
              <Sparkles className="h-7 w-7" />
            </div>
            <h3 className="text-lg font-bold text-stone-900">
              {suggestions?.timeSuggestions?.greeting ?? 'Craving something delicious?'}
              {user ? `, ${user.name.split(' ')[0]}` : ''}
            </h3>
            <p className="mt-1 max-w-md text-xs text-stone-500">
              Tell Genie what you want in English or Hinglish. Every dish is checked in code against your diet, allergens, budget, and open restaurants.
            </p>

            {user && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 border border-emerald-200">
                  <ShieldCheck className="h-3 w-3" /> Diet: {user.diet}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-1 font-medium text-red-700 border border-red-200">
                  <ShieldAlert className="h-3 w-3" />
                  {user.allergens.length > 0 ? `Blocks: ${user.allergens.join(', ')}` : 'No allergens'}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2.5 py-1 font-medium text-stone-700">
                  <MapPin className="h-3 w-3" /> {user.city}
                </span>
              </div>
            )}

            <div className="mt-6 flex max-w-xl flex-wrap justify-center gap-2">
              {suggestions?.preferences?.usual_prompt && (
                <button
                  onClick={() => sendMessage(suggestions.preferences!.usual_prompt!)}
                  className="rounded-full border border-orange-300 bg-orange-50 px-3.5 py-2 text-xs font-semibold text-orange-800 transition hover:bg-orange-100"
                >
                  ⭐ {suggestions.preferences.usual_prompt}
                </button>
              )}
              {promptChips.map((chip) => (
                <button
                  key={chip}
                  onClick={() => sendMessage(chip)}
                  className="rounded-full border border-[var(--border)] bg-stone-50 px-3.5 py-2 text-xs font-medium text-stone-700 transition hover:border-orange-300 hover:bg-orange-50"
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-[var(--accent)] text-white rounded-br-md shadow-xs'
                    : 'bg-stone-100/90 text-stone-800 rounded-bl-md'
                }`}
              >
                {msg.content ? (
                  renderFormattedText(msg.content)
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-stone-500">
                    <span className="h-2 w-2 rounded-full bg-orange-500 animate-pulse" />
                    Thinking & running MCP tools…
                  </span>
                )}
              </div>

              {/* G1: Readable tool-call traces */}
              {msg.tools && msg.tools.length > 0 && (
                <div className="mt-2 w-full max-w-[88%] space-y-1.5">
                  {msg.tools.map((t) => (
                    <ToolCallCard key={t.id} entry={t} />
                  ))}
                </div>
              )}

              {/* Interactive Order Preview confirmation card */}
              {msg.preview && pendingConfId === msg.preview.confirmation_id && (
                <div className="mt-2.5 w-full max-w-[88%] rounded-xl border border-orange-200 bg-orange-50/60 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-orange-900">Order Preview Ready</span>
                    <span className="font-mono text-[10px] text-orange-700 bg-orange-100 px-2 py-0.5 rounded">
                      {msg.preview.confirmation_id.slice(0, 16)}…
                    </span>
                  </div>
                  <div className="space-y-1 text-xs text-stone-700">
                    {msg.preview.items.map((it) => (
                      <div key={it.dish_id} className="flex justify-between">
                        <span>{it.quantity}× {it.name}</span>
                        <span className="font-medium">₹{it.unit_price * it.quantity}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between border-t border-orange-200 pt-2 text-xs">
                    <span className="flex items-center gap-1 text-stone-600">
                      <Clock className="h-3.5 w-3.5" /> ~{msg.preview.eta_minutes} mins
                    </span>
                    <span className="text-sm font-bold text-stone-900">₹{msg.preview.total}</span>
                  </div>
                  <p className="text-[11px] text-stone-600 flex items-center gap-1">
                    <MapPin className="h-3 w-3 shrink-0" /> {msg.preview.delivery_address}
                  </p>

                  {msg.preview.requires_high_value_confirm ? (
                    <button
                      onClick={() => sendMessage('yes confirm high value', true)}
                      disabled={streaming}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-600 py-2 text-xs font-bold text-white transition hover:bg-amber-700"
                    >
                      <ShieldAlert className="h-4 w-4" />
                      Confirm High-Value Order (₹{msg.preview.total})
                    </button>
                  ) : (
                    <button
                      onClick={() => sendMessage('yes')}
                      disabled={streaming}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white transition hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Confirm & Place Order (₹{msg.preview.total})
                    </button>
                  )}
                </div>
              )}

              {/* G3: Live order tracking pushed straight into the chat */}
              {msg.order_id && (
                <div className="mt-2.5 w-full max-w-[88%]">
                  <OrderTracker orderId={msg.order_id} compact />
                </div>
              )}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
        className="border-t border-[var(--border)] bg-white p-3"
      >
        <div className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-stone-50 px-2 py-1.5 focus-within:border-orange-400 focus-within:bg-white">
          <button
            type="button"
            onClick={toggleVoice}
            className={`rounded-lg p-2 transition ${
              listening
                ? 'bg-red-500 text-white animate-pulse'
                : 'text-stone-500 hover:bg-stone-200/70 hover:text-stone-800'
            }`}
            title="Voice ordering (speak in English or Hinglish)"
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              user
                ? 'Ask Genie… e.g. "spicy veg under ₹300 in 30 mins" or "make it two"'
                : 'Sign in to start ordering with Genie…'
            }
            disabled={streaming}
            className="flex-1 bg-transparent px-1 py-1.5 text-sm outline-none placeholder:text-stone-400"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent)] text-white shadow-xs transition hover:bg-[var(--accent-hover)] disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </section>
  );
}
