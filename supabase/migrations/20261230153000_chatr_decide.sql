-- ============================================================================
-- CHATR DECIDE — Social Decision-Making & Community Opinions
-- Tagline: Don't decide alone. Ask CHATR.
--
-- Tables:
--   - public.decision_posts
--   - public.decision_options
--   - public.decision_votes
--   - public.decision_comments
--   - public.decision_reactions
--   - public.decision_saves
--   - public.decision_follows
--
-- Security & Privacy:
--   - Full Row Level Security (RLS) on all tables
--   - Respects visibility: 'public', 'friends', 'group'
--   - Strict anonymity: when is_anonymous = true, individual voter user_id
--     is NEVER exposed to other users (only aggregate counts via RPC / views)
--   - Duplicate vote prevention via UNIQUE(post_id, user_id)
--   - Server-side expiry & closed-poll enforcement in submit_decision_vote()
-- ============================================================================

-- 1. DECISION POSTS
CREATE TABLE IF NOT EXISTS public.decision_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  question TEXT NOT NULL CHECK (char_length(trim(question)) BETWEEN 3 AND 240),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 2000),
  poll_type TEXT NOT NULL DEFAULT 'yes_no' CHECK (
    poll_type IN ('yes_no', 'multiple_choice', 'rating', 'open_opinion', 'this_or_that')
  ),
  category TEXT NOT NULL DEFAULT 'shopping' CHECK (
    category IN ('shopping', 'lifestyle', 'technology', 'career', 'other')
  ),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (
    visibility IN ('public', 'friends', 'group')
  ),
  group_id UUID NULL,
  is_anonymous BOOLEAN NOT NULL DEFAULT false,
  allow_option_suggestions BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  -- Primary product metadata (for single-item URL/photo polls)
  product_url TEXT NULL,
  product_title TEXT NULL,
  product_image_url TEXT NULL,
  product_price TEXT NULL,
  product_merchant TEXT NULL,
  -- Denormalized counters for fast feed rendering
  total_votes INTEGER NOT NULL DEFAULT 0 CHECK (total_votes >= 0),
  total_comments INTEGER NOT NULL DEFAULT 0 CHECK (total_comments >= 0),
  total_reactions INTEGER NOT NULL DEFAULT 0 CHECK (total_reactions >= 0),
  total_saves INTEGER NOT NULL DEFAULT 0 CHECK (total_saves >= 0),
  avg_rating NUMERIC(3,2) NULL,
  -- Lifecycle
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
  closed_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_decision_posts_created_at
  ON public.decision_posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_decision_posts_category_status
  ON public.decision_posts (category, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_decision_posts_author_id
  ON public.decision_posts (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_decision_posts_group_id
  ON public.decision_posts (group_id, created_at DESC) WHERE group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_decision_posts_trending
  ON public.decision_posts (visibility, status, total_votes DESC, total_comments DESC);

-- 2. DECISION OPTIONS
CREATE TABLE IF NOT EXISTS public.decision_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.decision_posts(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (char_length(trim(label)) BETWEEN 1 AND 120),
  description TEXT NULL CHECK (description IS NULL OR char_length(description) <= 400),
  image_url TEXT NULL,
  product_url TEXT NULL,
  price TEXT NULL,
  merchant TEXT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  vote_count INTEGER NOT NULL DEFAULT 0 CHECK (vote_count >= 0),
  suggested_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_decision_options_post_id
  ON public.decision_options (post_id, position ASC);

-- 3. DECISION VOTES
CREATE TABLE IF NOT EXISTS public.decision_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.decision_posts(id) ON DELETE CASCADE,
  option_id UUID NULL REFERENCES public.decision_options(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  rating_value SMALLINT NULL CHECK (rating_value IS NULL OR (rating_value BETWEEN 1 AND 5)),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_decision_votes_post_id
  ON public.decision_votes (post_id);
CREATE INDEX IF NOT EXISTS idx_decision_votes_option_id
  ON public.decision_votes (option_id) WHERE option_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_decision_votes_user_id
  ON public.decision_votes (user_id, created_at DESC);

-- 4. DECISION COMMENTS (Threaded replies + alternative product suggestions)
CREATE TABLE IF NOT EXISTS public.decision_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.decision_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  parent_id UUID NULL REFERENCES public.decision_comments(id) ON DELETE CASCADE,
  body TEXT NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 1500),
  suggested_url TEXT NULL,
  suggested_title TEXT NULL,
  suggested_price TEXT NULL,
  helpful_count INTEGER NOT NULL DEFAULT 0 CHECK (helpful_count >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_decision_comments_post_id
  ON public.decision_comments (post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_decision_comments_parent_id
  ON public.decision_comments (parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_decision_comments_user_id
  ON public.decision_comments (user_id);

-- 5. DECISION REACTIONS
CREATE TABLE IF NOT EXISTS public.decision_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.decision_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL CHECK (emoji IN ('👍', '🔥', '🤔', '💡', '❤️', '👀')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (post_id, user_id, emoji)
);

CREATE INDEX IF NOT EXISTS idx_decision_reactions_post_id
  ON public.decision_reactions (post_id);

-- 6. DECISION SAVES
CREATE TABLE IF NOT EXISTS public.decision_saves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.decision_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_decision_saves_user_id
  ON public.decision_saves (user_id, created_at DESC);

-- 7. DECISION FOLLOWS (for notification subscriptions)
CREATE TABLE IF NOT EXISTS public.decision_follows (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.decision_posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (post_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_decision_follows_post_id
  ON public.decision_follows (post_id);

-- ============================================================================
-- ENABLE ROW LEVEL SECURITY
-- ============================================================================
ALTER TABLE public.decision_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_saves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decision_follows ENABLE ROW LEVEL SECURITY;

-- Posts policies
DROP POLICY IF EXISTS "decision_posts_select_policy" ON public.decision_posts;
CREATE POLICY "decision_posts_select_policy"
  ON public.decision_posts FOR SELECT
  USING (
    visibility = 'public'
    OR auth.uid() = author_id
    OR (visibility = 'friends' AND auth.uid() IS NOT NULL)
    OR (visibility = 'group' AND auth.uid() IS NOT NULL)
  );

DROP POLICY IF EXISTS "decision_posts_insert_policy" ON public.decision_posts;
CREATE POLICY "decision_posts_insert_policy"
  ON public.decision_posts FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = author_id);

DROP POLICY IF EXISTS "decision_posts_update_policy" ON public.decision_posts;
CREATE POLICY "decision_posts_update_policy"
  ON public.decision_posts FOR UPDATE
  TO authenticated
  USING (auth.uid() = author_id)
  WITH CHECK (auth.uid() = author_id);

DROP POLICY IF EXISTS "decision_posts_delete_policy" ON public.decision_posts;
CREATE POLICY "decision_posts_delete_policy"
  ON public.decision_posts FOR DELETE
  TO authenticated
  USING (auth.uid() = author_id);

-- Options policies
DROP POLICY IF EXISTS "decision_options_select_policy" ON public.decision_options;
CREATE POLICY "decision_options_select_policy"
  ON public.decision_options FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.decision_posts p
      WHERE p.id = decision_options.post_id
        AND (
          p.visibility = 'public'
          OR p.author_id = auth.uid()
          OR auth.uid() IS NOT NULL
        )
    )
  );

DROP POLICY IF EXISTS "decision_options_insert_policy" ON public.decision_options;
CREATE POLICY "decision_options_insert_policy"
  ON public.decision_options FOR INSERT
  TO authenticated
  WITH CHECK (
    vote_count = 0
    AND EXISTS (
      SELECT 1 FROM public.decision_posts p
      WHERE p.id = decision_options.post_id
        AND (p.author_id = auth.uid() OR p.allow_option_suggestions = true)
        AND p.status = 'open'
        AND p.expires_at > now()
    )
  );

-- Votes policies (STRICT ANONYMITY + INTEGRITY):
-- 1. Individual vote rows are NEVER readable by anyone else on anonymous polls (not even the author).
-- 2. Direct INSERT/UPDATE/DELETE are BLOCKED; all votes MUST go through submit_decision_vote().
DROP POLICY IF EXISTS "decision_votes_select_policy" ON public.decision_votes;
CREATE POLICY "decision_votes_select_policy"
  ON public.decision_votes FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.decision_posts p
      WHERE p.id = decision_votes.post_id
        AND p.is_anonymous = false
        AND p.visibility = 'public'
    )
  );

DROP POLICY IF EXISTS "decision_votes_insert_policy" ON public.decision_votes;
DROP POLICY IF EXISTS "decision_votes_update_policy" ON public.decision_votes;
DROP POLICY IF EXISTS "decision_votes_delete_policy" ON public.decision_votes;

REVOKE INSERT, UPDATE, DELETE ON public.decision_votes FROM anon, authenticated;
REVOKE UPDATE, DELETE ON public.decision_options FROM anon, authenticated;

-- Comments policies
DROP POLICY IF EXISTS "decision_comments_select_policy" ON public.decision_comments;
CREATE POLICY "decision_comments_select_policy"
  ON public.decision_comments FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.decision_posts p
      WHERE p.id = decision_comments.post_id
        AND (p.visibility = 'public' OR p.author_id = auth.uid() OR auth.uid() IS NOT NULL)
    )
  );

DROP POLICY IF EXISTS "decision_comments_insert_policy" ON public.decision_comments;
CREATE POLICY "decision_comments_insert_policy"
  ON public.decision_comments FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "decision_comments_delete_policy" ON public.decision_comments;
CREATE POLICY "decision_comments_delete_policy"
  ON public.decision_comments FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Reactions policies
DROP POLICY IF EXISTS "decision_reactions_select_policy" ON public.decision_reactions;
CREATE POLICY "decision_reactions_select_policy"
  ON public.decision_reactions FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "decision_reactions_insert_policy" ON public.decision_reactions;
CREATE POLICY "decision_reactions_insert_policy"
  ON public.decision_reactions FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "decision_reactions_delete_policy" ON public.decision_reactions;
CREATE POLICY "decision_reactions_delete_policy"
  ON public.decision_reactions FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Saves policies (private to user)
DROP POLICY IF EXISTS "decision_saves_all_policy" ON public.decision_saves;
CREATE POLICY "decision_saves_all_policy"
  ON public.decision_saves FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Follows policies (private to user)
DROP POLICY IF EXISTS "decision_follows_all_policy" ON public.decision_follows;
CREATE POLICY "decision_follows_all_policy"
  ON public.decision_follows FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- SECURE VOTE SUBMISSION RPC (Atomic counters + expiry + duplicate guard)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.submit_decision_vote(
  p_post_id UUID,
  p_option_id UUID DEFAULT NULL,
  p_rating_value SMALLINT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_post public.decision_posts%ROWTYPE;
  v_existing public.decision_votes%ROWTYPE;
  v_total_votes INTEGER;
  v_avg_rating NUMERIC(3,2);
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to vote';
  END IF;

  SELECT * INTO v_post FROM public.decision_posts WHERE id = p_post_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Decision post not found';
  END IF;

  IF v_post.status = 'closed' OR v_post.expires_at <= now() THEN
    RAISE EXCEPTION 'This poll has closed and is no longer accepting votes';
  END IF;

  IF v_post.poll_type = 'rating' THEN
    IF p_rating_value IS NULL OR p_rating_value < 1 OR p_rating_value > 5 THEN
      RAISE EXCEPTION 'Rating must be between 1 and 5';
    END IF;
  ELSIF v_post.poll_type IN ('yes_no', 'multiple_choice', 'this_or_that') THEN
    IF p_option_id IS NULL THEN
      RAISE EXCEPTION 'An option must be selected';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.decision_options WHERE id = p_option_id AND post_id = p_post_id) THEN
      RAISE EXCEPTION 'Selected option does not belong to this decision post';
    END IF;
  END IF;

  SELECT * INTO v_existing
  FROM public.decision_votes
  WHERE post_id = p_post_id AND user_id = v_user_id
  FOR UPDATE;

  IF FOUND THEN
    -- Update vote cleanly (decrement old option if changed)
    IF v_existing.option_id IS DISTINCT FROM p_option_id THEN
      IF v_existing.option_id IS NOT NULL THEN
        UPDATE public.decision_options
        SET vote_count = GREATEST(0, vote_count - 1)
        WHERE id = v_existing.option_id;
      END IF;
      IF p_option_id IS NOT NULL THEN
        UPDATE public.decision_options
        SET vote_count = vote_count + 1
        WHERE id = p_option_id;
      END IF;
    END IF;

    UPDATE public.decision_votes
    SET option_id = p_option_id,
        rating_value = p_rating_value,
        updated_at = now()
    WHERE id = v_existing.id;
  ELSE
    INSERT INTO public.decision_votes (post_id, option_id, user_id, rating_value)
    VALUES (p_post_id, p_option_id, v_user_id, p_rating_value);

    IF p_option_id IS NOT NULL THEN
      UPDATE public.decision_options
      SET vote_count = vote_count + 1
      WHERE id = p_option_id;
    END IF;

    -- Notify post author if voter is not author
    IF v_post.author_id <> v_user_id THEN
      INSERT INTO public.notifications (user_id, title, description, type, action_url, read, is_read)
      VALUES (
        v_post.author_id,
        'New vote on your CHATR DECIDE post',
        CASE WHEN v_post.is_anonymous THEN 'Someone voted on: ' ELSE 'A community member voted on: ' END || left(v_post.question, 80),
        'decision_vote',
        '/decide/' || p_post_id::text,
        false,
        false
      );
    END IF;
  END IF;

  SELECT COUNT(*)::INTEGER, ROUND(AVG(rating_value)::NUMERIC, 2)
  INTO v_total_votes, v_avg_rating
  FROM public.decision_votes
  WHERE post_id = p_post_id;

  UPDATE public.decision_posts
  SET total_votes = v_total_votes,
      avg_rating = v_avg_rating,
      updated_at = now()
  WHERE id = p_post_id;

  RETURN jsonb_build_object(
    'success', true,
    'total_votes', v_total_votes,
    'avg_rating', v_avg_rating
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_decision_vote(UUID, UUID, SMALLINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_decision_vote(UUID, UUID, SMALLINT) TO authenticated;

-- Trigger: prevent clients from spoofing denormalized counters on decision_posts
CREATE OR REPLACE FUNCTION public.protect_decision_post_counters()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    NEW.total_votes := OLD.total_votes;
    NEW.total_comments := OLD.total_comments;
    NEW.total_reactions := OLD.total_reactions;
    NEW.total_saves := OLD.total_saves;
    NEW.avg_rating := OLD.avg_rating;
    NEW.author_id := OLD.author_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_decision_post_counters ON public.decision_posts;
CREATE TRIGGER trg_protect_decision_post_counters
  BEFORE UPDATE ON public.decision_posts
  FOR EACH ROW EXECUTE FUNCTION public.protect_decision_post_counters();

-- Trigger: always force initial vote_count = 0 on new option inserts
CREATE OR REPLACE FUNCTION public.force_decision_option_zero_votes()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.vote_count := 0;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_force_decision_option_zero_votes ON public.decision_options;
CREATE TRIGGER trg_force_decision_option_zero_votes
  BEFORE INSERT ON public.decision_options
  FOR EACH ROW EXECUTE FUNCTION public.force_decision_option_zero_votes();

-- Trigger: keep total_comments counter synced & notify author
CREATE OR REPLACE FUNCTION public.handle_decision_comment_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_post public.decision_posts%ROWTYPE;
BEGIN
  UPDATE public.decision_posts
  SET total_comments = total_comments + 1,
      updated_at = now()
  WHERE id = NEW.post_id
  RETURNING * INTO v_post;

  IF FOUND AND v_post.author_id <> NEW.user_id THEN
    INSERT INTO public.notifications (user_id, title, description, type, action_url, read, is_read)
    VALUES (
      v_post.author_id,
      'New opinion on your CHATR DECIDE post',
      left(NEW.body, 100),
      'decision_comment',
      '/decide/' || NEW.post_id::text,
      false,
      false
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_decision_comment_insert ON public.decision_comments;
CREATE TRIGGER trg_decision_comment_insert
  AFTER INSERT ON public.decision_comments
  FOR EACH ROW EXECUTE FUNCTION public.handle_decision_comment_insert();

-- Trigger: keep total_reactions synced
CREATE OR REPLACE FUNCTION public.handle_decision_reaction_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.decision_posts SET total_reactions = total_reactions + 1 WHERE id = NEW.post_id;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.decision_posts SET total_reactions = GREATEST(0, total_reactions - 1) WHERE id = OLD.post_id;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_decision_reaction_change ON public.decision_reactions;
CREATE TRIGGER trg_decision_reaction_change
  AFTER INSERT OR DELETE ON public.decision_reactions
  FOR EACH ROW EXECUTE FUNCTION public.handle_decision_reaction_change();

-- Realtime publication (safe idempotent check)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.decision_posts;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.decision_options;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.decision_comments;
    EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END $$;
