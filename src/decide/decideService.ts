/**
 * CHATR DECIDE — Unified Backend Service
 * Reuses existing Supabase auth, profiles, chat-media storage, notifications,
 * conversations/messages, and Realtime channels.
 */

import { supabase } from '@/integrations/supabase/client';
import type {
  ContributorStats,
  CreateDecisionInput,
  DecisionAuthor,
  DecisionBadge,
  DecisionComment,
  DecisionEmoji,
  DecisionFeedTab,
  DecisionOption,
  DecisionPost,
  DecisionReactionSummary,
} from './types';
import { DECISION_REACTIONS } from './types';

const db = supabase as any;

export interface FetchFeedResult {
  posts: DecisionPost[];
  migrationPending: boolean;
  error?: string;
}

function isMissingTableError(err: any): boolean {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

function buildReactionSummary(
  rows: Array<{ emoji: string; user_id: string }>,
  currentUserId?: string | null
): DecisionReactionSummary[] {
  const counts = new Map<string, number>();
  const mine = new Set<string>();
  for (const r of rows) {
    counts.set(r.emoji, (counts.get(r.emoji) || 0) + 1);
    if (currentUserId && r.user_id === currentUserId) {
      mine.add(r.emoji);
    }
  }
  return DECISION_REACTIONS.map((emoji) => ({
    emoji,
    count: counts.get(emoji) || 0,
    reactedByMe: mine.has(emoji),
  }));
}

export function computeBadgesFromStats(stats: {
  votes_cast: number;
  comments_posted: number;
  posts_created: number;
  helpful_received: number;
  trending_posts?: number;
}): { score: number; badges: DecisionBadge[] } {
  const score =
    stats.votes_cast * 2 +
    stats.comments_posted * 5 +
    stats.helpful_received * 10 +
    stats.posts_created * 4 +
    (stats.trending_posts || 0) * 15;

  const badges: DecisionBadge[] = [];
  if (stats.helpful_received >= 3 || stats.comments_posted >= 5) badges.push('Helpful Opinion');
  if (stats.votes_cast >= 10) badges.push('Most Helpful Voter');
  if ((stats.trending_posts || 0) >= 1) badges.push('Trending Decision');
  if (score >= 20) badges.push('Community Contributor');
  return { score, badges };
}

export async function getCurrentUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getUser();
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

export async function uploadDecisionImage(file: File, userId: string): Promise<string> {
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `decide/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from('chat-media').upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });
  if (error) {
    throw new Error(`Image upload failed: ${error.message}`);
  }
  return supabase.storage.from('chat-media').getPublicUrl(path).data.publicUrl;
}

async function fetchAuthorsMap(userIds: string[]): Promise<Map<string, DecisionAuthor>> {
  const map = new Map<string, DecisionAuthor>();
  const unique = Array.from(new Set(userIds.filter(Boolean)));
  if (unique.length === 0) return map;

  try {
    const { data } = await supabase
      .from('profiles')
      .select('id, full_name, username, avatar_url')
      .in('id', unique);
    for (const p of (data || []) as any[]) {
      map.set(p.id, {
        id: p.id,
        full_name: p.full_name || p.username || 'CHATR Member',
        username: p.username,
        avatar_url: p.avatar_url,
      });
    }
  } catch {
    // Non-blocking profile lookup fallback
  }
  return map;
}

export async function hydratePosts(
  rawPosts: any[],
  currentUserId: string | null
): Promise<DecisionPost[]> {
  if (!rawPosts.length) return [];
  const postIds = rawPosts.map((p) => p.id);

  const [optionsRes, reactionsRes, savesRes, followsRes, myVotesRes, authorsMap] = await Promise.all([
    db
      .from('decision_options')
      .select('*')
      .in('post_id', postIds)
      .order('position', { ascending: true }),
    db.from('decision_reactions').select('post_id, emoji, user_id').in('post_id', postIds),
    currentUserId
      ? db.from('decision_saves').select('post_id').eq('user_id', currentUserId).in('post_id', postIds)
      : Promise.resolve({ data: [] }),
    currentUserId
      ? db.from('decision_follows').select('post_id').eq('user_id', currentUserId).in('post_id', postIds)
      : Promise.resolve({ data: [] }),
    currentUserId
      ? db
          .from('decision_votes')
          .select('post_id, option_id, rating_value')
          .eq('user_id', currentUserId)
          .in('post_id', postIds)
      : Promise.resolve({ data: [] }),
    fetchAuthorsMap(rawPosts.map((p) => p.author_id)),
  ]);

  const optionsByPost = new Map<string, DecisionOption[]>();
  for (const opt of optionsRes.data || []) {
    const arr = optionsByPost.get(opt.post_id) || [];
    arr.push(opt);
    optionsByPost.set(opt.post_id, arr);
  }

  const reactionsByPost = new Map<string, Array<{ emoji: string; user_id: string }>>();
  for (const r of reactionsRes.data || []) {
    const arr = reactionsByPost.get(r.post_id) || [];
    arr.push(r);
    reactionsByPost.set(r.post_id, arr);
  }

  const savedSet = new Set<string>((savesRes.data || []).map((s: any) => s.post_id));
  const followedSet = new Set<string>((followsRes.data || []).map((f: any) => f.post_id));
  const myVoteByPost = new Map<string, { option_id?: string | null; rating_value?: number | null }>();
  for (const v of myVotesRes.data || []) {
    myVoteByPost.set(v.post_id, { option_id: v.option_id, rating_value: v.rating_value });
  }

  return rawPosts.map((p) => {
    const isExpired = p.expires_at && new Date(p.expires_at).getTime() <= Date.now();
    return {
      ...p,
      status: isExpired ? 'closed' : p.status,
      author: authorsMap.get(p.author_id) || {
        id: p.author_id,
        full_name: 'CHATR Member',
      },
      options: optionsByPost.get(p.id) || [],
      my_vote: myVoteByPost.get(p.id) || null,
      reactions: buildReactionSummary(reactionsByPost.get(p.id) || [], currentUserId),
      saved_by_me: savedSet.has(p.id),
      followed_by_me: followedSet.has(p.id),
      source: 'supabase' as const,
    };
  });
}

export async function fetchDecisionFeed(
  tab: DecisionFeedTab,
  searchQuery = '',
  limit = 30
): Promise<FetchFeedResult> {
  const currentUserId = await getCurrentUserId();

  try {
    let query = db.from('decision_posts').select('*').limit(limit);

    if (tab === 'friends') {
      query = query.in('visibility', ['friends', 'public']).order('created_at', { ascending: false });
    } else if (tab === 'trending') {
      query = query
        .eq('visibility', 'public')
        .order('total_votes', { ascending: false })
        .order('total_comments', { ascending: false });
    } else if (['shopping', 'lifestyle', 'technology', 'career'].includes(tab)) {
      query = query
        .eq('visibility', 'public')
        .eq('category', tab)
        .order('created_at', { ascending: false });
    } else {
      query = query.order('created_at', { ascending: false });
    }

    const trimmed = searchQuery.trim();
    if (trimmed) {
      query = query.or(
        `question.ilike.%${trimmed}%,product_title.ilike.%${trimmed}%,product_merchant.ilike.%${trimmed}%`
      );
    }

    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) {
        return { posts: [], migrationPending: true, error: 'CHATR DECIDE database migration has not been applied yet.' };
      }
      return { posts: [], migrationPending: false, error: error.message };
    }

    const posts = await hydratePosts(data || [], currentUserId);
    return { posts, migrationPending: false };
  } catch (err: any) {
    if (isMissingTableError(err)) {
      return { posts: [], migrationPending: true, error: 'CHATR DECIDE database migration has not been applied yet.' };
    }
    return { posts: [], migrationPending: false, error: err?.message || 'Failed to load CHATR DECIDE feed' };
  }
}

export async function fetchDecisionPostById(postId: string): Promise<{
  post: DecisionPost | null;
  comments: DecisionComment[];
  migrationPending: boolean;
  error?: string;
}> {
  const currentUserId = await getCurrentUserId();
  const { data: postRow, error } = await db
    .from('decision_posts')
    .select('*')
    .eq('id', postId)
    .maybeSingle();

  if (error) {
    return {
      post: null,
      comments: [],
      migrationPending: isMissingTableError(error),
      error: error.message,
    };
  }
  if (!postRow) {
    return { post: null, comments: [], migrationPending: false };
  }

  const [hydrated, comments] = await Promise.all([
    hydratePosts([postRow], currentUserId),
    fetchDecisionComments(postId),
  ]);

  return { post: hydrated[0] || null, comments, migrationPending: false };
}

export async function createDecisionPost(input: CreateDecisionInput): Promise<DecisionPost> {
  const userId = await getCurrentUserId();
  if (!userId) {
    throw new Error('Please sign in to ask CHATR for opinions.');
  }

  const expiresAt = new Date(Date.now() + Math.max(1, input.duration_hours) * 3600 * 1000).toISOString();

  const { data: postRow, error: postError } = await db
    .from('decision_posts')
    .insert({
      author_id: userId,
      question: input.question.trim(),
      description: input.description?.trim() || null,
      poll_type: input.poll_type,
      category: input.category,
      visibility: input.visibility,
      group_id: input.group_id || null,
      is_anonymous: input.is_anonymous,
      allow_option_suggestions: input.allow_option_suggestions,
      status: 'open',
      product_url: input.product_url?.trim() || null,
      product_title: input.product_title?.trim() || null,
      product_image_url: input.product_image_url?.trim() || null,
      product_price: input.product_price?.trim() || null,
      product_merchant: input.product_merchant?.trim() || null,
      expires_at: expiresAt,
    })
    .select('*')
    .single();

  if (postError) {
    throw new Error(postError.message);
  }

  const defaultOptions =
    input.poll_type === 'yes_no'
      ? [
          { label: 'YES — Buy it', description: 'Worth getting' },
          { label: 'NO — Skip it', description: 'Save or look for alternatives' },
        ]
      : input.poll_type === 'rating' || input.poll_type === 'open_opinion'
        ? []
        : input.options.filter((o) => o.label.trim().length > 0);

  if (defaultOptions.length > 0) {
    const optionRows = defaultOptions.map((o, idx) => ({
      post_id: postRow.id,
      label: o.label.trim(),
      description: o.description?.trim() || null,
      image_url: o.image_url?.trim() || null,
      product_url: o.product_url?.trim() || null,
      price: o.price?.trim() || null,
      merchant: o.merchant?.trim() || null,
      position: idx,
    }));

    const { error: optError } = await db.from('decision_options').insert(optionRows);
    if (optError) {
      throw new Error(optError.message);
    }
  }

  const [hydrated] = await hydratePosts([postRow], userId);
  return hydrated;
}

export async function submitDecisionVote(params: {
  postId: string;
  optionId?: string | null;
  ratingValue?: number | null;
}): Promise<{ success: boolean; total_votes: number; avg_rating: number | null }> {
  const { data, error } = await db.rpc('submit_decision_vote', {
    p_post_id: params.postId,
    p_option_id: params.optionId ?? null,
    p_rating_value: params.ratingValue ?? null,
  });

  if (error) {
    throw new Error(error.message);
  }

  return {
    success: Boolean(data?.success ?? true),
    total_votes: Number(data?.total_votes ?? 0),
    avg_rating: data?.avg_rating != null ? Number(data.avg_rating) : null,
  };
}

export async function suggestDecisionOption(params: {
  postId: string;
  label: string;
  productUrl?: string;
  price?: string;
}): Promise<DecisionOption> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('Please sign in to suggest an option.');

  const { data, error } = await db
    .from('decision_options')
    .insert({
      post_id: params.postId,
      label: params.label.trim(),
      product_url: params.productUrl?.trim() || null,
      price: params.price?.trim() || null,
      position: 99,
      suggested_by: userId,
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data;
}

export async function fetchDecisionComments(postId: string): Promise<DecisionComment[]> {
  const { data, error } = await db
    .from('decision_comments')
    .select('*')
    .eq('post_id', postId)
    .order('created_at', { ascending: true });

  if (error || !data) return [];

  const authorsMap = await fetchAuthorsMap(data.map((c: any) => c.user_id));
  const byId = new Map<string, DecisionComment>();
  const roots: DecisionComment[] = [];

  for (const row of data) {
    const comment: DecisionComment = {
      ...row,
      author: authorsMap.get(row.user_id) || {
        id: row.user_id,
        full_name: 'CHATR Member',
      },
      replies: [],
    };
    byId.set(comment.id, comment);
  }

  for (const comment of byId.values()) {
    if (comment.parent_id && byId.has(comment.parent_id)) {
      byId.get(comment.parent_id)!.replies!.push(comment);
    } else {
      roots.push(comment);
    }
  }

  return roots;
}

export async function postDecisionComment(params: {
  postId: string;
  body: string;
  parentId?: string | null;
  suggestedUrl?: string;
  suggestedTitle?: string;
  suggestedPrice?: string;
}): Promise<DecisionComment> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('Please sign in to share your opinion.');

  const { data, error } = await db
    .from('decision_comments')
    .insert({
      post_id: params.postId,
      user_id: userId,
      parent_id: params.parentId || null,
      body: params.body.trim(),
      suggested_url: params.suggestedUrl?.trim() || null,
      suggested_title: params.suggestedTitle?.trim() || null,
      suggested_price: params.suggestedPrice?.trim() || null,
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);

  const authorsMap = await fetchAuthorsMap([userId]);
  return {
    ...data,
    author: authorsMap.get(userId) || { id: userId, full_name: 'You' },
    replies: [],
  };
}

export async function toggleDecisionReaction(postId: string, emoji: DecisionEmoji, currentlyReacted: boolean) {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('Please sign in to react.');

  if (currentlyReacted) {
    await db
      .from('decision_reactions')
      .delete()
      .eq('post_id', postId)
      .eq('user_id', userId)
      .eq('emoji', emoji);
  } else {
    await db.from('decision_reactions').insert({
      post_id: postId,
      user_id: userId,
      emoji,
    });
  }
}

export async function toggleDecisionSave(postId: string, currentlySaved: boolean) {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('Please sign in to save decisions.');

  if (currentlySaved) {
    await db.from('decision_saves').delete().eq('post_id', postId).eq('user_id', userId);
  } else {
    await db.from('decision_saves').insert({ post_id: postId, user_id: userId });
  }
}

export async function toggleDecisionFollow(postId: string, currentlyFollowed: boolean) {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('Please sign in to follow discussions.');

  if (currentlyFollowed) {
    await db.from('decision_follows').delete().eq('post_id', postId).eq('user_id', userId);
  } else {
    await db.from('decision_follows').insert({ post_id: postId, user_id: userId });
  }
}

export async function closeDecisionPost(postId: string) {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('Please sign in.');

  const { error } = await db
    .from('decision_posts')
    .update({ status: 'closed', closed_at: new Date().toISOString() })
    .eq('id', postId)
    .eq('author_id', userId);

  if (error) throw new Error(error.message);
}

export async function fetchUserConversationsForShare(): Promise<
  Array<{ id: string; title: string; is_group: boolean }>
> {
  const userId = await getCurrentUserId();
  if (!userId) return [];

  try {
    const { data } = await supabase
      .from('conversation_participants')
      .select('conversation_id, conversations!inner(id, is_group, group_name)')
      .eq('user_id', userId)
      .limit(20);

    return ((data || []) as any[]).map((row) => ({
      id: row.conversations.id,
      title: row.conversations.is_group
        ? row.conversations.group_name || 'Group Chat'
        : 'Direct Conversation',
      is_group: Boolean(row.conversations.is_group),
    }));
  } catch {
    return [];
  }
}

export async function shareDecisionToConversation(conversationId: string, post: DecisionPost) {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('Please sign in to share in chat.');

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://chatr.chat';
  const shareUrl = `${origin}/decide/${post.id}`;
  const content = `🤔 CHATR DECIDE — Help me decide!\n"${post.question}"${
    post.product_price ? `\nPrice: ${post.product_price}` : ''
  }\nVote & share your opinion: ${shareUrl}`;

  const { error } = await (supabase.from('messages') as any).insert({
    conversation_id: conversationId,
    sender_id: userId,
    content,
    message_type: 'text',
  });

  if (error) throw new Error(error.message);
}

export async function fetchContributorStats(userId?: string | null): Promise<ContributorStats | null> {
  const targetId = userId ?? (await getCurrentUserId());
  if (!targetId) return null;

  try {
    const [votesRes, commentsRes, postsRes] = await Promise.all([
      db.from('decision_votes').select('id', { count: 'exact', head: true }).eq('user_id', targetId),
      db.from('decision_comments').select('id', { count: 'exact', head: true }).eq('user_id', targetId),
      db.from('decision_posts').select('id, total_votes', { count: 'exact' }).eq('author_id', targetId),
    ]);

    const votes_cast = votesRes.count || 0;
    const comments_posted = commentsRes.count || 0;
    const posts_created = postsRes.count || 0;
    const trending_posts = (postsRes.data || []).filter((p: any) => (p.total_votes || 0) >= 10).length;
    const { score, badges } = computeBadgesFromStats({
      votes_cast,
      comments_posted,
      posts_created,
      helpful_received: 0,
      trending_posts,
    });

    return {
      user_id: targetId,
      votes_cast,
      comments_posted,
      posts_created,
      helpful_received: 0,
      score,
      badges,
    };
  } catch {
    return null;
  }
}

export function subscribeToDecisionRealtime(onChange: () => void): () => void {
  const channel = supabase
    .channel('chatr_decide_live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'decision_posts' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'decision_options' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'decision_comments' }, onChange)
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}
