import { useState } from 'react';
import { Clock, ExternalLink, Play } from 'lucide-react';

const VIDEO_ID = 'bZo6OrXzJj8';
const YOUTUBE_WATCH_URL = `https://www.youtube.com/watch?v=${VIDEO_ID}`;

const DEMO_CHAPTERS = [
  { label: 'Excel & CSV Import', timeLabel: '0:11', seconds: 11 },
  { label: 'Aging Ledger', timeLabel: '0:31', seconds: 31 },
  { label: 'AI Approval Inbox', timeLabel: '0:43', seconds: 43 },
  { label: 'Guardrails & Send', timeLabel: '1:02', seconds: 62 },
] as const;

export function DemoVideoFacade() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [startSeconds, setStartSeconds] = useState(0);
  const [posterUrl, setPosterUrl] = useState(
    `https://i.ytimg.com/vi/${VIDEO_ID}/maxresdefault.jpg`
  );

  const handlePlayAt = (seconds: number) => {
    setStartSeconds(seconds);
    setIsPlaying(true);
  };

  return (
    <div className="mx-auto max-w-5xl">
      <div className="overflow-hidden rounded-2xl border border-line bg-slate-950 shadow-xl">
        <div className="relative aspect-video w-full bg-slate-950">
          {isPlaying ? (
            <iframe
              key={startSeconds}
              className="h-full w-full"
              src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&rel=0&modestbranding=1&start=${startSeconds}`}
              title="RemitWard in 90 Seconds — AI-Powered B2B Accounts Receivable"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          ) : (
            <button
              type="button"
              onClick={() => handlePlayAt(0)}
              aria-label="Play RemitWard 90-second product walkthrough video"
              className="group relative flex h-full w-full cursor-pointer items-center justify-center overflow-hidden text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
            >
              <img
                src={posterUrl}
                alt="RemitWard 90-second product walkthrough preview"
                loading="lazy"
                decoding="async"
                onError={() => {
                  if (!posterUrl.includes('hqdefault.jpg')) {
                    setPosterUrl(`https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`);
                  }
                }}
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              />

              {/* Subtle cinematic scrim for legibility */}
              <div className="absolute inset-0 bg-slate-950/35 transition-colors duration-300 group-hover:bg-slate-950/25" />

              {/* Top-left label */}
              <div className="absolute top-3 left-3 sm:top-4 sm:left-4">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-slate-950/75 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs sm:text-xs">
                  90-Second Product Walkthrough
                </span>
              </div>

              {/* Bottom-right duration pill */}
              <div className="absolute right-3 bottom-3 sm:right-4 sm:bottom-4">
                <span className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-slate-950/80 px-2.5 py-1 font-financial text-xs font-semibold text-white backdrop-blur-xs">
                  <Clock className="h-3.5 w-3.5 text-brand-400" />
                  1:26
                </span>
              </div>

              {/* Center play trigger */}
              <div className="relative z-10 flex flex-col items-center gap-3 px-4 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-600 text-white shadow-lg ring-8 ring-brand-600/25 transition-all duration-200 group-hover:scale-105 group-hover:bg-brand-700 sm:h-20 sm:w-20">
                  <Play className="ml-1 h-7 w-7 fill-current sm:h-8 sm:w-8" />
                </span>
                <span className="rounded-full bg-slate-950/75 px-3.5 py-1 text-xs font-semibold text-white backdrop-blur-xs">
                  Watch the full Excel-to-Approval flow
                </span>
              </div>
            </button>
          )}
        </div>

        {/* Chapter jump bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/95 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-400">Jump to:</span>
            {DEMO_CHAPTERS.map((chapter) => {
              const isActive = isPlaying && startSeconds === chapter.seconds;
              return (
                <button
                  key={chapter.seconds}
                  type="button"
                  onClick={() => handlePlayAt(chapter.seconds)}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-medium transition-colors',
                    isActive
                      ? 'border-brand-500 bg-brand-600/20 text-white'
                      : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-slate-500 hover:text-white',
                  ].join(' ')}
                >
                  <span className="font-financial text-[11px] text-brand-400">
                    {chapter.timeLabel}
                  </span>
                  <span>{chapter.label}</span>
                </button>
              );
            })}
          </div>

          <a
            href={YOUTUBE_WATCH_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 transition-colors hover:text-white"
          >
            Watch on YouTube
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </div>
  );
}