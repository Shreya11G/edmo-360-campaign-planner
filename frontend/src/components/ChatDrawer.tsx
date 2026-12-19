import { useEffect, useRef, useState } from 'react';
import { Bot, CheckCircle2, Send, Sparkles, X, XCircle } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import type { Campaign, ChatMessage, ProviderStatus } from '../types';

interface ChatDrawerProps {
  open: boolean;
  onClose: () => void;
  activeCampaignId: string | null;
  provider: ProviderStatus | null;
  onCampaignChanged: (campaign: Campaign) => void;
  onToast: (msg: string, type?: 'info' | 'success' | 'error') => void;
}

const SUGGESTIONS = [
  'Plan a webinar for the Online MBA on Jan 14 with $4,000',
  'Generate recommendations',
  'Approve plan',
  'Generate drafts',
  'Launch campaigns',
];

export function ChatDrawer({
  open,
  onClose,
  activeCampaignId,
  provider,
  onCampaignChanged,
  onToast,
}: ChatDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    api
      .chatHistory(activeCampaignId)
      .then((res) => setMessages(res.messages))
      .catch(() => {});
  }, [open, activeCampaignId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (!open) return null;

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setInput('');
    const optimistic: ChatMessage = {
      id: `tmp-${Date.now()}`,
      campaignId: activeCampaignId,
      role: 'user',
      content: trimmed,
      pendingAction: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    try {
      const res = await api.sendChatMessage(trimmed, activeCampaignId);
      setMessages((prev) => [...prev, res.message]);
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Chat request failed.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDecision = async (messageId: string, decision: 'confirm' | 'cancel') => {
    setConfirmingId(messageId);
    try {
      const res = await api.confirmChatAction(messageId, decision);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? res.updatedMessage : m)).concat(
          res.followUpMessage ? [res.followUpMessage] : []
        )
      );
      if (res.campaign) {
        onCampaignChanged(res.campaign);
      }
      if (decision === 'confirm') {
        onToast('Confirmed action completed.', 'success');
      }
    } catch (err) {
      onToast(err instanceof ApiError ? err.message : 'Action blocked by server gate.', 'error');
    } finally {
      setConfirmingId(null);
    }
  };

  return (
    <>
      <div className="chat-backdrop" onClick={onClose} />
      <aside className="chat-drawer" aria-label="EDMO 360 AI Chat Assistant">
        <div className="card-header" style={{ background: '#0f172a', color: '#fff', borderBottom: 'none' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="brand-icon" style={{ width: 32, height: 32 }}>
              <Bot size={17} />
            </span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14.5 }}>EDMO 360 Agent Chat</div>
              <div style={{ fontSize: 11, color: '#94a3b8' }}>
                Provider: {provider?.active === 'groq' ? `Groq (${provider.groqModel})` : 'Template (Offline)'} · Confirm-gated
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#cbd5e1' }} onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="chat-messages">
          {messages.length === 0 && (
            <div className="chat-bubble assistant">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 6 }}>
                <Sparkles size={14} color="var(--primary)" /> Plain-Language Campaign Planner
              </div>
              Try typing:
              {'\n'}"Plan a webinar for the Online MBA on Jan 14 with $4,000"
              {'\n\n'}Every approval or launch always asks for your explicit <strong>Confirm</strong> button click before running.
            </div>
          )}

          {messages.map((msg) => {
            const act = msg.pendingAction;
            return (
              <div key={msg.id} className={`chat-bubble ${msg.role}`}>
                {msg.content.replace(/\*\*/g, '')}
                {act && (
                  <div className="chat-action-card">
                    <div style={{ fontSize: 11.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--primary)' }}>
                      Action Requires Confirmation
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-primary)' }}>{act.description}</div>
                    {act.resolved ? (
                      <div style={{ fontSize: 12, fontWeight: 700, color: act.resolved === 'confirmed' ? 'var(--success)' : 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 5 }}>
                        {act.resolved === 'confirmed' ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                        {act.resolved === 'confirmed' ? 'Confirmed & Executed' : 'Cancelled'}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          disabled={confirmingId === msg.id}
                          onClick={() => handleDecision(msg.id, 'confirm')}
                        >
                          <CheckCircle2 size={13} />
                          {confirmingId === msg.id ? 'Running...' : act.label}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={confirmingId === msg.id}
                          onClick={() => handleDecision(msg.id, 'cancel')}
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        <div className="chat-chips">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="chip-btn" onClick={() => sendMessage(s)}>
              {s}
            </button>
          ))}
        </div>

        <form
          className="chat-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
        >
          <input
            className="input"
            placeholder='e.g., "Plan a webinar for Online MBA on Jan 14 with $4,000"'
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={sending || !input.trim()}>
            <Send size={15} />
          </button>
        </form>
      </aside>
    </>
  );
}
