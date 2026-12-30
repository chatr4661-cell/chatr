/**
 * CHATR DECIDE — Domain Types
 * Tagline: Don't decide alone. Ask CHATR.
 */

export type DecisionPollType =
  | 'yes_no'
  | 'multiple_choice'
  | 'rating'
  | 'open_opinion'
  | 'this_or_that';

export type DecisionCategory =
  | 'shopping'
  | 'lifestyle'
  | 'technology'
  | 'career'
  | 'other';

export type DecisionVisibility = 'public' | 'friends' | 'group';

export type DecisionStatus = 'open' | 'closed';

export type DecisionFeedTab =
  | 'for_you'
  | 'friends'
  | 'trending'
  | 'shopping'
  | 'lifestyle'
  | 'technology'
  | 'career';

export const DECISION_REACTIONS = ['👍', '🔥', '🤔', '💡', '❤️', '👀'] as const;
export type DecisionEmoji = (typeof DECISION_REACTIONS)[number];

export interface DecisionAuthor {
  id: string;
  full_name: string;
  username?: string | null;
  avatar_url?: string | null;
  contributor_score?: number;
  badge?: DecisionBadge | null;
}

export type DecisionBadge =
  | 'Helpful Opinion'
  | 'Most Helpful Voter'
  | 'Trending Decision'
  | 'Community Contributor';

export interface DecisionOption {
  id: string;
  post_id: string;
  label: string;
  description?: string | null;
  image_url?: string | null;
  product_url?: string | null;
  price?: string | null;
  merchant?: string | null;
  position: number;
  vote_count: number;
  suggested_by?: string | null;
  created_at?: string;
}

export interface DecisionComment {
  id: string;
  post_id: string;
  user_id: string;
  parent_id?: string | null;
  body: string;
  suggested_url?: string | null;
  suggested_title?: string | null;
  suggested_price?: string | null;
  helpful_count: number;
  created_at: string;
  author?: DecisionAuthor;
  replies?: DecisionComment[];
}

export interface DecisionReactionSummary {
  emoji: DecisionEmoji;
  count: number;
  reactedByMe: boolean;
}

export interface DecisionPost {
  id: string;
  author_id: string;
  author?: DecisionAuthor;
  question: string;
  description?: string | null;
  poll_type: DecisionPollType;
  category: DecisionCategory;
  visibility: DecisionVisibility;
  group_id?: string | null;
  is_anonymous: boolean;
  allow_option_suggestions: boolean;
  status: DecisionStatus;
  product_url?: string | null;
  product_title?: string | null;
  product_image_url?: string | null;
  product_price?: string | null;
  product_merchant?: string | null;
  total_votes: number;
  total_comments: number;
  total_reactions: number;
  total_saves: number;
  avg_rating?: number | null;
  expires_at: string;
  closed_at?: string | null;
  created_at: string;
  updated_at?: string;
  options: DecisionOption[];
  my_vote?: {
    option_id?: string | null;
    rating_value?: number | null;
  } | null;
  reactions: DecisionReactionSummary[];
  saved_by_me: boolean;
  followed_by_me: boolean;
  comments_preview?: DecisionComment[];
  source?: 'supabase' | 'local_draft';
}

export interface ExtractedProduct {
  url: string;
  title?: string;
  image_url?: string;
  price?: string;
  merchant: string;
  extracted: boolean;
}

export interface SIDecisionSummary {
  headline: string;
  topChoiceLabel: string | null;
  topChoicePercent: number | null;
  totalRespondents: number;
  keyReasons: string[];
  commonObjections: string[];
  priceComparison: string | null;
  contradictionNote: string | null;
  recommendation: string;
  generatedAt: string;
  dataGrounded: true;
  disclaimer: string;
}

export interface CreateDecisionInput {
  question: string;
  description?: string;
  poll_type: DecisionPollType;
  category: DecisionCategory;
  visibility: DecisionVisibility;
  group_id?: string | null;
  is_anonymous: boolean;
  allow_option_suggestions: boolean;
  duration_hours: number;
  product_url?: string;
  product_title?: string;
  product_image_url?: string;
  product_price?: string;
  product_merchant?: string;
  options: Array<{
    label: string;
    description?: string;
    image_url?: string;
    product_url?: string;
    price?: string;
    merchant?: string;
  }>;
}

export interface ContributorStats {
  user_id: string;
  votes_cast: number;
  comments_posted: number;
  posts_created: number;
  helpful_received: number;
  score: number;
  badges: DecisionBadge[];
}
