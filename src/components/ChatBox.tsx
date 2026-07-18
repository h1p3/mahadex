import { useState, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { getMessages, addMessage } from "../services/api";
import { generateId } from "../utils/id";
import type { Message, Sale } from "../types";

interface ChatBoxProps {
  sale: Sale;
  myAddress: string;
  onClose: () => void;
}

export function ChatBox({ sale, myAddress, onClose }: ChatBoxProps) {
  const { t } = useTranslation();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const otherParty = myAddress === sale.sellerAddress ? sale.buyerAddress : sale.sellerAddress;

  useEffect(() => {
    getMessages(sale.id).then(setMessages);
  }, [sale.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async () => {
    const txt = text.trim();
    if (!txt || sending) return;
    setSending(true);
    const msg: Message = {
      id: generateId(),
      saleId: sale.id,
      senderAddress: myAddress,
      text: txt,
      createdAt: Date.now(),
    };
    const ok = await addMessage(msg);
    if (ok) {
      setMessages((prev) => [...prev, msg]);
      setText("");
    }
    setSending(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-2xl border border-gray-800/60 bg-gray-950 shadow-2xl flex flex-col max-h-[80vh]">
        <div className="flex items-center justify-between border-b border-gray-800/60 px-4 py-3">
          <div className="text-sm font-medium text-white truncate">
            {t("chat.title")} — {otherParty.slice(0, 10)}...
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 min-h-[200px]">
          {messages.length === 0 && (
            <p className="text-center text-sm text-gray-600 py-8">{t("chat.empty")}</p>
          )}
          {messages.map((msg) => {
            const isMe = msg.senderAddress === myAddress;
            return (
              <div key={msg.id} className={`flex ${isMe ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${
                  isMe
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-500/20"
                    : "bg-gray-800/60 text-gray-300 border border-gray-700/40"
                }`}>
                  <p className="break-words">{msg.text}</p>
                  <p className={`text-[10px] mt-1 ${isMe ? "text-emerald-500/60" : "text-gray-600"}`}>
                    {new Date(msg.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        <div className="border-t border-gray-800/60 p-3 flex gap-2">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder={t("chat.placeholder")}
            className="flex-1 rounded-xl border border-gray-800 bg-gray-900/50 px-3 py-2 text-sm text-white placeholder-gray-600 outline-none focus:border-emerald-500/40 transition-colors"
          />
          <button
            onClick={handleSend}
            disabled={!text.trim() || sending}
            className="rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-emerald-500/15 transition-all duration-200 hover:shadow-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t("chat.send")}
          </button>
        </div>
      </div>
    </div>
  );
}
