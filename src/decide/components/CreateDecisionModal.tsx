import React, { useRef, useState } from 'react';
import {
  Link as LinkIcon,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
  X,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import type {
  CreateDecisionInput,
  DecisionCategory,
  DecisionPollType,
  DecisionPost,
  DecisionVisibility,
} from '../types';
import { extractProductMetadata } from '../productExtractor';
import { createDecisionPost, getCurrentUserId, uploadDecisionImage } from '../decideService';

interface CreateDecisionModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (post: DecisionPost) => void;
  defaultGroupId?: string | null;
  defaultCategory?: DecisionCategory;
}

const POLL_TYPES: Array<{ value: DecisionPollType; label: string; desc: string }> = [
  { value: 'yes_no', label: 'Yes / No', desc: 'Buy it or skip it' },
  { value: 'this_or_that', label: 'This or That', desc: 'Compare 2 options' },
  { value: 'multiple_choice', label: 'Multiple Choice', desc: '2–4 options' },
  { value: 'rating', label: '1–5 Stars', desc: 'Rate this item' },
  { value: 'open_opinion', label: 'Open Opinion', desc: 'Freeform advice' },
];

export const CreateDecisionModal: React.FC<CreateDecisionModalProps> = ({
  open,
  onClose,
  onCreated,
  defaultGroupId = null,
  defaultCategory = 'shopping',
}) => {
  const [question, setQuestion] = useState('');
  const [description, setDescription] = useState('');
  const [pollType, setPollType] = useState<DecisionPollType>('yes_no');
  const [category, setCategory] = useState<DecisionCategory>(defaultCategory);
  const [visibility, setVisibility] = useState<DecisionVisibility>(defaultGroupId ? 'group' : 'public');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [allowSuggestions, setAllowSuggestions] = useState(true);
  const [durationHours, setDurationHours] = useState(24);

  const [productUrl, setProductUrl] = useState('');
  const [productTitle, setProductTitle] = useState('');
  const [productImageUrl, setProductImageUrl] = useState('');
  const [productPrice, setProductPrice] = useState('');
  const [productMerchant, setProductMerchant] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [options, setOptions] = useState<Array<{ label: string; price: string; image_url: string }>>([
    { label: '', price: '', image_url: '' },
    { label: '', price: '', image_url: '' },
  ]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleExtractUrl = async () => {
    if (!productUrl.trim()) return;
    setExtracting(true);
    try {
      const meta = await extractProductMetadata(productUrl);
      setProductMerchant(meta.merchant);
      if (meta.title) setProductTitle(meta.title);
      if (meta.image_url) setProductImageUrl(meta.image_url);
      if (meta.price) setProductPrice(meta.price);
      if (!question.trim() && meta.title) {
        setQuestion(`Should I buy ${meta.title.slice(0, 80)}?`);
      }
      if (meta.extracted) {
        toast.success(`Extracted details from ${meta.merchant}`);
      } else {
        toast.info(`Could not auto-fetch from ${meta.merchant}. You can edit details manually below.`);
      }
    } finally {
      setExtracting(false);
    }
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const userId = await getCurrentUserId();
      if (!userId) {
        toast.error('Please sign in to upload photos');
        return;
      }
      const url = await uploadDecisionImage(file, userId);
      setProductImageUrl(url);
      toast.success('Photo uploaded!');
    } catch (err: any) {
      toast.error(err?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (question.trim().length < 3) {
      toast.error('Please enter your question');
      return;
    }

    if (
      (pollType === 'multiple_choice' || pollType === 'this_or_that') &&
      options.filter((o) => o.label.trim().length > 0).length < 2
    ) {
      toast.error('Please add at least 2 options to compare');
      return;
    }

    setSubmitting(true);
    try {
      const payload: CreateDecisionInput = {
        question: question.trim(),
        description: description.trim() || undefined,
        poll_type: pollType,
        category,
        visibility,
        group_id: defaultGroupId,
        is_anonymous: isAnonymous,
        allow_option_suggestions: allowSuggestions,
        duration_hours: durationHours,
        product_url: productUrl.trim() || undefined,
        product_title: productTitle.trim() || undefined,
        product_image_url: productImageUrl.trim() || undefined,
        product_price: productPrice.trim() || undefined,
        product_merchant: productMerchant.trim() || undefined,
        options: options
          .filter((o) => o.label.trim().length > 0)
          .map((o) => ({
            label: o.label.trim(),
            price: o.price.trim() || undefined,
            image_url: o.image_url.trim() || undefined,
          })),
      };

      const created = await createDecisionPost(payload);
      toast.success('Posted to CHATR DECIDE!');
      onCreated(created);
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create decision post');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl bg-card border border-border rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 bg-card/95 backdrop-blur-md border-b border-border px-5 py-3.5 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-primary" />
              Ask for Opinions
            </h2>
            <p className="text-[11px] text-muted-foreground">Don&apos;t decide alone. Ask CHATR.</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full h-8 w-8">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Question */}
          <div className="space-y-1.5">
            <Label htmlFor="decide-question">Your Question *</Label>
            <Input
              id="decide-question"
              placeholder="e.g., Should I buy this shirt from Myntra?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={240}
              required
            />
          </div>

          {/* Product URL auto-extraction */}
          <div className="space-y-2 rounded-xl border border-border/70 bg-muted/20 p-3">
            <Label htmlFor="decide-url" className="text-xs flex items-center gap-1.5">
              <LinkIcon className="w-3.5 h-3.5 text-primary" />
              Product URL (Myntra, Amazon, Flipkart, Ajio, or any site)
            </Label>
            <div className="flex gap-2">
              <Input
                id="decide-url"
                type="url"
                placeholder="https://www.myntra.com/..."
                value={productUrl}
                onChange={(e) => setProductUrl(e.target.value)}
                className="text-sm"
              />
              <Button
                type="button"
                variant="outline"
                disabled={extracting || !productUrl.trim()}
                onClick={handleExtractUrl}
                className="shrink-0"
              >
                {extracting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Fetch'}
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <Input
                placeholder="Product title (optional)"
                value={productTitle}
                onChange={(e) => setProductTitle(e.target.value)}
                className="text-xs h-9"
              />
              <div className="flex gap-2">
                <Input
                  placeholder="Price (e.g. ₹1,499)"
                  value={productPrice}
                  onChange={(e) => setProductPrice(e.target.value)}
                  className="text-xs h-9"
                />
                <Input
                  placeholder="Store"
                  value={productMerchant}
                  onChange={(e) => setProductMerchant(e.target.value)}
                  className="text-xs h-9 w-24"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleUploadImage}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="gap-1.5 text-xs h-8"
              >
                {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                Upload Photo / Screenshot
              </Button>
              {productImageUrl && (
                <img
                  src={productImageUrl}
                  alt="Preview"
                  className="w-10 h-10 rounded-lg object-cover border border-border"
                />
              )}
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <Label htmlFor="decide-desc">Context / Details (optional)</Label>
            <Textarea
              id="decide-desc"
              placeholder="Size, occasion, budget, or what you're unsure about..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              maxLength={2000}
            />
          </div>

          {/* Poll Type */}
          <div className="space-y-1.5">
            <Label>Poll Type</Label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {POLL_TYPES.map((pt) => (
                <button
                  type="button"
                  key={pt.value}
                  onClick={() => setPollType(pt.value)}
                  className={`p-2 rounded-xl border text-left transition ${
                    pollType === pt.value
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border hover:border-primary/40'
                  }`}
                >
                  <div className="text-xs font-bold">{pt.label}</div>
                  <div className="text-[10px] text-muted-foreground">{pt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Options editor for Multiple Choice / This or That */}
          {(pollType === 'multiple_choice' || pollType === 'this_or_that') && (
            <div className="space-y-2">
              <Label>Options ({pollType === 'this_or_that' ? 'Compare 2 items' : '2–4 options'})</Label>
              {options.map((opt, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <Input
                    placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                    value={opt.label}
                    onChange={(e) => {
                      const next = [...options];
                      next[idx] = { ...next[idx], label: e.target.value };
                      setOptions(next);
                    }}
                    className="flex-1 text-sm h-9"
                  />
                  <Input
                    placeholder="Price"
                    value={opt.price}
                    onChange={(e) => {
                      const next = [...options];
                      next[idx] = { ...next[idx], price: e.target.value };
                      setOptions(next);
                    }}
                    className="w-24 text-xs h-9"
                  />
                  {pollType === 'multiple_choice' && options.length > 2 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setOptions(options.filter((_, i) => i !== idx))}
                      className="h-9 w-9 text-destructive"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              ))}
              {pollType === 'multiple_choice' && options.length < 4 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setOptions([...options, { label: '', price: '', image_url: '' }])}
                  className="text-xs gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Option
                </Button>
              )}
            </div>
          )}

          {/* Category / Visibility / Duration */}
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label className="text-xs">Category</Label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as DecisionCategory)}
                className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="shopping">Shopping</option>
                <option value="lifestyle">Lifestyle</option>
                <option value="technology">Technology</option>
                <option value="career">Career</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Visibility</Label>
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as DecisionVisibility)}
                className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value="public">Public</option>
                <option value="friends">Friends only</option>
                <option value="group">Group</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Duration</Label>
              <select
                value={durationHours}
                onChange={(e) => setDurationHours(Number(e.target.value))}
                className="w-full h-9 rounded-md border border-input bg-background px-2 text-xs"
              >
                <option value={6}>6 hours</option>
                <option value={24}>24 hours</option>
                <option value={72}>3 days</option>
                <option value={168}>7 days</option>
              </select>
            </div>
          </div>

          {/* Toggles */}
          <div className="flex flex-wrap gap-4 text-xs pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={isAnonymous}
                onChange={(e) => setIsAnonymous(e.target.checked)}
                className="rounded border-border"
              />
              <span>Anonymous voting</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allowSuggestions}
                onChange={(e) => setAllowSuggestions(e.target.checked)}
                className="rounded border-border"
              />
              <span>Allow alternative suggestions</span>
            </label>
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-xl font-bold text-sm"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Publishing…
              </>
            ) : (
              'Publish & Ask for Opinions'
            )}
          </Button>
        </form>
      </div>
    </div>
  );
};
