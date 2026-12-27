/**
 * A message another screen wants the AI chat to send ("Ask AI" on the
 * Summary's cost estimate). Session state, never persisted: a request that
 * did not go out before the app closed is simply dropped.
 *
 * App opens the chat while a request is pending; ChatScreen takes it and
 * sends it as the first message of a new chat. `take` reads and clears in one
 * step, so the request goes out once even when an effect runs twice (React
 * StrictMode) or the chat re-renders, and a second tap before the chat has
 * taken the first replaces it instead of queueing a duplicate.
 */

import { create } from 'zustand';

export type ChatRequest = {
  /** What the user message says. */
  text: string;
  /** The new chat's title, when the message's first words would make a poor one. */
  title?: string;
};

interface ChatRequestState {
  pending: ChatRequest | null;
  request: (r: ChatRequest) => void;
  /** The pending request, now cleared; null when there is none. */
  take: () => ChatRequest | null;
}

export const useChatRequest = create<ChatRequestState>()((set, get) => ({
  pending: null,
  request: (r) => {
    if (r.text.trim()) set({ pending: r });
  },
  take: () => {
    const r = get().pending;
    if (r) set({ pending: null });
    return r;
  },
}));
