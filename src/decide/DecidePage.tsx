import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  Flame,
  Plus,
  Search,
  Sparkles,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import type {
  ContributorStats,
  DecisionComment,
  DecisionEmoji,
  DecisionFeedTab,
  DecisionPost,
} from './types';
import {
  closeDecisionPost,
  fetchContributorStats,
  fetchDecisionComments,
  fetchDecisionFeed,
  fetchDecisionPostById,
  getCurrentUserId,
  postDecisionComment,
  subscribeToDecisionRealtime,
  submitDecisionVote,
  toggleDecisionFollow,
  toggleDecisionReaction,
  toggleDecisionSave,
} from './decideService';
import { computeTotalSavedInr, formatInr } from './verdict';
import { DecisionCard } from './components/DecisionCard';
import { CreateDecisionModal } from './components/CreateDecisionModal';
import { DecisionDetailModal } from './components/DecisionDetailModal';
import { ShareDecisionModal } from './components/ShareDecisionModal';

const FEED_TABS: Array<{ id: DecisionFeedTab; label: string }> = [
  { id: 'for_you', label: 'For You' },
  { id: 'friends', label: 'Friends' },
  { id: 'trending', label: 'Trending' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'lifestyle', label: 'Lifestyle' },
  { id: 'technology', label: 'Technology' },
  { id: 'career', label: 'Career' },
];

export const DecidePage: React.FC = () => {
  const navigate = useNavigate();
  const { postId } = useParams<{ postId?: string }>();

  const [activeTab, setActiveTab] = useState<DecisionFeedTab>('for_you');
  const [searchQuery, setSearchQuery] = useState('');
  const [posts, setPosts] = useState<DecisionPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationPending, setMigrationPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [stats, setStats] = useState<ContributorStats | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedPost, setSelectedPost] = useState<DecisionPost | null>(null);
  const [selectedComments, setSelectedComments] = useState<DecisionComment[]>([]);
  const [sharePost, setSharePost] = useState<DecisionPost | null>(null);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await fetchDecisionFeed(activeTab, searchQuery);
    setPosts(result.posts);
    setMigrationPending(result.migrationPending);
    if (result.error && !result.migrationPending) {
      setError(result.error);
    }
    setLoading(false);
  }, [activeTab, searchQuery]);

  useEffect(() => {
    getCurrentUserId().then((uid) => {
      setCurrentUserId(uid);
      if (uid) fetchContributorStats(uid).then(setStats);
    });
  }, []);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  // Realtime sync
  useEffect(() => {
    const unsubscribe = subscribeToDecisionRealtime(() => {
      loadFeed();
    });
    return unsubscribe;
  }, [loadFeed]);

  // Deep link /decide/:postId
  useEffect(() => {
    if (!postId) return;
    fetchDecisionPostById(postId).then((res) => {
      if (res.post) {
        setSelectedPost(res.post);
        setSelectedComments(res.comments);
      }
      if (res.migrationPending) setMigrationPending(true);
    });
  }, [postId]);

  const handleOpenDetail = async (post: DecisionPost) => {
    setSelectedPost(post);
    const comments = await fetchDecisionComments(post.id);
    setSelectedComments(comments);
  };

  const handleVote = async (
    targetPostId: string,
    optionId?: string | null,
    ratingValue?: number | null,
    reason?: string
  ) => {
    if (!currentUserId) {
      toast.error('Please sign in to vote');
      navigate('/auth?next=/decide');
      return;
    }
    try {
      await submitDecisionVote({ postId: targetPostId, optionId, ratingValue });
      if (reason && reason.trim().length > 0) {
        const opted = posts
          .find((p) => p.id === targetPostId)
          ?.options.find((o) => o.id === optionId);
        const prefix = opted ? `[Voted: ${opted.label}] ` : '';
        await postDecisionComment({
          postId: targetPostId,
          body: `${prefix}${reason.trim()}`,
        }).catch(() => {});
      }
      toast.success(reason ? 'Vote & reason posted!' : 'Vote recorded!');
      await loadFeed();
      if (selectedPost?.id === targetPostId) {
        const refreshed = await fetchDecisionPostById(targetPostId);
        if (refreshed.post) setSelectedPost(refreshed.post);
        setSelectedComments(refreshed.comments);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Could not submit vote');
    }
  };

  const totalSavedInr = computeTotalSavedInr(posts);

  const handleReaction = async (
    targetPostId: string,
    emoji: DecisionEmoji,
    currentlyReacted: boolean
  ) => {
    if (!currentUserId) {
      toast.error('Please sign in to react');
      navigate('/auth?next=/decide');
      return;
    }
    try {
      await toggleDecisionReaction(targetPostId, emoji, currentlyReacted);
      await loadFeed();
    } catch (err: any) {
      toast.error(err?.message || 'Could not update reaction');
    }
  };

  const handleSave = async (targetPostId: string, currentlySaved: boolean) => {
    if (!currentUserId) {
      toast.error('Please sign in to save decisions');
      navigate('/auth?next=/decide');
      return;
    }
    try {
      await toggleDecisionSave(targetPostId, currentlySaved);
      toast.success(currentlySaved ? 'Removed from saved' : 'Saved decision');
      await loadFeed();
    } catch (err: any) {
      toast.error(err?.message || 'Could not save decision');
    }
  };

  const handleFollow = async (targetPostId: string, currentlyFollowed: boolean) => {
    if (!currentUserId) {
      toast.error('Please sign in to follow discussions');
      navigate('/auth?next=/decide');
      return;
    }
    try {
      await toggleDecisionFollow(targetPostId, currentlyFollowed);
      toast.success(currentlyFollowed ? 'Unfollowed discussion' : 'Following discussion');
      await loadFeed();
    } catch (err: any) {
      toast.error(err?.message || 'Could not update follow');
    }
  };

  const handleClosePoll = async (targetPostId: string) => {
    try {
      await closeDecisionPost(targetPostId);
      toast.success('Poll closed. Final results remain accessible.');
      await loadFeed();
    } catch (err: any) {
      toast.error(err?.message || 'Could not close poll');
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground pb-24">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-30 bg-background/90 backdrop-blur-lg border-b border-border/70">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => navigate('/')}
              className="rounded-full h-9 w-9 shrink-0"
              aria-label="Back to home"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-primary shrink-0" />
                <span>CHATR DECIDE</span>
              </h1>
              <p className="text-[11px] text-muted-foreground truncate">
                Stop impulse buying. Put your cart on trial.
              </p>
            </div>
          </div>

          <Button
            onClick={() => {
              if (!currentUserId) {
                toast.error('Please sign in to ask for opinions');
                navigate('/auth?next=/decide');
                return;
              }
              setCreateOpen(true);
            }}
            className="rounded-full h-9 px-4 text-xs sm:text-sm font-bold gap-1.5 shadow-sm shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Ask for Opinions</span>
          </Button>
        </div>

        {/* Discovery Tabs */}
        <div className="max-w-4xl mx-auto px-4 pb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {FEED_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition shrink-0',
                activeTab === tab.id
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-4 space-y-4">
        {/* Impulse-Check / Savings Strip (strictly computed from real rejected decisions) */}
        <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 via-card to-primary/10 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs sm:text-sm">
            <span className="font-bold text-foreground">CHATR Plaza</span>
            <span className="text-muted-foreground">
              {' '}
              — Yes/No votes require a quick reason before you pay.
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs font-semibold shrink-0">
            <span className="text-emerald-700 dark:text-emerald-400">
              {totalSavedInr > 0 ? `${formatInr(totalSavedInr)} saved` : '₹0 saved so far'}
            </span>
            <span className="text-muted-foreground">
              • {posts.length} {posts.length === 1 ? 'trial' : 'trials'}
            </span>
          </div>
        </div>

        {/* Search + Gamification Bar */}
        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search products, Myntra links, questions..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-10 rounded-xl"
            />
          </div>
          {stats && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-card border border-border/70 text-xs shrink-0">
              <Award className="h-4 w-4 text-amber-500" />
              <span className="font-bold">{stats.score} pts</span>
              <span className="text-muted-foreground">• {stats.votes_cast} votes</span>
              {stats.badges.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold text-[10px]">
                  {stats.badges[0]}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Migration Pending Notice (transparent, zero fabricated data) */}
        {migrationPending && (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm space-y-1">
              <p className="font-bold text-foreground">
                Database Migration Required (`decision_posts`)
              </p>
              <p className="text-muted-foreground">
                Apply{' '}
                <code className="px-1 py-0.5 rounded bg-background border border-border text-[11px]">
                  supabase/migrations/20261230153000_chatr_decide.sql
                </code>{' '}
                in your Supabase SQL Editor to activate live voting, comments, notifications, and
                real-time results.
              </p>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-center justify-between">
            <span>{error}</span>
            <Button variant="ghost" size="sm" onClick={loadFeed} className="h-7 gap-1">
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </Button>
          </div>
        )}

        {/* Feed Content */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-48 rounded-2xl bg-muted/50 border border-border/50 animate-pulse"
              />
            ))}
          </div>
        ) : posts.length === 0 && !migrationPending ? (
          <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
              <Flame className="h-6 w-6" />
            </div>
            <h2 className="text-base font-bold text-foreground">No decisions here yet</h2>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto">
              Share a Myntra, Amazon, or Flipkart link, upload a photo, and let friends and the
              CHATR community help you decide.
            </p>
            <Button onClick={() => setCreateOpen(true)} className="rounded-full gap-1.5">
              <Plus className="h-4 w-4" /> Ask for Opinions
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {posts.map((post) => (
              <DecisionCard
                key={post.id}
                post={post}
                currentUserId={currentUserId}
                onVote={handleVote}
                onReaction={handleReaction}
                onSave={handleSave}
                onFollow={handleFollow}
                onOpenDetail={handleOpenDetail}
                onShare={setSharePost}
                onClosePoll={handleClosePoll}
              />
            ))}
          </div>
        )}
      </main>

      {/* Modals */}
      <CreateDecisionModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(post) => {
          setPosts((prev) => [post, ...prev]);
          if (currentUserId) fetchContributorStats(currentUserId).then(setStats);
        }}
      />

      <DecisionDetailModal
        post={selectedPost}
        comments={selectedComments}
        onClose={() => {
          setSelectedPost(null);
          if (postId) navigate('/decide', { replace: true });
        }}
        onCommentAdded={async () => {
          if (!selectedPost) return;
          const refreshed = await fetchDecisionPostById(selectedPost.id);
          if (refreshed.post) setSelectedPost(refreshed.post);
          setSelectedComments(refreshed.comments);
          loadFeed();
        }}
        onShare={setSharePost}
      />

      <ShareDecisionModal post={sharePost} onClose={() => setSharePost(null)} />
    </div>
  );
};

export default DecidePage;
