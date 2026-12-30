/**
 * CHATR DECIDE — SI (AI Decision Assistant)
 *
 * STRICT TRUTH INVARIANT:
 * - Never fabricates votes, reviews, ratings, or product specifications.
 * - Clearly distinguishes actual community feedback from AI-generated recommendation.
 * - Summarizes only real vote counts, option metadata, and user comments present on the post.
 */

import type { DecisionComment, DecisionPost, SIDecisionSummary } from './types';

const POSITIVE_WORDS = ['buy', 'yes', 'great', 'good', 'love', 'worth', 'nice', 'awesome', 'best', 'clean', 'classic', 'stylish', 'recommend', 'go for'];
const OBJECTION_WORDS = ['skip', 'no', 'expensive', 'overpriced', 'pricey', 'size', 'tight', 'small', 'large', 'cheap', 'quality', 'return', 'wait', 'avoid', 'color', 'colour', 'bad'];
export const MIN_CONSENSUS_VOTES = 5;

function parseNumericPrice(price?: string | null): number | null {
  if (!price) return null;
  const cleaned = price.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function generateSIDecisionSummary(
  post: DecisionPost,
  comments: DecisionComment[] = []
): SIDecisionSummary {
  const flatComments: DecisionComment[] = [];
  for (const c of comments) {
    flatComments.push(c);
    if (c.replies?.length) {
      flatComments.push(...c.replies);
    }
  }

  const totalVotes = post.total_votes || 0;
  const sortedOptions = [...(post.options || [])].sort((a, b) => b.vote_count - a.vote_count);
  const topOption = sortedOptions[0] || null;
  const secondOption = sortedOptions[1] || null;

  const topChoicePercent =
    topOption && totalVotes > 0 ? Math.round((topOption.vote_count / totalVotes) * 100) : null;

  const keyReasons: string[] = [];
  const commonObjections: string[] = [];

  for (const c of flatComments) {
    const lower = c.body.toLowerCase();
    const snippet = c.body.trim().slice(0, 120);
    if (POSITIVE_WORDS.some((w) => lower.includes(w)) && keyReasons.length < 3) {
      keyReasons.push(snippet);
    }
    if (OBJECTION_WORDS.some((w) => lower.includes(w)) && commonObjections.length < 3) {
      commonObjections.push(snippet);
    }
  }

  // Price comparison across options if numeric prices exist
  let priceComparison: string | null = null;
  const pricedOptions = (post.options || [])
    .map((o) => ({ label: o.label, priceText: o.price, value: parseNumericPrice(o.price) }))
    .filter((o) => o.value !== null) as Array<{ label: string; priceText?: string | null; value: number }>;

  if (pricedOptions.length >= 2) {
    pricedOptions.sort((a, b) => a.value - b.value);
    const cheapest = pricedOptions[0];
    const priciest = pricedOptions[pricedOptions.length - 1];
    const diff = priciest.value - cheapest.value;
    if (diff > 0) {
      priceComparison = `"${cheapest.label}" (${cheapest.priceText}) is more affordable than "${priciest.label}" (${priciest.priceText}) by roughly ${diff.toLocaleString('en-IN')}.`;
    } else {
      priceComparison = `Both priced options are at the same listed price (${cheapest.priceText}).`;
    }
  }

  // Detect contradictory / split feedback
  let contradictionNote: string | null = null;
  if (topOption && secondOption && totalVotes >= 2) {
    const diff = topOption.vote_count - secondOption.vote_count;
    const gapPct = Math.round((diff / totalVotes) * 100);
    if (gapPct <= 15) {
      contradictionNote = `Community is closely split between "${topOption.label}" (${topOption.vote_count} votes) and "${secondOption.label}" (${secondOption.vote_count} votes).`;
    }
  } else if (keyReasons.length > 0 && commonObjections.length > 0) {
    contradictionNote = 'Respondents share mixed views — weigh the positive feedback against the objections below.';
  }

  // Headline & recommendation strictly from actual data
  let headline = '';
  let recommendation = '';

  if (totalVotes === 0 && flatComments.length === 0) {
    headline = 'Waiting for community responses';
    recommendation =
      'No votes or comments have been recorded yet. Share this decision with friends or a CHATR group to gather real opinions.';
  } else if (post.poll_type !== 'open_opinion' && totalVotes > 0 && totalVotes < MIN_CONSENSUS_VOTES) {
    headline = `Too early for consensus (${totalVotes}/${MIN_CONSENSUS_VOTES} votes so far)`;
    recommendation = `Only ${totalVotes} ${totalVotes === 1 ? 'vote has' : 'votes have'} been recorded so far. SI will not declare a consensus until at least ${MIN_CONSENSUS_VOTES} people vote.`;
  } else if (post.poll_type === 'rating' && post.avg_rating != null) {
    headline = `Rated ${Number(post.avg_rating).toFixed(1)} / 5 across ${totalVotes} ${totalVotes === 1 ? 'vote' : 'votes'}`;
    if (post.avg_rating >= 4) {
      recommendation = `Strong community approval (${Number(post.avg_rating).toFixed(1)}/5). Based on actual ratings, most respondents view this favorably.`;
    } else if (post.avg_rating >= 3) {
      recommendation = `Moderate rating (${Number(post.avg_rating).toFixed(1)}/5). Review the comments for specific trade-offs before deciding.`;
    } else {
      recommendation = `Below-average community rating (${Number(post.avg_rating).toFixed(1)}/5). Consider checking alternative options suggested in comments.`;
    }
  } else if (post.poll_type === 'open_opinion') {
    headline = `${flatComments.length} ${flatComments.length === 1 ? 'opinion' : 'opinions'} shared so far`;
    recommendation =
      flatComments.length > 0
        ? `Review the ${flatComments.length} community response${flatComments.length === 1 ? '' : 's'} below to compare trade-offs.`
        : 'Invite friends to comment with their honest take.';
  } else if (topOption && topChoicePercent !== null) {
    headline = `${topChoicePercent}% of respondents chose "${topOption.label}"`;
    if (contradictionNote) {
      recommendation = `"${topOption.label}" currently leads by a narrow margin (${topOption.vote_count}/${totalVotes} votes). Gather a few more votes or check comments before finalizing.`;
    } else if (topChoicePercent >= 65) {
      recommendation = `Clear community consensus favors "${topOption.label}" (${topChoicePercent}% of ${totalVotes} ${totalVotes === 1 ? 'vote' : 'votes'}).`;
    } else {
      recommendation = `"${topOption.label}" is the leading choice at ${topChoicePercent}% (${topOption.vote_count}/${totalVotes} votes).`;
    }
  } else {
    headline = `${totalVotes} ${totalVotes === 1 ? 'vote' : 'votes'} and ${flatComments.length} ${flatComments.length === 1 ? 'comment' : 'comments'}`;
    recommendation = 'Compare the live community votes and comment feedback below.';
  }

  return {
    headline,
    topChoiceLabel: topOption?.label ?? null,
    topChoicePercent,
    totalRespondents: totalVotes,
    keyReasons,
    commonObjections,
    priceComparison,
    contradictionNote,
    recommendation,
    generatedAt: new Date().toISOString(),
    dataGrounded: true,
    disclaimer:
      'SI summary is generated strictly from actual CHATR votes and comments on this post. Community votes and AI recommendations are shown separately.',
  };
}
