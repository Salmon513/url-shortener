'use client';

import { useState } from 'react';
import { LinkIcon, ClipboardIcon, CheckIcon, ChartBarIcon, TrashIcon } from './icons';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

interface ShortenedUrl {
  shortUrl: string;
  shortCode: string;
  originalUrl: string;
  createdAt: string;
  expiresAt?: string;
}

export default function Home() {
  const [url, setUrl] = useState('');
  const [customAlias, setCustomAlias] = useState('');
  const [expiresIn, setExpiresIn] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ShortenedUrl | null>(null);
  const [copied, setCopied] = useState(false);
  const [recentUrls, setRecentUrls] = useState<ShortenedUrl[]>([]);

  const shortenUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResult(null);
    setLoading(true);

    try {
      const body: Record<string, string | number> = { url };
      if (customAlias) body.customAlias = customAlias;
      if (expiresIn) body.expiresIn = parseInt(expiresIn) * 3600; // Convert hours to seconds

      const res = await fetch(`${API_URL}/api/shorten`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || 'Failed to shorten URL');
      }

      setResult(data);
      setRecentUrls((prev) => [data, ...prev.slice(0, 4)]);
      setUrl('');
      setCustomAlias('');
      setExpiresIn('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900">
      {/* Hero Section */}
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[url('/grid.svg')] bg-center [mask-image:linear-gradient(180deg,white,rgba(255,255,255,0))]"></div>

        <div className="relative mx-auto max-w-7xl px-6 py-24 sm:py-32 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="text-4xl font-bold tracking-tight text-white sm:text-6xl">
              <span className="bg-gradient-to-r from-purple-400 via-pink-500 to-red-500 bg-clip-text text-transparent">
                Shorten.
              </span>{' '}
              <span className="bg-gradient-to-r from-cyan-400 to-blue-500 bg-clip-text text-transparent">
                Share.
              </span>{' '}
              <span className="bg-gradient-to-r from-green-400 to-emerald-500 bg-clip-text text-transparent">
                Track.
              </span>
            </h1>
            <p className="mt-6 text-lg leading-8 text-gray-300">
              Lightning-fast URL shortener with powerful analytics. Create short, memorable links in seconds.
            </p>
          </div>

          {/* Main Form */}
          <div className="mx-auto mt-16 max-w-xl">
            <form onSubmit={shortenUrl} className="space-y-4">
              {/* URL Input */}
              <div className="relative">
                <div className="absolute inset-y-0 left-0 flex items-center pl-4 pointer-events-none">
                  <LinkIcon className="h-5 w-5 text-gray-400" />
                </div>
                <input
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="Paste your long URL here..."
                  className="block w-full rounded-xl border-0 bg-white/10 py-4 pl-12 pr-4 text-white placeholder:text-gray-400 backdrop-blur-sm ring-1 ring-inset ring-white/20 focus:ring-2 focus:ring-purple-500 sm:text-sm sm:leading-6"
                  required
                />
              </div>

              {/* Advanced Options */}
              <div className="flex flex-col sm:flex-row gap-4">
                <input
                  type="text"
                  value={customAlias}
                  onChange={(e) => setCustomAlias(e.target.value)}
                  placeholder="Custom alias (optional)"
                  className="flex-1 rounded-xl border-0 bg-white/10 py-3 px-4 text-white placeholder:text-gray-400 backdrop-blur-sm ring-1 ring-inset ring-white/20 focus:ring-2 focus:ring-purple-500 sm:text-sm"
                />
                <select
                  value={expiresIn}
                  onChange={(e) => setExpiresIn(e.target.value)}
                  className="flex-1 rounded-xl border-0 bg-white/10 py-3 px-4 text-white backdrop-blur-sm ring-1 ring-inset ring-white/20 focus:ring-2 focus:ring-purple-500 sm:text-sm"
                >
                  <option value="" className="bg-slate-800">Never expires</option>
                  <option value="1" className="bg-slate-800">1 hour</option>
                  <option value="24" className="bg-slate-800">24 hours</option>
                  <option value="168" className="bg-slate-800">7 days</option>
                  <option value="720" className="bg-slate-800">30 days</option>
                </select>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-gradient-to-r from-purple-500 to-pink-500 px-8 py-4 text-sm font-semibold text-white shadow-lg shadow-purple-500/30 hover:from-purple-600 hover:to-pink-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                    Shortening...
                  </span>
                ) : (
                  'Shorten URL'
                )}
              </button>
            </form>

            {/* Error Message */}
            {error && (
              <div className="mt-4 rounded-xl bg-red-500/10 border border-red-500/20 p-4">
                <p className="text-sm text-red-400">{error}</p>
              </div>
            )}

            {/* Result */}
            {result && (
              <div className="mt-6 rounded-xl bg-white/10 backdrop-blur-sm border border-white/20 p-6 animate-fade-in">
                <p className="text-sm text-gray-400 mb-2">Your shortened URL:</p>
                <div className="flex items-center gap-3">
                  <a
                    href={result.shortUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 text-lg font-medium text-purple-400 hover:text-purple-300 truncate"
                  >
                    {result.shortUrl}
                  </a>
                  <button
                    onClick={() => copyToClipboard(result.shortUrl)}
                    className="flex items-center gap-2 rounded-lg bg-purple-500/20 px-4 py-2 text-sm font-medium text-purple-300 hover:bg-purple-500/30 transition-colors"
                  >
                    {copied ? (
                      <>
                        <CheckIcon className="h-4 w-4" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <ClipboardIcon className="h-4 w-4" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
                <p className="mt-3 text-xs text-gray-500 truncate">
                  Original: {result.originalUrl}
                </p>
              </div>
            )}
          </div>

          {/* Recent URLs */}
          {recentUrls.length > 0 && (
            <div className="mx-auto mt-12 max-w-xl">
              <h3 className="text-sm font-medium text-gray-400 mb-4">Recent URLs</h3>
              <div className="space-y-2">
                {recentUrls.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-lg bg-white/5 px-4 py-3 text-sm"
                  >
                    <a
                      href={item.shortUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-purple-400 hover:text-purple-300 truncate max-w-[200px]"
                    >
                      {item.shortCode}
                    </a>
                    <span className="text-gray-500 truncate max-w-[200px]">
                      {new URL(item.originalUrl).hostname}
                    </span>
                    <button
                      onClick={() => copyToClipboard(item.shortUrl)}
                      className="text-gray-400 hover:text-white transition-colors"
                    >
                      <ClipboardIcon className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Features Section */}
      <div className="mx-auto max-w-7xl px-6 py-24 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Built for Speed & Scale
          </h2>
          <p className="mt-4 text-gray-400">
            Powered by edge computing for sub-10ms redirects worldwide
          </p>
        </div>

        <div className="mx-auto mt-16 grid max-w-5xl grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature, idx) => (
            <div
              key={idx}
              className="relative rounded-2xl bg-white/5 p-8 ring-1 ring-white/10 hover:ring-purple-500/50 transition-all duration-300"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-purple-500/10 text-purple-400">
                {feature.icon}
              </div>
              <h3 className="mt-6 text-lg font-semibold text-white">{feature.title}</h3>
              <p className="mt-2 text-sm text-gray-400">{feature.description}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-white/10">
        <div className="mx-auto max-w-7xl px-6 py-12 lg:px-8">
          <p className="text-center text-sm text-gray-500">
            Built with Cloudflare Workers, Upstash Redis & Turso
          </p>
        </div>
      </footer>
    </div>
  );
}

const features = [
  {
    title: 'Lightning Fast',
    description: 'Edge-deployed globally. Sub-10ms redirects anywhere in the world.',
    icon: <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>,
  },
  {
    title: 'Detailed Analytics',
    description: 'Track clicks, locations, referrers, and more in real-time.',
    icon: <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>,
  },
  {
    title: 'Custom Aliases',
    description: 'Create branded, memorable short links with custom aliases.',
    icon: <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" /></svg>,
  },
  {
    title: 'Link Expiration',
    description: 'Set automatic expiration for temporary or time-sensitive links.',
    icon: <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>,
  },
  {
    title: 'API Access',
    description: 'Full REST API for programmatic URL shortening and management.',
    icon: <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" /></svg>,
  },
  {
    title: 'Infinite Scale',
    description: 'Built to handle billions of URLs and millions of redirects daily.',
    icon: <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" /></svg>,
  },
];
