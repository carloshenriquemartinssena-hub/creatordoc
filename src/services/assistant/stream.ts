import { uuidv7 } from "@/lib/ids";
import type { AiCompletion, AiRequest } from "../ai/client";
import { aiSupported, AiUnavailableError } from "../ai/client";
import { native } from "../native";

/**
 * One Assistant answer, written while it arrives (src-tauri/src/ai/stream.rs).
 * `onPiece` gets each new piece of text; `stop()` ends it early and keeps what
 * was written. Only in the computer app, like every AI call.
 */
export interface ChatStream {
  done: Promise<AiCompletion>;
  stop: () => void;
}

export function streamChat(request: AiRequest, onPiece: (text: string) => void): ChatStream {
  if (!aiSupported()) {
    return { done: Promise.reject(new AiUnavailableError()), stop: () => {} };
  }
  const id = uuidv7();
  let stopped = false;
  const done = (async () => {
    const { listen } = await import("@tauri-apps/api/event");
    const unlisten = await listen<{ id: string; text: string }>("ai:stream", (ev) => {
      if (ev.payload.id === id) onPiece(ev.payload.text);
    });
    try {
      const call = native.call<AiCompletion>("ai_chat_stream", { request, streamId: id });
      // Parar tocado antes de a resposta começar.
      if (stopped) void native.call("ai_chat_stop", { streamId: id }).catch(() => {});
      return await call;
    } finally {
      unlisten();
    }
  })();
  return {
    done,
    stop: () => {
      stopped = true;
      void native.call("ai_chat_stop", { streamId: id }).catch(() => {});
    },
  };
}
