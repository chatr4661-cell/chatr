import React, { useMemo, useState } from 'react';
import {
  X,
  Send,
  Sparkles,
  Reply,
  ExternalLink,
  Share2,
  Plus,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';
import type { DecisionComment, DecisionPost } from '../types';
import { generateSIDecisionSummary } from '../siAssistant';
import { postDecisionComment, suggestDecisionOption } from '../decideService';

interface DecisionDetailModalProps {
  post: DecisionPost | null;
  comments: DecisionComment[];
  onClose: () => void;
  onCommentAdded: () => Promise<void>;
  onShare: (post: DecisionPost) => void;
}

export const DecisionDetailModal: React.FC<DecisionDetailModalProps> = ({
  post,
  comments,
  onClose,
  onCommentAdded,
  onShare,
}) => {
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<DecisionComment | null>(null);
  const [suggestedUrl, setSuggestedUrl] = useState('');
  const [showSuggestForm, setShowSuggestForm] = useState(false);
  const [optionLabel, setOptionLabel] = useState('');
  const [optionPrice, setOptionPrice] = useState('');
  const [sending, setSending] = useState(false);

  const siSummary = useMemo(
    () => (post ? generateSIDecisionSummary(post, comments) : null),
    [post, comments]
  );

  if (!post) return null;

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setSending(true);
    try {
      await postDecisionComment({
        postId: post.id,
        body: body.trim(),
        parentId: replyTo?.id ?? null,
        suggestedUrl: suggestedUrl.trim() || undefined,
      });
      setBody('');
      setSuggestedUrl('');
      setReplyTo(null);
      await onCommentAdded();
      toast.success('Opinion posted!');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to post opinion');
    } finally {
      setSending(false);
    }
  };

  const handleSuggestOption = async () => {
    if (!optionLabel.trim()) return;
    try {
      await suggestDecisionOption({
        postId: post.id,
        label: optionLabel.trim(),
        price: optionPrice.trim() || undefined,
      });
      setOptionLabel('');
      setOptionPrice('');
      setShowSuggestForm(false);
      await onCommentAdded();
      toast.success('Alternative option added!');
    } catch (err: any) {
      toast.error(err?.message || 'Could not suggest option');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl bg-card border border-border rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-foreground truncate">{post.question}</h2>
            <p className="text-xs text-muted-foreground">
              {post.total_votes} votes • {post.total_comments} opinions
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button variant="ghost" size="icon" onClick={() => onShare(post)} className="rounded-full h-8 w-8">
              <Share2 className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full h-8 w-8">
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* SI Assistant Card */}
          {siSummary && (
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-primary">
                <Sparkles className="w-4 h-4" />
                <span>SI Opinion Summary</span>
                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-background border border-primary/20 text-muted-foreground">
                  AI-Generated
                </span>
              </div>
              <p className="font-semibold text-foreground text-sm">{siSummary.headline}</p>
              <p className="text-muted-foreground">{siSummary.recommendation}</p>
              {siSummary.commonObjections.length > 0 && (
                <div className="pt-1">
                  <span className="font-semibold text-foreground">Common objections:</span>
                  <ul className="list-disc pl-4 text-muted-foreground space-y-0.5">
                    {siSummary.commonObjections.map((obj, idx) => (
                      <li key={idx}>{obj}</li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-[10px] text-muted-foreground/80 pt-1 border-t border-primary/10">
                {siSummary.disclaimer}
              </p>
            </div>
          )}

          {/* Suggest another option */}
          {post.allow_option_suggestions && post.status === 'open' && (
            <div className="space-y-2">
              <button
                onClick={() => setShowSuggestForm((v) => !v)}
                className="text-xs font-semibold text-primary inline-flex items-center gap-1 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                Suggest another option
              </button>
              {showSuggestForm && (
                <div className="flex gap-2">
                  <Input
                    placeholder="Alternative option name"
                    value={optionLabel}
                    onChange={(e) => setOptionLabel(e.target.value)}
                    className="h-9 text-xs"
                  />
                  <Input
                    placeholder="Price"
                    value={optionPrice}
                    onChange={(e) => setOptionPrice(e.target.value)}
                    className="h-9 w-24 text-xs"
                  />
                  <Button size="sm" onClick={handleSuggestOption} className="h-9">
                    Add
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Threaded Comments */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Community Opinions
            </h3>
            {comments.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">
                No opinions yet. Be the first to share your honest take!
              </p>
            ) : (
              comments.map((c) => (
                <div key={c.id} className="space-y-2">
                  <div className="rounded-xl bg-muted/40 border border-border/50 p-3 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-foreground">
                        {c.author?.full_name || 'CHATR Member'}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}
                      </span>
                    </div>
                    <p className="text-sm text-foreground/90">{c.body}</p>
                    {c.suggested_url && (
                      <a
                        href={c.suggested_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                      >
                        Suggested alternative <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                    <button
                      onClick={() => setReplyTo(c)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-primary pt-1"
                    >
                      <Reply className="w-3 h-3" /> Reply
                    </button>
                  </div>

                  {/* Replies */}
                  {c.replies && c.replies.length > 0 && (
                    <div className="pl-5 space-y-2 border-l-2 border-border">
                      {c.replies.map((r) => (
                        <div key={r.id} className="rounded-xl bg-muted/20 p-2.5 space-y-0.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-foreground">
                              {r.author?.full_name || 'CHATR Member'}
                            </span>
                            <span className="text-[10px] text-muted-foreground">
                              {formatDistanceToNow(new Date(r.created_at), { addSuffix: true })}
                            </span>
                          </div>
                          <p className="text-xs text-foreground/90">{r.body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Composer */}
        <form onSubmit={handleSendComment} className="p-3.5 border-t border-border bg-card space-y-2">
          {replyTo && (
            <div className="flex items-center justify-between text-[11px] text-primary bg-primary/10 px-2.5 py-1 rounded-lg">
              <span>Replying to {replyTo.author?.full_name || 'comment'}</span>
              <button type="button" onClick={() => setReplyTo(null)}>
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          <div className="flex gap-2">
            <Input
              placeholder="Explain your opinion or suggest a better option..."
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="text-sm"
            />
            <Button type="submit" disabled={sending || !body.trim()} size="icon" className="shrink-0">
              <Send className="w-4 h-4" />
            </Button>
          </div>
          <Input
            placeholder="Optional alternative product link (Myntra, Amazon, Flipkart...)"
            value={suggestedUrl}
            onChange={(e) => setSuggestedUrl(e.target.value)}
            className="h-8 text-xs"
          />
        </form>
      </div>
    </div>
  );
};
