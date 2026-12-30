import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMerchant, isValidProductUrl } from './productExtractor';
import { generateSIDecisionSummary } from './siAssistant';
import {
  buildViralVerdictShareText,
  computeDecisionVerdict,
  computeTotalSavedInr,
  parseInrPrice,
} from './verdict';
import type { DecisionPost } from './types';

test('detectMerchant identifies supported e-commerce stores', () => {
  assert.equal(detectMerchant('https://www.myntra.com/shirts/roadster/12345/buy'), 'Myntra');
  assert.equal(detectMerchant('https://www.amazon.in/dp/B09G9FPHY6'), 'Amazon');
  assert.equal(detectMerchant('https://www.flipkart.com/shirt/p/itm123'), 'Flipkart');
  assert.equal(detectMerchant('https://www.ajio.com/item/460123'), 'Ajio');
  assert.equal(isValidProductUrl('https://www.myntra.com/shirts'), true);
  assert.equal(isValidProductUrl('javascript:alert(1)'), false);
});

test('SI Decision Summary grounds consensus strictly in actual votes and comments', () => {
  const post: DecisionPost = {
    id: 'p1',
    author_id: 'u1',
    question: 'Should I buy this shirt?',
    poll_type: 'yes_no',
    category: 'shopping',
    visibility: 'public',
    is_anonymous: false,
    allow_option_suggestions: true,
    status: 'open',
    total_votes: 10,
    total_comments: 2,
    total_reactions: 0,
    total_saves: 0,
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    created_at: new Date().toISOString(),
    options: [
      { id: 'o1', post_id: 'p1', label: 'YES — Buy it', price: '₹1,299', position: 0, vote_count: 8 },
      { id: 'o2', post_id: 'p1', label: 'NO — Skip it', price: '₹1,299', position: 1, vote_count: 2 },
    ],
    reactions: [],
    saved_by_me: false,
    followed_by_me: false,
  };

  const summary = generateSIDecisionSummary(post, [
    {
      id: 'c1',
      post_id: 'p1',
      user_id: 'u2',
      body: 'Love the colour and design, definitely worth it!',
      helpful_count: 0,
      created_at: new Date().toISOString(),
    },
    {
      id: 'c2',
      post_id: 'p1',
      user_id: 'u3',
      body: 'Looks great but maybe pick one size larger.',
      helpful_count: 0,
      created_at: new Date().toISOString(),
    },
  ]);

  assert.equal(summary.topChoicePercent, 80);
  assert.equal(summary.topChoiceLabel, 'YES — Buy it');
  assert.equal(summary.dataGrounded, true);
  assert.ok(summary.headline.includes('80%'));
  assert.ok(summary.keyReasons.length >= 1);
  assert.ok(summary.commonObjections.length >= 1);
});

test('SI Decision Summary never fabricates votes when empty', () => {
  const emptyPost: DecisionPost = {
    id: 'p2',
    author_id: 'u1',
    question: 'Laptop A or Laptop B?',
    poll_type: 'this_or_that',
    category: 'technology',
    visibility: 'public',
    is_anonymous: true,
    allow_option_suggestions: true,
    status: 'open',
    total_votes: 0,
    total_comments: 0,
    total_reactions: 0,
    total_saves: 0,
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    created_at: new Date().toISOString(),
    options: [
      { id: 'o1', post_id: 'p2', label: 'Laptop A', price: '₹55,000', position: 0, vote_count: 0 },
      { id: 'o2', post_id: 'p2', label: 'Laptop B', price: '₹62,000', position: 1, vote_count: 0 },
    ],
    reactions: [],
    saved_by_me: false,
    followed_by_me: false,
  };

  const summary = generateSIDecisionSummary(emptyPost, []);
  assert.equal(summary.totalRespondents, 0);
  assert.equal(summary.topChoicePercent, null);
  assert.ok(summary.headline.toLowerCase().includes('waiting'));
  assert.ok(summary.priceComparison?.includes('Laptop A'));
});

test('SI Decision Summary refuses to declare consensus with fewer than 5 votes', () => {
  const lowVotePost: DecisionPost = {
    id: 'p3',
    author_id: 'u1',
    question: 'Should I switch jobs?',
    poll_type: 'yes_no',
    category: 'career',
    visibility: 'public',
    is_anonymous: true,
    allow_option_suggestions: false,
    status: 'open',
    total_votes: 2,
    total_comments: 0,
    total_reactions: 0,
    total_saves: 0,
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    created_at: new Date().toISOString(),
    options: [
      { id: 'o1', post_id: 'p3', label: 'YES', position: 0, vote_count: 2 },
      { id: 'o2', post_id: 'p3', label: 'NO', position: 1, vote_count: 0 },
    ],
    reactions: [],
    saved_by_me: false,
    followed_by_me: false,
  };

  const summary = generateSIDecisionSummary(lowVotePost, []);
  assert.ok(summary.headline.toLowerCase().includes('too early'));
  assert.ok(summary.recommendation.includes('will not declare a consensus'));
});

test('Verdict helpers compute APPROVED, REJECTED, DEADLOCKED, PENDING and real INR savings', () => {
  assert.equal(parseInrPrice('₹1,499'), 1499);
  assert.equal(parseInrPrice('Rs. 2,500'), 2500);
  assert.equal(parseInrPrice(null), null);

  const makePost = (yes: number, no: number, price?: string): DecisionPost => ({
    id: `p-${yes}-${no}`,
    author_id: 'u1',
    question: 'Should I buy this jacket?',
    poll_type: 'yes_no',
    category: 'shopping',
    visibility: 'public',
    is_anonymous: false,
    allow_option_suggestions: true,
    status: 'open',
    product_price: price,
    total_votes: yes + no,
    total_comments: 0,
    total_reactions: 0,
    total_saves: 0,
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    created_at: new Date().toISOString(),
    options: [
      { id: 'y', post_id: 'p', label: 'YES — Buy it', position: 0, vote_count: yes },
      { id: 'n', post_id: 'p', label: 'NO — Skip it', position: 1, vote_count: no },
    ],
    reactions: [],
    saved_by_me: false,
    followed_by_me: false,
  });

  assert.equal(computeDecisionVerdict(makePost(2, 1, '₹999')), 'PENDING');
  assert.equal(computeDecisionVerdict(makePost(4, 1, '₹999')), 'APPROVED');
  assert.equal(computeDecisionVerdict(makePost(1, 5, '₹2,499')), 'REJECTED');
  assert.equal(computeDecisionVerdict(makePost(3, 3, '₹1,000')), 'DEADLOCKED');

  const totalSaved = computeTotalSavedInr([
    makePost(4, 1, '₹999'),   // APPROVED -> not saved
    makePost(1, 5, '₹2,499'), // REJECTED -> saved
    makePost(0, 6, '₹1,501'), // REJECTED -> saved
    makePost(0, 2, '₹5,000'), // PENDING  -> not saved
  ]);
  assert.equal(totalSaved, 4000);

  const shareText = buildViralVerdictShareText(makePost(1, 5, '₹2,499'), 'https://chatr.chat/decide/1');
  assert.ok(shareText.includes('REJECTED'));
  assert.ok(shareText.includes('₹2,499'));
});
