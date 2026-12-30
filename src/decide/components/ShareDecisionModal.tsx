import React, { useEffect, useState } from 'react';
import { Copy, Check, Share2, MessageCircle, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import type { DecisionPost } from '../types';
import { fetchUserConversationsForShare, shareDecisionToConversation } from '../decideService';
import { buildViralVerdictShareText } from '../verdict';

interface ShareDecisionModalProps {
  post: DecisionPost | null;
  onClose: () => void;
}

export const ShareDecisionModal: React.FC<ShareDecisionModalProps> = ({ post, onClose }) => {
  const [conversations, setConversations] = useState<
    Array<{ id: string; title: string; is_group: boolean }>
  >([]);
  const [loadingConvs, setLoadingConvs] = useState(false);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!post) return;
    setLoadingConvs(true);
    fetchUserConversationsForShare()
      .then(setConversations)
      .finally(() => setLoadingConvs(false));
  }, [post]);

  if (!post) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://chatr.chat';
  const shareUrl = `${origin}/decide/${post.id}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success('Decision link copied!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy link');
    }
  };

  const handleWhatsApp = () => {
    const text = encodeURIComponent(buildViralVerdictShareText(post, shareUrl));
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank', 'noopener,noreferrer');
  };

  const handleShareToChat = async (convId: string) => {
    setSharingId(convId);
    try {
      await shareDecisionToConversation(convId, post);
      toast.success('Shared to conversation!');
      onClose();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to share in chat');
    } finally {
      setSharingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-card border border-border rounded-t-3xl sm:rounded-2xl shadow-2xl p-5 space-y-4 max-h-[85dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-foreground">Share Decision</h3>
            <p className="text-xs text-muted-foreground truncate max-w-[260px]">{post.question}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full h-8 w-8">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <Button variant="outline" onClick={handleCopy} className="rounded-xl gap-2">
            {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied' : 'Copy Link'}
          </Button>
          <Button
            onClick={handleWhatsApp}
            className="rounded-xl gap-2 bg-emerald-600 hover:bg-emerald-500 text-white"
          >
            <Share2 className="h-4 w-4" />
            WhatsApp
          </Button>
        </div>

        <div className="pt-2 border-t border-border/60 space-y-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            Send to CHATR Chats & Groups
          </p>
          {loadingConvs ? (
            <p className="text-xs text-muted-foreground py-3 text-center">Loading conversations…</p>
          ) : conversations.length === 0 ? (
            <p className="text-xs text-muted-foreground py-3 text-center">
              No active CHATR chats found. Use Copy Link or WhatsApp above.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  disabled={sharingId === conv.id}
                  onClick={() => handleShareToChat(conv.id)}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-muted transition border border-border/50 text-left"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    {conv.is_group ? (
                      <Users className="h-4 w-4 text-primary shrink-0" />
                    ) : (
                      <MessageCircle className="h-4 w-4 text-emerald-500 shrink-0" />
                    )}
                    <span className="text-sm font-medium text-foreground truncate">{conv.title}</span>
                  </span>
                  <span className="text-xs font-semibold text-primary shrink-0">
                    {sharingId === conv.id ? 'Sending…' : 'Send'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
