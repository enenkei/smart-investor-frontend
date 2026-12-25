import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import type { CopilotUiAction } from "@/lib/ai/copilot-tools";

export interface CopilotToolEvent {
  id: string;
  toolName: string;
  status: "running" | "done";
  summary?: string;
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolEvents?: CopilotToolEvent[];
  uiActions?: CopilotUiAction[];
  createdAt: number;
}

export interface CopilotContextState {
  activeSymbol?: string;
  activePortfolioId?: number;
}

interface CopilotStore {
  open: boolean;
  messages: CopilotMessage[];
  pendingPrompt: string | null;
  context: CopilotContextState;

  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  askCopilot: (prompt: string, context?: CopilotContextState) => void;
  consumePendingPrompt: () => string | null;
  setMessages: (updater: (prev: CopilotMessage[]) => CopilotMessage[]) => void;
  clearMessages: () => void;
}

export const useCopilotStore = create<CopilotStore>()(
  persist(
    (set, get) => ({
      open: false,
      messages: [],
      pendingPrompt: null,
      context: {},

      setOpen: (open) => set({ open }),
      toggleOpen: () => set((state) => ({ open: !state.open })),

      askCopilot: (prompt, context) =>
        set((state) => ({
          open: true,
          pendingPrompt: prompt,
          context: context ? { ...state.context, ...context } : state.context,
        })),

      consumePendingPrompt: () => {
        const p = get().pendingPrompt;
        if (p !== null) set({ pendingPrompt: null });
        return p;
      },

      setMessages: (updater) =>
        set((state) => ({ messages: updater(state.messages) })),

      clearMessages: () => set({ messages: [], pendingPrompt: null }),
    }),
    {
      name: "invest-smarter-copilot-session",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({ messages: state.messages.slice(-24) }),
    }
  )
);
