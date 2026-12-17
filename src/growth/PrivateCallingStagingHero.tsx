import { generateSecureRoomSlug, generateCallLink } from './cryptoUtils';
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PhoneCall, Share2, Copy, Check, ShieldCheck, MessageSquare, User } from 'lucide-react';
import { toast } from 'sonner';

export const PrivateCallingStagingHero: React.FC = () => {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  const [roomSlug] = useState<string>(() => {
    try {
      return generateSecureRoomSlug();
    } catch {
      return '';
    }
  });

  const roomUrl = (() => {
    try {
      if (!roomSlug) return '';
      return generateCallLink(roomSlug);
    } catch {
      return '';
    }
  })();

  const handleCopyLink = () => {
    if (!roomSlug) {
      toast.error('Cryptographically secure generator unavailable. HTTPS required.');
      return;
    }
    if (!roomUrl) {
      toast.error('Unable to create call link: Secure origin could not be resolved.');
      return;
    }
    navigator.clipboard.writeText(roomUrl);
    setCopied(true);
    toast.success('Private call link copied to clipboard!');
    setTimeout(() => setCopied(false), 2500);
  };

  const handleShareWhatsApp = () => {
    if (!roomSlug) {
      toast.error('Cryptographically secure generator unavailable. HTTPS required.');
      return;
    }
    if (!roomUrl) {
      toast.error('Unable to share call link: Secure origin could not be resolved.');
      return;
    }
    const text = encodeURIComponent(
      `Join my private HD call on CHATR (No app download or phone number exchange required):\n${roomUrl}`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  const handleStartCall = () => {
    if (!roomSlug) {
      toast.error('Cryptographically secure generator unavailable. HTTPS required.');
      return;
    }
    navigate(`/call/${roomSlug}`);
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 py-2.5">
      <div className="bg-card border border-border/80 shadow-sm rounded-2xl px-3.5 py-2.5 flex flex-col sm:flex-row items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-semibold shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" />
            Private Call
          </span>
          <span className="text-xs font-mono text-muted-foreground truncate">
            {roomSlug ? roomUrl : 'HTTPS required'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          <button
            onClick={handleCopyLink}
            className="px-2.5 py-1.5 rounded-lg bg-muted hover:bg-muted/80 text-foreground text-xs font-medium flex items-center gap-1 border border-border transition"
            title="Copy private link"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            onClick={handleStartCall}
            className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold text-xs flex items-center gap-1.5 transition"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>Start Call</span>
          </button>
          <button
            onClick={handleShareWhatsApp}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs flex items-center gap-1.5 transition"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </button>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
        <button
          onClick={() => navigate('/chat')}
          className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-card hover:bg-muted border border-border text-xs font-medium text-foreground transition"
        >
          <MessageSquare className="w-3.5 h-3.5 text-primary" />
          <span>Messages & Chats</span>
        </button>
        <button
          onClick={() => navigate('/profile')}
          className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-card hover:bg-muted border border-border text-xs font-medium text-foreground transition"
        >
          <User className="w-3.5 h-3.5 text-primary" />
          <span>Account & Profile</span>
        </button>
      </div>
    </div>
  );
};
