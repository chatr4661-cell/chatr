import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Bell,
  BellOff,
  Clock,
  ExternalLink,
  Lock,
  MessageSquare,
  Share2,
  Sparkles,
  Star,
  Users,
  Globe,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import type { DecisionComment, DecisionEmoji, DecisionOption, DecisionPost } from '../types';
import { DECISION_REACTIONS } from '../types';
import { generateSIDecisionSummary } from '../siAssistant';
import {
  computeDecisionVerdict,
  QUICK_REASONS_NO,
  QUICK_REASONS_YES,
} from '../verdict';

interface DecisionCardProps {
  post: DecisionPost;
  comments?: DecisionComment[];
  currentUserId?: string | null;
  onVote: (
    postId: string,
    optionId?: string | null,
    ratingValue?: number | null,
    reason?: string
  ) => Promise<void>;
  onReaction: (postId: string, emoji: DecisionEmoji, currentlyReacted: boolean) => Promise<void>;
  onSave: (postId: string, currentlySaved: boolean) => Promise<void>;
  onFollow: (postId: string, currentlyFollowed: boolean) => Promise<void>;
  onOpenDetail: (post: DecisionPost) => void;
  onShare: (post: DecisionPost) => void;
  onClosePoll?: (postId: string) => Promise<void>;
}

const POLL_TYPE_LABELS: Record<DecisionPost['poll_type'], string> = {
  yes_no: 'Yes / No',
  multiple_choice: 'Multiple Choice',
  rating: '1–5 Star Rating',
  open_opinion: 'Open Opinion',
  this_or_that: 'This or That',
};

const CATEGORY_COLORS: Record<DecisionPost['category'], string> = {
  shopping: 'bg-pink-500/10 text-pink-600 dark:text-pink-400',
  lifestyle: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  technology: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  career: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
  other: 'bg-slate-500/10 text-slate-600 dark:text-slate-400',
};

export const DecisionCard: React.FC<DecisionCardProps> = ({
  post,
  comments = [],
  currentUserId,
  onVote,
  onReaction,
  onSave,
  onFollow,
  onOpenDetail,
  onShare,
  onClosePoll,
}) => {
  const [voting, setVoting] = useState(false);
  const [showSI, setShowSI] = useState(false);
  const [pendingReasonOption, setPendingReasonOption] = useState<DecisionOption | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);

  const isExpired = useMemo(() => {
    if (!post.expires_at) return false;
    return new Date(post.expires_at).getTime() <= Date.now();
  }, [post.expires_at]);

  const isClosed = post.status === 'closed' || isExpired;
  const isAuthor = Boolean(currentUserId && post.author_id === currentUserId);
  const hasVoted = Boolean(post.my_vote?.option_id || post.my_vote?.rating_value);
  const showResults = hasVoted || isClosed || post.total_votes > 0;
  const verdict = useMemo(() => computeDecisionVerdict(post), [post]);

  const siSummary = useMemo(
    () => (showSI ? generateSIDecisionSummary(post, comments) : null),
    [showSI, post, comments]
  );

  const handleVoteClick = async (optionId?: string | null, ratingValue?: number | null) => {
    if (isClosed || voting) return;

    // Wallet-Please-Wait mechanic: Yes/No purchase trials require a short 1-line reason
    if (post.poll_type === 'yes_no' && optionId) {
      const opt = post.options.find((o) => o.id === optionId);
      if (opt) {
        setPendingReasonOption(opt);
        setReasonText('');
        setReasonError(null);
        return;
      }
    }

    setVoting(true);
    try {
      await onVote(post.id, optionId, ratingValue);
    } finally {
      setVoting(false);
    }
  };

  const handleConfirmReasonVote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingReasonOption) return;
    const trimmed = reasonText.trim();
    if (trimmed.length < 5) {
      setReasonError('Please share a quick reason (at least 5 characters) — help them pause before paying!');
      return;
    }
    setVoting(true);
    setReasonError(null);
    try {
      await onVote(post.id, pendingReasonOption.id, null, trimmed);
      setPendingReasonOption(null);
      setReasonText('');
    } finally {
      setVoting(false);
    }
  };

  const timeLabel = isClosed
    ? 'Cooling-off ended'
    : `Cooling-off ends ${formatDistanceToNow(new Date(post.expires_at), { addSuffix: true })}`;

  const VisibilityIcon =
    post.visibility === 'public' ? Globe : post.visibility === 'friends' ? Users : Lock;

  return (
    <article className="bg-card border border-border/80 rounded-2xl shadow-xs hover:shadow-md transition-shadow overflow-hidden">
      {/* Header */}
      <div className="p-4 pb-3 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {post.author?.avatar_url ? (
            <img
              src={post.author.avatar_url}
              alt={post.author.full_name}
              className="w-9 h-9 rounded-full object-cover border border-border shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary/20 to-emerald-500/20 flex items-center justify-center text-xs font-bold text-primary shrink-0">
              {(post.author?.full_name || 'C').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-semibold text-foreground truncate">
                {post.author?.full_name || 'CHATR Member'}
              </span>
              {post.total_votes >= 10 && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-orange-500/10 text-orange-600">
                  Trending Decision
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1 capitalize">
                <VisibilityIcon className="w-3 h-3" />
                {post.visibility}
              </span>
              <span>•</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {timeLabel}
              </span>
              {post.is_anonymous && (
                <>
                  <span>•</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">Anonymous votes</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
          {verdict !== 'PENDING' && (
            <span
              className={cn(
                'text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full border',
                verdict === 'APPROVED' && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
                verdict === 'REJECTED' && 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
                verdict === 'DEADLOCKED' && 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
              )}
            >
              {verdict === 'APPROVED' ? '✅ APPROVED' : verdict === 'REJECTED' ? '❌ REJECTED' : '⚖️ DEADLOCKED'}
            </span>
          )}
          <span
            className={cn(
              'text-[10px] font-semibold px-2 py-0.5 rounded-full capitalize',
              CATEGORY_COLORS[post.category]
            )}
          >
            {post.category}
          </span>
        </div>
      </div>

      {/* Question & Description */}
      <div className="px-4 pb-3 space-y-1.5">
        <button
          onClick={() => onOpenDetail(post)}
          className="text-left w-full group"
        >
          <h3 className="text-base sm:text-lg font-bold text-foreground leading-snug group-hover:text-primary transition-colors">
            {post.question}
          </h3>
        </button>
        {post.description && (
          <p className="text-sm text-muted-foreground line-clamp-2">{post.description}</p>
        )}
      </div>

      {/* Primary Product Card (single item) */}
      {(post.product_image_url || post.product_url || post.product_title) &&
        post.poll_type !== 'this_or_that' && (
          <div className="mx-4 mb-3 rounded-xl border border-border/70 bg-muted/30 overflow-hidden flex flex-col sm:flex-row">
            {post.product_image_url && (
              <div className="sm:w-36 h-44 sm:h-auto bg-muted shrink-0 overflow-hidden">
                <img
                  src={post.product_image_url}
                  alt={post.product_title || post.question}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              </div>
            )}
            <div className="p-3 flex-1 flex flex-col justify-between gap-2 min-w-0">
              <div className="space-y-1">
                {post.product_merchant && (
                  <span className="inline-block text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded bg-background border border-border text-muted-foreground">
                    {post.product_merchant}
                  </span>
                )}
                {post.product_title && (
                  <p className="text-sm font-semibold text-foreground line-clamp-2">
                    {post.product_title}
                  </p>
                )}
                {post.product_price && (
                  <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    {post.product_price}
                  </p>
                )}
              </div>
              {post.product_url && (
                <a
                  href={post.product_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline w-fit"
                >
                  View product <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        )}

      {/* Voting Area */}
      <div className="px-4 pb-3 space-y-2.5">
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="font-medium">{POLL_TYPE_LABELS[post.poll_type]}</span>
          <span>
            {post.total_votes} {post.total_votes === 1 ? 'vote' : 'votes'}
          </span>
        </div>

        {/* This or That — Side by Side */}
        {post.poll_type === 'this_or_that' && (
          <div className="grid grid-cols-2 gap-2.5">
            {post.options.slice(0, 2).map((opt) => {
              const pct = post.total_votes > 0 ? Math.round((opt.vote_count / post.total_votes) * 100) : 0;
              const selected = post.my_vote?.option_id === opt.id;
              return (
                <button
                  key={opt.id}
                  disabled={isClosed || voting}
                  onClick={() => handleVoteClick(opt.id)}
                  className={cn(
                    'rounded-xl border p-2.5 text-left transition-all flex flex-col gap-2 relative overflow-hidden',
                    selected
                      ? 'border-primary ring-2 ring-primary/20 bg-primary/5'
                      : 'border-border hover:border-primary/50 bg-background'
                  )}
                >
                  {opt.image_url && (
                    <img
                      src={opt.image_url}
                      alt={opt.label}
                      className="w-full h-28 object-cover rounded-lg bg-muted"
                      loading="lazy"
                    />
                  )}
                  <div className="space-y-0.5 flex-1">
                    <p className="text-xs sm:text-sm font-semibold text-foreground line-clamp-2 flex items-center gap-1">
                      {selected && <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />}
                      {opt.label}
                    </p>
                    {opt.price && (
                      <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        {opt.price}
                      </p>
                    )}
                  </div>
                  {showResults && (
                    <div className="space-y-1">
                      <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-300',
                            selected ? 'bg-primary' : 'bg-emerald-500/70'
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[11px] font-semibold">
                        <span>{pct}%</span>
                        <span className="text-muted-foreground">{opt.vote_count}</span>
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Yes/No or Multiple Choice */}
        {(post.poll_type === 'yes_no' || post.poll_type === 'multiple_choice') && (
          <div className="space-y-2">
            {post.options.map((opt) => {
              const pct = post.total_votes > 0 ? Math.round((opt.vote_count / post.total_votes) * 100) : 0;
              const selected = post.my_vote?.option_id === opt.id;
              return (
                <button
                  key={opt.id}
                  disabled={isClosed || voting}
                  onClick={() => handleVoteClick(opt.id)}
                  className={cn(
                    'w-full relative overflow-hidden rounded-xl border px-3.5 py-2.5 text-left transition-all',
                    selected
                      ? 'border-primary ring-2 ring-primary/20'
                      : 'border-border hover:border-primary/50'
                  )}
                >
                  {showResults && (
                    <div
                      className={cn(
                        'absolute inset-y-0 left-0 transition-all duration-500',
                        selected ? 'bg-primary/15' : 'bg-muted/80'
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  )}
                  <div className="relative flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground flex items-center gap-1.5 min-w-0">
                      {selected && <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {showResults && (
                      <span className="text-xs font-bold text-foreground shrink-0">
                        {pct}% <span className="font-normal text-muted-foreground">({opt.vote_count})</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* 1-5 Star Rating */}
        {post.poll_type === 'rating' && (
          <div className="rounded-xl border border-border bg-muted/20 p-3 flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => {
                const active = (post.my_vote?.rating_value || 0) >= star;
                return (
                  <button
                    key={star}
                    disabled={isClosed || voting}
                    onClick={() => handleVoteClick(null, star)}
                    className="p-1 rounded-lg hover:bg-muted transition"
                    aria-label={`Rate ${star} out of 5`}
                  >
                    <Star
                      className={cn(
                        'w-6 h-6 transition',
                        active ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/50'
                      )}
                    />
                  </button>
                );
              })}
            </div>
            <div className="text-xs font-semibold text-foreground">
              {post.avg_rating != null ? (
                <span>Avg: {Number(post.avg_rating).toFixed(1)} / 5 ({post.total_votes})</span>
              ) : (
                <span className="text-muted-foreground">Tap a star to rate</span>
              )}
            </div>
          </div>
        )}

        {/* Open Opinion */}
        {post.poll_type === 'open_opinion' && (
          <Button
            variant="outline"
            onClick={() => onOpenDetail(post)}
            className="w-full rounded-xl justify-center gap-2 text-sm"
          >
            <MessageSquare className="w-4 h-4 text-primary" />
            Share your opinion or suggest an alternative ({post.total_comments})
          </Button>
        )}
      </div>

      {/* Mandatory Reason Prompt (Wallet, Please Wait mechanic) */}
      {pendingReasonOption && (
        <form
          onSubmit={handleConfirmReasonVote}
          className="mx-4 mb-3 rounded-xl border-2 border-primary/30 bg-primary/5 p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-foreground">
              Why are you voting <span className="text-primary">&quot;{pendingReasonOption.label}&quot;</span>?
            </p>
            <button
              type="button"
              onClick={() => setPendingReasonOption(null)}
              className="text-[11px] text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(/\bno\b|\bskip\b|\breject\b/i.test(pendingReasonOption.label)
              ? QUICK_REASONS_NO
              : QUICK_REASONS_YES
            ).map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => {
                  setReasonText(chip);
                  setReasonError(null);
                }}
                className="text-[11px] px-2.5 py-1 rounded-full bg-background border border-border hover:border-primary text-foreground transition"
              >
                {chip}
              </button>
            ))}
          </div>
          <Input
            placeholder="Write a 1-line honest reason (required)..."
            value={reasonText}
            onChange={(e) => {
              setReasonText(e.target.value);
              if (reasonError) setReasonError(null);
            }}
            className="h-9 text-xs bg-background"
            maxLength={300}
            autoFocus
          />
          {reasonError && <p className="text-[11px] text-destructive font-medium">{reasonError}</p>}
          <Button type="submit" disabled={voting} size="sm" className="w-full rounded-lg text-xs font-bold">
            {voting ? 'Submitting...' : 'Submit Vote & Reason'}
          </Button>
        </form>
      )}

      {/* SI Decision Assistant Toggle & Summary */}
      <div className="px-4 pb-3">
        <button
          onClick={() => setShowSI((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <Sparkles className="w-3.5 h-3.5" />
          {showSI ? 'Hide SI Decision Summary' : 'Ask SI to Summarize Opinions'}
        </button>

        {showSI && siSummary && (
          <div className="mt-2 rounded-xl border border-primary/20 bg-primary/5 p-3 space-y-1.5 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-primary">
              <Sparkles className="w-3.5 h-3.5" />
              <span>SI Decision Assistant</span>
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-background border border-primary/20 text-muted-foreground">
                AI Summary
              </span>
            </div>
            <p className="font-semibold text-foreground">{siSummary.headline}</p>
            <p className="text-muted-foreground">{siSummary.recommendation}</p>
            {siSummary.priceComparison && (
              <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                {siSummary.priceComparison}
              </p>
            )}
            {siSummary.contradictionNote && (
              <p className="text-amber-700 dark:text-amber-400 flex items-start gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                {siSummary.contradictionNote}
              </p>
            )}
            <p className="text-[10px] text-muted-foreground/80 pt-1 border-t border-primary/10">
              {siSummary.disclaimer}
            </p>
          </div>
        )}
      </div>

      {/* Reactions Row */}
      <div className="px-4 pb-2 flex items-center gap-1.5 flex-wrap">
        {DECISION_REACTIONS.map((emoji) => {
          const summary = post.reactions.find((r) => r.emoji === emoji);
          const count = summary?.count || 0;
          const reacted = Boolean(summary?.reactedByMe);
          return (
            <button
              key={emoji}
              onClick={() => onReaction(post.id, emoji, reacted)}
              className={cn(
                'inline-flex items-center gap-1 px-2 py-1 rounded-full text-xs border transition',
                reacted
                  ? 'bg-primary/10 border-primary/40 text-primary font-semibold'
                  : 'bg-muted/40 border-border/50 text-muted-foreground hover:bg-muted'
              )}
            >
              <span>{emoji}</span>
              {count > 0 && <span>{count}</span>}
            </button>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="px-4 py-2.5 border-t border-border/60 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-1 sm:gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onOpenDetail(post)}
            className="h-8 px-2.5 rounded-lg gap-1.5 text-xs"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{post.total_comments}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onShare(post)}
            className="h-8 px-2.5 rounded-lg gap-1.5 text-xs"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Share</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onSave(post.id, post.saved_by_me)}
            className={cn('h-8 px-2.5 rounded-lg gap-1.5 text-xs', post.saved_by_me && 'text-primary')}
          >
            <Bookmark className={cn('w-3.5 h-3.5', post.saved_by_me && 'fill-current')} />
            <span className="hidden sm:inline">{post.saved_by_me ? 'Saved' : 'Save'}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onFollow(post.id, post.followed_by_me)}
            className={cn('h-8 px-2.5 rounded-lg gap-1.5 text-xs', post.followed_by_me && 'text-primary')}
          >
            {post.followed_by_me ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{post.followed_by_me ? 'Following' : 'Follow'}</span>
          </Button>
        </div>

        {isAuthor && !isClosed && onClosePoll && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onClosePoll(post.id)}
            className="h-7 px-2.5 text-[11px] rounded-lg"
          >
            Close Poll
          </Button>
        )}
      </div>
    </article>
  );
};
