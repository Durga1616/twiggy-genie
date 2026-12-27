import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Twiggy & Genie — Safe AI Food Ordering & MCP Server',
  description:
    'Order food with Genie AI or any MCP-compatible assistant. Guardrails enforced in code for allergies, diets, budgets, confirmation IDs, and prompt injections.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
