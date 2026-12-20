import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, Download, Send, X } from 'lucide-react';
import { ProcessMap } from '../types/process';
import { buildAllFrictionTickets, dispatchFrictionWebhook } from '../utils/issueHooks';

interface FrictionHooksModalProps {
  isOpen: boolean;
  map: ProcessMap;
  onNotify: (msg: string, isError?: boolean) => void;
  onClose: () => void;
}

type TicketFormat = 'markdown' | 'jira' | 'linear' | 'webhook';

/**
 * Modal for inspecting, copying, downloading, and optionally webhook-dispatching
 * Jira/Linear/Markdown action tickets from flagged workflow friction bottlenecks.
 */
export const FrictionHooksModal: React.FC<FrictionHooksModalProps> = ({
  isOpen,
  map,
  onNotify,
  onClose,
}) => {
  const [format, setFormat] = useState<TicketFormat>('markdown');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const tickets = useMemo(() => buildAllFrictionTickets(map), [map]);

  if (!isOpen) return null;

  const formatBody = (t: (typeof tickets)[number]) => {
    if (format === 'markdown') return t.markdown;
    if (format === 'jira') return JSON.stringify(t.jira, null, 2);
    if (format === 'linear') return JSON.stringify(t.linear, null, 2);
    return JSON.stringify(t.webhookEvent, null, 2);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
      onNotify('Copied issue payload to clipboard');
    } catch {
      onNotify('Clipboard copy failed', true);
    }
  };

  const handleDownloadJson = () => {
    const batch = tickets.map((t) =>
      format === 'jira'
        ? t.jira
        : format === 'linear'
          ? t.linear
          : format === 'webhook'
            ? t.webhookEvent
            : { summary: t.summary, markdown: t.markdown }
    );
    const blob = new Blob([JSON.stringify(batch, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(map.code || 'meridian').toLowerCase()}-friction-tickets.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Downloaded friction tickets JSON');
  };

  const handleSendWebhook = async () => {
    setIsSending(true);
    try {
      await dispatchFrictionWebhook(webhookUrl, {
        source: 'meridian',
        mapId: map.id,
        mapCode: map.code,
        ticketCount: tickets.length,
        tickets: tickets.map((t) => t.webhookEvent),
      });
      onNotify(`Dispatched ${tickets.length} ticket payload(s) to webhook`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Webhook request failed.', true);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-[var(--plx-border)] bg-[var(--plx-surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 plx-header-strip flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4" style={{ color: 'var(--prism-danger)' }} />
            <div>
              <h2 className="font-display font-bold text-sm text-[var(--plx-text)]">
                Friction Action Hooks ({tickets.length} Bottleneck{tickets.length === 1 ? '' : 's'})
              </h2>
              <p className="text-[11px] text-[var(--plx-text-muted)]">
                Copy Jira/Linear/Markdown issues, download batch JSON, or dispatch directly to a webhook
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--plx-text-muted)] hover:text-[var(--plx-text)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-[var(--plx-border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {([
              { id: 'markdown', label: 'Markdown Ticket' },
              { id: 'jira', label: 'Jira JSON' },
              { id: 'linear', label: 'Linear JSON' },
              { id: 'webhook', label: 'Webhook Event' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFormat(tab.id)}
                className="px-3 py-1.5 rounded-lg border text-xs font-medium"
                style={{
                  borderColor: format === tab.id ? 'var(--prism-primary)' : 'var(--plx-border)',
                  color: format === tab.id ? 'var(--prism-primary)' : 'var(--plx-text-muted)',
                  backgroundColor: format === tab.id ? 'var(--plx-card-header)' : 'transparent',
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={tickets.length === 0}
            onClick={handleDownloadJson}
            className="h-8 px-3 rounded-lg border border-[var(--plx-border)] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-40 hover:border-[var(--prism-primary)]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Batch JSON</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {tickets.length === 0 ? (
            <div className="p-8 text-center rounded-xl border border-dashed border-[var(--plx-border)] text-xs text-[var(--plx-text-muted)]">
              No stages are currently flagged as friction bottlenecks on this map.
            </div>
          ) : (
            tickets.map((ticket) => {
              const body = formatBody(ticket);
              return (
                <div
                  key={ticket.nodeId}
                  className="p-4 rounded-xl border border-[var(--plx-border)] bg-[var(--plx-bg)]/70 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-semibold text-xs text-[var(--plx-text)]">
                      {ticket.summary}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(ticket.nodeId, body)}
                      className="h-7 px-2.5 rounded-lg border border-[var(--plx-border)] bg-[var(--plx-surface)] text-[11px] inline-flex items-center gap-1.5 shrink-0 hover:border-[var(--prism-primary)]"
                    >
                      {copiedId === ticket.nodeId ? (
                        <Check className="w-3 h-3" style={{ color: 'var(--prism-success)' }} />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedId === ticket.nodeId ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <pre className="p-3 rounded-lg bg-[var(--plx-surface)] border border-[var(--plx-border)]/70 text-[11px] font-mono overflow-x-auto whitespace-pre-wrap text-[var(--plx-text-muted)]">
                    {body}
                  </pre>
                </div>
              );
            })
          )}
        </div>

        {tickets.length > 0 && (
          <div className="px-5 py-3 border-t border-[var(--plx-border)] flex flex-wrap items-center gap-2">
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="Optional automation / local webhook URL (http://localhost:... or https://...)"
              className="flex-1 min-w-[240px] h-9 px-3 rounded-lg border text-xs bg-[var(--plx-bg)] text-[var(--plx-text)]"
            />
            <button
              type="button"
              disabled={!webhookUrl.trim() || isSending}
              onClick={handleSendWebhook}
              className="h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              style={{
                backgroundColor: 'var(--prism-primary)',
                color: '#0f172a',
              }}
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isSending ? 'Sending…' : 'Send to Webhook'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
