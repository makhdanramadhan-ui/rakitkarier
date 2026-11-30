'use client';

import { Fragment, useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { apiFetch } from '@/components/ui/api-client';
import {
  CV_CHAT_MAX_MESSAGE_CHARS,
  CV_CHAT_MAX_MESSAGES,
  type CvChatMessage,
  type CvChatReply,
} from '@/lib/contracts';
import type { CvContent } from '../_lib/types';
import './cv-chat-panel.css';

const STARTER_PROMPTS = [
  'Nilai CV saya dan beri 3 perbaikan terpenting',
  'Tulis ulang ringkasan profil saya agar lebih kuat',
  'Apakah CV saya sudah ramah ATS?',
  'Skill apa yang sebaiknya saya tambahkan?',
];

const ERROR_MESSAGES: Partial<Record<string, string>> = {
  rate_limited: 'Batas konsultasi tercapai. Coba lagi nanti.',
  session_expired: 'Sesi berakhir. Silakan masuk kembali.',
};

function renderInline(text: string): ReactNode[] {
  return text
    .replace(/`+/g, '')
    .split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g)
    .map((part, index) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return <strong key={index}>{part.slice(2, -2)}</strong>;
      }
      if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        return <em key={index}>{part.slice(1, -1)}</em>;
      }
      return <Fragment key={index}>{part}</Fragment>;
    });
}

function FormattedReply({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let items: string[] = [];
  let ordered = false;
  const flushList = () => {
    if (items.length === 0) return;
    const List = ordered ? 'ol' : 'ul';
    blocks.push(
      <List key={`list-${blocks.length}`}>
        {items.map((item, index) => (
          <li key={index}>{renderInline(item)}</li>
        ))}
      </List>,
    );
    items = [];
  };

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    const listItem = line.match(/^([-*•]|\d+[.)])\s+(.*)$/);
    if (listItem) {
      const isNumbered = /^\d/.test(listItem[1]);
      if (items.length > 0 && isNumbered !== ordered) flushList();
      ordered = isNumbered;
      items.push(listItem[2]);
      continue;
    }
    flushList();
    if (!line || /^(-{3,}|\*{3,}|_{3,}|`{3}.*)$/.test(line)) continue;
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    blocks.push(
      heading ? (
        <p key={blocks.length} className="cv-chat-heading">
          {renderInline(heading[1])}
        </p>
      ) : (
        <p key={blocks.length}>{renderInline(line)}</p>
      ),
    );
  }
  flushList();
  return <>{blocks}</>;
}

export function CvChatPanel({ content }: { content: CvContent }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<CvChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  async function send(text: string) {
    const question = text.trim().slice(0, CV_CHAT_MAX_MESSAGE_CHARS);
    if (!question || sending) return;
    const history: CvChatMessage[] = [...messages, { role: 'user', content: question }];
    setMessages(history);
    setDraft('');
    setError(null);
    setSending(true);
    const res = await apiFetch<CvChatReply>('/api/cv/chat', {
      method: 'POST',
      body: {
        content: { ...content, profile: { ...content.profile, photo_url: null, email: '', phone: '', links: [] } },
        messages: history.slice(-CV_CHAT_MAX_MESSAGES),
      },
    });
    setSending(false);
    if (res.ok) {
      setMessages([...history, { role: 'assistant', content: res.data.reply }]);
      return;
    }
    setMessages(messages);
    setDraft(question);
    setError(ERROR_MESSAGES[res.error.kind] ?? res.error.message);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(draft);
    }
  }

  if (!open) {
    return (
      <button type="button" className="cv-chat-launcher" onClick={() => setOpen(true)}>
        <span className="cv-chat-launcher-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
        </span>
        Konsultasi CV
      </button>
    );
  }

  return (
    <section className="cv-chat-panel" aria-label="Konsultan CV">
      <header className="cv-chat-header">
        <div>
          <p className="cv-chat-title">Konsultan CV</p>
          <p className="cv-chat-subtitle">Tanya apa saja tentang CV yang sedang kamu edit.</p>
        </div>
        <button type="button" className="cv-chat-close" aria-label="Tutup konsultan CV" onClick={() => setOpen(false)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </header>

      <div className="cv-chat-log" ref={logRef} aria-live="polite">
        {messages.length === 0 ? (
          <div className="cv-chat-empty">
            <p>Mulai dari salah satu pertanyaan ini:</p>
            {STARTER_PROMPTS.map((prompt) => (
              <button key={prompt} type="button" className="cv-chat-starter" onClick={() => void send(prompt)}>
                {prompt}
              </button>
            ))}
          </div>
        ) : (
          messages.map((message, index) => (
            <div key={index} className={`cv-chat-bubble cv-chat-bubble--${message.role}`}>
              {message.role === 'assistant' ? <FormattedReply text={message.content} /> : message.content}
            </div>
          ))
        )}
        {sending ? (
          <div className="cv-chat-bubble cv-chat-bubble--assistant cv-chat-typing" aria-label="Konsultan sedang mengetik">
            <span />
            <span />
            <span />
          </div>
        ) : null}
      </div>

      {error ? (
        <p className="cv-chat-error" role="alert">
          {error}
        </p>
      ) : null}

      <form className="cv-chat-form" onSubmit={handleSubmit}>
        <textarea
          ref={inputRef}
          value={draft}
          rows={2}
          maxLength={CV_CHAT_MAX_MESSAGE_CHARS}
          placeholder="Tulis pertanyaan tentang CV-mu..."
          aria-label="Pertanyaan untuk konsultan CV"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button type="submit" className="cv-chat-send" disabled={sending || draft.trim().length === 0} aria-label="Kirim pertanyaan">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </button>
      </form>
    </section>
  );
}
