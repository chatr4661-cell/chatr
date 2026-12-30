/**
 * CHATR DECIDE — "Wallet, Please Wait" Verdict & Impulse-Savings Helpers
 *
 * STRICT TRUTH INVARIANT:
 * - Zero fabricated savings, votes, or verdicts.
 * - Verdicts remain 'PENDING' until at least `threshold` (default 5) real votes exist.
 */

import type { DecisionPost } from './types';

export type DecisionVerdict = 'APPROVED' | 'REJECTED' | 'DEADLOCKED' | 'PENDING';

export const VERDICT_VOTE_THRESHOLD = 5;

export function parseInrPrice(raw?: string | null): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/[^0-9.]/g, '').replace(/^\.+/, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function computeDecisionVerdict(
  post: DecisionPost,
  threshold = VERDICT_VOTE_THRESHOLD
): DecisionVerdict {
  if (post.poll_type !== 'yes_no') return 'PENDING';
  if ((post.total_votes || 0) < threshold) return 'PENDING';

  const yesOpt = post.options.find((o) => /\byes\b|\bbuy\b|\bapprove\b/i.test(o.label)) || post.options[0];
  const noOpt = post.options.find((o) => /\bno\b|\bskip\b|\breject\b/i.test(o.label)) || post.options[1];

  if (!yesOpt || !noOpt) return 'PENDING';

  const yesVotes = yesOpt.vote_count || 0;
  const noVotes = noOpt.vote_count || 0;

  if (yesVotes === noVotes) return 'DEADLOCKED';
  return yesVotes > noVotes ? 'APPROVED' : 'REJECTED';
}

export function computeTotalSavedInr(posts: DecisionPost[]): number {
  let total = 0;
  for (const post of posts) {
    if (computeDecisionVerdict(post) === 'REJECTED') {
      const price = parseInrPrice(post.product_price);
      if (price !== null) total += price;
    }
  }
  return total;
}

export function buildViralVerdictShareText(post: DecisionPost, shareUrl: string): string {
  const verdict = computeDecisionVerdict(post);
  const price = parseInrPrice(post.product_price);
  const priceLabel = price ? ` (${formatInr(price)})` : '';

  if (verdict === 'REJECTED') {
    return price
      ? `The CHATR Plaza REJECTED my ${formatInr(price)} buy "${post.question}" — saved me ${formatInr(price)}!\nPut your cart on trial before you pay:\n${shareUrl}`
      : `The CHATR Plaza REJECTED "${post.question}"! Help or put your own cart on trial:\n${shareUrl}`;
  }
  if (verdict === 'APPROVED') {
    return `The CHATR Plaza APPROVED "${post.question}"${priceLabel}!\nVote or put your next purchase on trial:\n${shareUrl}`;
  }
  if (verdict === 'DEADLOCKED') {
    return `The CHATR Plaza is DEADLOCKED on "${post.question}"${priceLabel}!\nBreak the tie with your honest reason:\n${shareUrl}`;
  }
  return `Wait before I pay! Help the CHATR Plaza vote on "${post.question}"${priceLabel} (reason required):\n${shareUrl}`;
}

export const QUICK_REASONS_YES = [
  'Great value for money',
  'Practical & useful daily',
  'Quality looks worth the price',
  'You will actually use this',
] as const;

export const QUICK_REASONS_NO = [
  'Wait for a bigger sale',
  'Impulse buy — sleep on it',
  'Cheaper alternatives exist',
  'Not worth the listed price',
] as const;
