import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Smartphone, ScanLine, LogOut, Copy, Check, ChevronDown, Shield } from 'lucide-react';
import MonadLogo from './MonadLogo';
import { TapPillTabs, OriginAwareMenu } from './ui/MotionPrimitives';

export default function Navbar({ 
  user = null, 
  onLogout = null, 
  role = null 
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);

  const copyAddress = (addr) => {
    if (!addr) return;
    navigator.clipboard.writeText(addr);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const activeRoute =
    location.pathname === '/payee'
      ? '/payee'
      : location.pathname === '/merchant'
        ? '/merchant'
        : '';

  const navItems = [
    {
      value: '/payee',
      label: 'Customer App',
      icon: <Smartphone className="w-3.5 h-3.5 text-emerald-400" />,
      activeTextClass: 'text-emerald-200',
    },
    {
      value: '/merchant',
      label: 'Merchant POS',
      icon: <ScanLine className="w-3.5 h-3.5 text-amber-400" />,
      activeTextClass: 'text-amber-200',
    },
  ];

  return (
    <header className="w-full border-b border-white/5 bg-zinc-950/70 backdrop-blur-xl sticky top-0 z-40 transition-all">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        
        {/* Brand / Home Link */}
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2 group transition-transform active:scale-95">
            <MonadLogo className="w-7 h-7" withText={true} />
          </Link>

          {/* Navigation Tap Pill Guide Switcher */}
          <nav className="hidden sm:flex items-center">
            <TapPillTabs
              items={navItems}
              value={activeRoute}
              onChange={(path) => navigate(path)}
              pillClassName={
                activeRoute === '/merchant'
                  ? 'bg-amber-500/20 border border-amber-500/35 shadow-sm shadow-amber-950/40'
                  : 'bg-emerald-500/15 border border-emerald-500/35 shadow-sm shadow-emerald-950/40'
              }
              itemClassName="px-3.5 py-1.5 text-xs"
            />
          </nav>
        </div>

        {/* Right side: Origin-Aware Wallet Menu / Network Tag */}
        <div className="flex items-center gap-3">
          
          {user ? (
            <OriginAwareMenu
              align="right"
              direction="down"
              trigger={(open) => (
                <div
                  className={`flex items-center gap-2 bg-zinc-900/90 border rounded-xl px-3 py-1.5 transition-all select-none ${
                    open
                      ? 'border-emerald-500/40 shadow-[0_0_20px_-8px_rgba(16,185,129,0.45)]'
                      : 'border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className={`w-2 h-2 rounded-full ${role === 'merchant' ? 'bg-amber-400' : 'bg-emerald-400'}`}></div>
                  <div className="flex flex-col text-left">
                    <span className="text-xs font-bold text-zinc-200 leading-none">
                      {user.username || 'Wallet'}
                    </span>
                    {user.address && (
                      <span className="text-[10px] font-mono text-zinc-500 leading-tight">
                        {user.address.slice(0, 6)}...{user.address.slice(-4)}
                      </span>
                    )}
                  </div>
                  <ChevronDown className={`w-3.5 h-3.5 text-zinc-500 ml-0.5 transition-transform duration-200 ${open ? 'rotate-180 text-emerald-300' : ''}`} />
                </div>
              )}
            >
              {(close) => (
                <div className="space-y-1">
                  <div className="px-3 py-2 border-b border-white/5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-white truncate">{user.username || 'Wallet'}</span>
                      <span className={`text-[10px] uppercase font-mono px-1.5 py-0.5 rounded-md border ${
                        role === 'merchant'
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                          : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                      }`}>
                        {role || 'user'}
                      </span>
                    </div>
                    {user.address && (
                      <div className="mt-1 text-[10px] font-mono text-zinc-500 break-all">
                        {user.address}
                      </div>
                    )}
                  </div>

                  {user.address && (
                    <button
                      type="button"
                      onClick={() => copyAddress(user.address)}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-zinc-300 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-zinc-400" />}
                      <span>{copied ? 'Address Copied!' : 'Copy Wallet Address'}</span>
                    </button>
                  )}

                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-zinc-400">
                    <Shield className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Monad Offline Vault</span>
                  </div>

                  {onLogout && (
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        onLogout();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs text-red-400 hover:text-red-300 hover:bg-red-500/10 transition-colors cursor-pointer border-t border-white/5 mt-1 pt-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Disconnect Wallet</span>
                    </button>
                  )}
                </div>
              )}
            </OriginAwareMenu>
          ) : (
            <div className="flex items-center gap-2">
              <div className="hidden md:flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-xs font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>Monad Offline Protocol</span>
              </div>
            </div>
          )}

        </div>

      </div>
    </header>
  );
}
