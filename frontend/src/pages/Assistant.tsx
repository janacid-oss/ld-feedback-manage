import { useState } from "react";
import { useConfirmAssistantAction, useSendAssistantMessage } from "../hooks/useAssistant";
import { AssistantPendingAction } from "../api/types";

interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  pendingAction?: AssistantPendingAction;
}

const QUICK_PROMPTS = [
  "Show pending participants",
  "Who has ignored all reminders?",
  "Summarize participant feedback",
  "Compare completion rates across trainings",
];

export function Assistant() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [conversationId, setConversationId] = useState<string | undefined>();
  const send = useSendAssistantMessage();
  const confirm = useConfirmAssistantAction();

  async function submit(text: string) {
    if (!text.trim()) return;
    setMessages((m) => [...m, { role: "user", text }]);
    setInput("");
    const res = await send.mutateAsync({ message: text, conversationId });
    setConversationId(res.conversationId);
    setMessages((m) => [...m, { role: "assistant", text: res.reply, pendingAction: res.pendingAction ?? undefined }]);
  }

  async function handleConfirm(index: number, action: AssistantPendingAction) {
    const res = await confirm.mutateAsync(action.actionToken);
    setMessages((m) => [
      ...m.map((msg, i) => (i === index ? { ...msg, pendingAction: undefined } : msg)),
      { role: "assistant", text: res.result },
    ]);
  }

  return (
    <div className="max-w-2xl">
      <h2 className="mb-4 text-xl font-semibold text-slate-900">AI Assistant</h2>
      <div className="mb-3 flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((p) => (
          <button key={p} onClick={() => submit(p)} className="rounded-full border border-slate-300 px-3 py-1 text-xs hover:bg-slate-50">
            {p}
          </button>
        ))}
      </div>
      <div className="flex h-[420px] flex-col rounded-md border border-slate-200 bg-white">
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages.map((m, i) => (
            <div key={i} className={m.role === "user" ? "text-right" : ""}>
              <div
                className={`inline-block max-w-[80%] rounded-lg px-3 py-2 text-sm ${
                  m.role === "user" ? "bg-brand-600 text-white" : "border border-slate-200 bg-slate-50"
                }`}
              >
                {m.text}
              </div>
              {m.pendingAction && (
                <div className="mt-2 inline-block max-w-[80%] rounded-lg border border-amber-300 bg-amber-50 p-3 text-left text-sm">
                  <p className="mb-2 font-medium text-amber-900">Confirm action</p>
                  <p className="mb-2 text-amber-800">{m.pendingAction.summary}</p>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleConfirm(i, m.pendingAction!)}
                      className="rounded-md bg-brand-600 px-3 py-1 text-xs text-white hover:bg-brand-700"
                    >
                      Confirm
                    </button>
                    <button
                      onClick={() => setMessages((prev) => prev.map((msg, idx) => (idx === i ? { ...msg, pendingAction: undefined } : msg)))}
                      className="rounded-md border border-slate-300 px-3 py-1 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(input);
          }}
          className="flex gap-2 border-t border-slate-200 p-3"
        >
          <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask something…" className="input flex-1" />
          <button type="submit" disabled={send.isPending} className="rounded-md bg-brand-600 px-4 py-2 text-sm text-white hover:bg-brand-700">
            Send
          </button>
        </form>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Read requests (show/summarize/compare) run immediately. Actions that change something always ask for confirmation first.
      </p>
    </div>
  );
}
