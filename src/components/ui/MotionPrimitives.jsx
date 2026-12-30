import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useId } from 'react';
import { Search, X, Check } from 'lucide-react';

// ====================================================================
// 1. TOGGLE SQUASH — Tactile squash-and-stretch spring toggle switch
// ====================================================================
export function SquashToggle({
  checked,
  onChange,
  label,
  offLabel,
  onLabel,
  accent = 'emerald',
  disabled = false,
  className = '',
}) {
  const [animKey, setAnimKey] = useState(0);

  const handleToggle = () => {
    if (disabled) return;
    setAnimKey((k) => k + 1);
    onChange?.(!checked);
  };

  const trackColor = {
    emerald: checked ? 'bg-emerald-500/80 border-emerald-400/50' : 'bg-zinc-800/90 border-white/10',
    slate: checked ? 'bg-zinc-200 border-white/60' : 'bg-zinc-800/90 border-white/10',
    amber: checked ? 'bg-amber-500/80 border-amber-400/50' : 'bg-zinc-800/90 border-white/10',
  }[accent] || 'bg-emerald-500/80 border-emerald-400/50';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label || 'Toggle'}
      disabled={disabled}
      onClick={handleToggle}
      className={`inline-flex items-center gap-2.5 group cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed select-none ${className}`}
    >
      {offLabel && (
        <span className={`text-[11px] font-medium transition-colors ${!checked ? 'text-white' : 'text-zinc-500'}`}>
          {offLabel}
        </span>
      )}
      <span
        className={`relative w-12 h-6.5 rounded-full border p-0.5 transition-colors duration-300 flex items-center ${trackColor}`}
        style={{ height: '26px', width: '48px' }}
      >
        <span
          className="w-5 h-5 inline-block transition-transform duration-300"
          style={{
            transform: checked ? 'translateX(22px)' : 'translateX(0px)',
            transitionTimingFunction: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
          }}
        >
          <span
            key={animKey}
            className={`block w-full h-full rounded-full bg-white shadow-md ${
              animKey > 0 ? 'animate-squash-pop' : ''
            }`}
          />
        </span>
      </span>
      {onLabel && (
        <span className={`text-[11px] font-medium transition-colors ${checked ? 'text-white' : 'text-zinc-500'}`}>
          {onLabel}
        </span>
      )}
      {label && !offLabel && !onLabel && (
        <span className="text-xs font-medium text-zinc-300 group-hover:text-white transition-colors">
          {label}
        </span>
      )}
    </button>
  );
}

// ====================================================================
// 2. HOLD TO CONFIRM — Press-and-hold fill button for critical actions
// ====================================================================
export function HoldToConfirmButton({
  onConfirm,
  duration = 1100,
  children,
  holdingLabel = 'Keep holding...',
  doneLabel = 'Confirmed!',
  fillColor = 'rgba(52, 211, 153, 0.35)',
  className = '',
  disabled = false,
  title,
  compact = false,
}) {
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('idle'); // idle | holding | done
  const rafRef = useRef(null);
  const startRef = useRef(null);
  const completedRef = useRef(false);

  const stopHolding = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    startRef.current = null;
    if (!completedRef.current) {
      setStatus('idle');
      setProgress(0);
    }
  }, []);

  const startHolding = useCallback(
    (e) => {
      if (disabled || status === 'done') return;
      if (e.button !== undefined && e.button !== 0) return;
      completedRef.current = false;
      setStatus('holding');
      startRef.current = null;

      const step = (now) => {
        if (!startRef.current) startRef.current = now;
        const elapsed = now - startRef.current;
        const next = Math.min(1, elapsed / duration);
        setProgress(next);

        if (next >= 1) {
          completedRef.current = true;
          setStatus('done');
          if (rafRef.current) cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
          if (navigator.vibrate) {
            try { navigator.vibrate(30); } catch { /* ignore */ }
          }
          onConfirm?.();
          setTimeout(() => {
            completedRef.current = false;
            setStatus('idle');
            setProgress(0);
          }, 900);
          return;
        }

        rafRef.current = requestAnimationFrame(step);
      };

      rafRef.current = requestAnimationFrame(step);
    },
    [disabled, status, duration, onConfirm]
  );

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onPointerDown={startHolding}
      onPointerUp={stopHolding}
      onPointerLeave={stopHolding}
      onPointerCancel={stopHolding}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault();
          startHolding(e);
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') stopHolding();
      }}
      className={`relative overflow-hidden select-none touch-none transition-transform duration-150 ${
        status === 'holding' ? 'scale-[0.97]' : ''
      } ${status === 'done' ? 'animate-hold-complete' : ''} ${className}`}
    >
      {/* Animated fill overlay */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 transition-opacity duration-150"
        style={{
          width: `${progress * 100}%`,
          background: fillColor,
          opacity: progress > 0 ? 1 : 0,
        }}
      />
      {/* Bottom thin track */}
      {!compact && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 h-[2px] bg-white/60"
          style={{
            width: `${progress * 100}%`,
            opacity: status === 'holding' ? 1 : 0,
          }}
        />
      )}
      <span className="relative z-10 inline-flex items-center justify-center gap-2">
        {status === 'done' ? (
          <>
            <Check className="w-4 h-4 text-emerald-300" />
            {!compact && <span>{doneLabel}</span>}
          </>
        ) : status === 'holding' && !compact ? (
          <span>{holdingLabel} ({Math.round(progress * 100)}%)</span>
        ) : (
          children
        )}
      </span>
    </button>
  );
}

// ====================================================================
// 3. MAGNETIC BUTTON — Subtle cursor-following magnetic pull
// ====================================================================
export function MagneticButton({
  children,
  strength = 0.24,
  maxOffset = 10,
  className = '',
  as: Component = 'button',
  ...props
}) {
  const ref = useRef(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [active, setActive] = useState(false);

  const handleMouseMove = (e) => {
    const el = ref.current;
    if (!el || props.disabled) return;
    const rect = el.getBoundingClientRect();
    const relX = e.clientX - (rect.left + rect.width / 2);
    const relY = e.clientY - (rect.top + rect.height / 2);
    const x = Math.max(-maxOffset, Math.min(maxOffset, relX * strength));
    const y = Math.max(-maxOffset, Math.min(maxOffset, relY * strength));
    setOffset({ x, y });
    setActive(true);
  };

  const handleMouseLeave = () => {
    setOffset({ x: 0, y: 0 });
    setActive(false);
  };

  return (
    <Component
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        transform: `translate3d(${offset.x.toFixed(1)}px, ${offset.y.toFixed(1)}px, 0)`,
        transition: active
          ? 'transform 0.12s ease-out, box-shadow 0.2s ease, opacity 0.2s ease'
          : 'transform 0.45s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.2s ease, opacity 0.2s ease',
        willChange: 'transform',
      }}
      className={className}
      {...props}
    >
      {children}
    </Component>
  );
}

// ====================================================================
// 4. TAP PILL GUIDE — Sliding indicator pill tracking active tab/preset
// ====================================================================
export function TapPillTabs({
  items,
  value,
  onChange,
  className = '',
  pillClassName = 'bg-emerald-500/20 border border-emerald-500/40 shadow-sm',
  itemClassName = 'px-3 py-1.5 text-xs',
  fullWidth = false,
}) {
  const containerRef = useRef(null);
  const itemRefs = useRef({});
  const [pillStyle, setPillStyle] = useState({ left: 0, width: 0, opacity: 0 });
  const [pressed, setPressed] = useState(false);

  const measure = useCallback(() => {
    const container = containerRef.current;
    const activeEl = itemRefs.current[value];
    if (!container || !activeEl) {
      setPillStyle((prev) => ({ ...prev, opacity: 0 }));
      return;
    }
    const cRect = container.getBoundingClientRect();
    const aRect = activeEl.getBoundingClientRect();
    setPillStyle({
      left: aRect.left - cRect.left,
      width: aRect.width,
      opacity: 1,
    });
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, items]);

  useEffect(() => {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      className={`relative inline-flex items-center p-1 rounded-xl bg-zinc-900/80 border border-white/5 ${
        fullWidth ? 'w-full' : ''
      } ${className}`}
    >
      {/* Animated sliding pill guide */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1 bottom-1 rounded-lg transition-all duration-300 ${pillClassName}`}
        style={{
          left: `${pillStyle.left}px`,
          width: `${pillStyle.width}px`,
          opacity: pillStyle.opacity,
          transform: pressed ? 'scale(0.95, 0.92)' : 'scale(1, 1)',
          transitionTimingFunction: 'cubic-bezier(0.34, 1.45, 0.64, 1)',
        }}
      />
      {items.map((item) => {
        const isActive = item.value === value;
        return (
          <button
            key={item.value}
            ref={(el) => { itemRefs.current[item.value] = el; }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onPointerDown={() => setPressed(true)}
            onPointerUp={() => setPressed(false)}
            onPointerLeave={() => setPressed(false)}
            onClick={() => onChange?.(item.value)}
            className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              fullWidth ? 'flex-1' : ''
            } ${itemClassName} ${
              isActive
                ? item.activeTextClass || 'text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// ====================================================================
// 5. SKELETON HANDOFF — Smooth shimmer placeholder -> content crossfade
// ====================================================================
export function SkeletonBlock({ className = '' }) {
  return <div className={`skeleton-shimmer rounded-lg ${className}`} aria-hidden="true" />;
}

export function SkeletonHandoff({ loading, skeleton, children, className = '' }) {
  return (
    <div className={className}>
      {loading ? (
        <div className="transition-opacity duration-200">{skeleton}</div>
      ) : (
        <div className="skeleton-handoff-content">{children}</div>
      )}
    </div>
  );
}

// ====================================================================
// 6. BUTTON TO PROGRESS — Morphs button into animated progress bar
// ====================================================================
export function ProgressButton({
  state = 'idle', // 'idle' | 'loading' | 'success' | 'error'
  onClick,
  children,
  loadingLabel = 'Processing...',
  successLabel = 'Done!',
  errorLabel = 'Retry',
  type = 'button',
  disabled = false,
  className = '',
  barClassName = 'from-emerald-500 via-teal-400 to-emerald-300',
}) {
  const [elapsedPct, setElapsedPct] = useState(0);

  useEffect(() => {
    if (state !== 'loading') return undefined;
    const start = Date.now();
    const timer = setInterval(() => {
      const elapsed = Date.now() - start;
      // Smooth asymptotic climb up to 92% until real async call resolves
      const next = Math.min(92, Math.round(92 * (1 - Math.exp(-elapsed / 550))));
      setElapsedPct(next);
    }, 60);
    return () => clearInterval(timer);
  }, [state]);

  const pct = state === 'success' ? 100 : state === 'loading' ? Math.max(10, elapsedPct) : 0;

  const isLoading = state === 'loading';
  const isSuccess = state === 'success';
  const isError = state === 'error';

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || isLoading}
      className={`relative overflow-hidden transition-all duration-300 ${
        isLoading ? 'cursor-wait' : ''
      } ${className}`}
    >
      {/* Filling progress track */}
      {(isLoading || isSuccess) && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r ${barClassName} ${
            isLoading ? 'progress-stripes-bg opacity-80' : 'opacity-40'
          } transition-all duration-200`}
          style={{ width: `${Math.max(isLoading ? 10 : 0, pct)}%` }}
        />
      )}

      {/* Content */}
      <span className="relative z-10 inline-flex items-center justify-center gap-2.5">
        {isLoading ? (
          <>
            <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
            <span>{loadingLabel}</span>
            <span className="font-mono text-[11px] bg-black/25 px-1.5 py-0.5 rounded-md">
              {pct}%
            </span>
          </>
        ) : isSuccess ? (
          <>
            <Check className="w-4 h-4 text-emerald-200" />
            <span>{successLabel}</span>
          </>
        ) : isError ? (
          <span>{errorLabel}</span>
        ) : (
          children
        )}
      </span>
    </button>
  );
}

// ====================================================================
// 7. ORIGIN AWARE MENU — Scales smoothly from its trigger corner
// ====================================================================
export function OriginAwareMenu({
  trigger,
  children,
  align = 'right', // 'left' | 'right'
  direction = 'down', // 'down' | 'up'
  className = '',
  menuClassName = '',
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const originClass =
    direction === 'up'
      ? align === 'left'
        ? 'origin-bottom-left bottom-full mb-2 left-0'
        : 'origin-bottom-right bottom-full mb-2 right-0'
      : align === 'left'
        ? 'origin-top-left top-full mt-2 left-0'
        : 'origin-top-right top-full mt-2 right-0';

  return (
    <div ref={wrapRef} className={`relative inline-block ${className}`}>
      <div onClick={() => setOpen((o) => !o)} className="cursor-pointer">
        {typeof trigger === 'function' ? trigger(open) : trigger}
      </div>

      {open && (
        <div
          role="menu"
          className={`absolute z-50 min-w-[210px] rounded-2xl border border-white/12 bg-zinc-950/95 backdrop-blur-xl shadow-2xl shadow-black/60 p-1.5 animate-menu-origin ${originClass} ${menuClassName}`}
        >
          {typeof children === 'function' ? children(() => setOpen(false)) : children}
        </div>
      )}
    </div>
  );
}

// ====================================================================
// 8. SEARCH EXPAND — Compact icon that expands into a full search bar
// ====================================================================
export function SearchExpand({
  value,
  onChange,
  placeholder = 'Search...',
  expandedWidth = 'w-56 sm:w-64',
  className = '',
}) {
  const [expanded, setExpanded] = useState(Boolean(value));
  const inputRef = useRef(null);

  const isOpen = expanded || Boolean(value);

  useEffect(() => {
    if (expanded && inputRef.current) {
      inputRef.current.focus();
    }
  }, [expanded]);

  const handleClearOrClose = () => {
    if (value) {
      onChange?.('');
      inputRef.current?.focus();
    } else {
      setExpanded(false);
    }
  };

  return (
    <div
      className={`relative flex items-center h-9 rounded-xl border transition-all duration-300 overflow-hidden ${
        isOpen
          ? `${expandedWidth} bg-zinc-950/95 border-emerald-500/40 shadow-[0_0_20px_-8px_rgba(16,185,129,0.45)]`
          : 'w-9 bg-zinc-900/80 border-white/10 hover:border-emerald-500/35 hover:bg-zinc-800/80 cursor-pointer'
      } ${className}`}
      style={{ transitionTimingFunction: 'cubic-bezier(0.34, 1.3, 0.64, 1)' }}
      onClick={() => {
        if (!isOpen) setExpanded(true);
      }}
    >
      <button
        type="button"
        aria-label={isOpen ? 'Search' : 'Expand search'}
        onClick={(e) => {
          e.stopPropagation();
          setExpanded(true);
          setTimeout(() => inputRef.current?.focus(), 40);
        }}
        className="w-9 h-9 shrink-0 flex items-center justify-center text-zinc-400 hover:text-emerald-300 transition-colors cursor-pointer"
      >
        <Search className="w-4 h-4" />
      </button>

      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        onBlur={() => {
          if (!value) setExpanded(false);
        }}
        placeholder={placeholder}
        className={`flex-1 min-w-0 bg-transparent text-xs text-white placeholder-zinc-500 focus:outline-none pr-1 transition-opacity duration-200 ${
          isOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {isOpen && (
        <button
          type="button"
          aria-label="Clear search"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            handleClearOrClose();
          }}
          className="w-7 h-7 mr-1 shrink-0 rounded-lg flex items-center justify-center text-zinc-500 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

// ====================================================================
// 9. VELOCITY TILT — Pointer velocity + position 3D tilt & sheen card
// ====================================================================
export function VelocityTiltCard({
  children,
  maxTilt = 7,
  glare = true,
  className = '',
  style = {},
  ...props
}) {
  const ref = useRef(null);
  const lastPosRef = useRef({ x: 0, y: 0, t: 0 });
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const handleMouseMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;

    const now = performance.now();
    const dt = Math.max(8, now - lastPosRef.current.t);
    const vx = (e.clientX - lastPosRef.current.x) / dt;
    const vy = (e.clientY - lastPosRef.current.y) / dt;
    lastPosRef.current = { x: e.clientX, y: e.clientY, t: now };

    // Blend positional tilt with subtle pointer velocity kick
    const velocityBoostX = Math.max(-3.5, Math.min(3.5, vx * 1.4));
    const velocityBoostY = Math.max(-3.5, Math.min(3.5, vy * 1.4));

    const ry = (px - 0.5) * maxTilt * 2 + velocityBoostX;
    const rx = (0.5 - py) * maxTilt * 2 - velocityBoostY;

    setTilt({
      rx: Math.max(-maxTilt * 1.4, Math.min(maxTilt * 1.4, rx)),
      ry: Math.max(-maxTilt * 1.4, Math.min(maxTilt * 1.4, ry)),
      gx: px * 100,
      gy: py * 100,
      active: true,
    });
  };

  const handleMouseLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        transform: `perspective(900px) rotateX(${tilt.rx.toFixed(2)}deg) rotateY(${tilt.ry.toFixed(2)}deg)`,
        transition: tilt.active
          ? 'transform 0.1s ease-out'
          : 'transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)',
        transformStyle: 'preserve-3d',
        willChange: 'transform',
        ...style,
      }}
      className={`relative ${className}`}
      {...props}
    >
      {children}
      {glare && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300 z-20"
          style={{
            opacity: tilt.active ? 1 : 0,
            background: `radial-gradient(280px circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.09), transparent 65%)`,
          }}
        />
      )}
    </div>
  );
}

// ====================================================================
// 10. LIQUID HEART — Rising liquid-filled SVG heart with splash bursts
// ====================================================================
const HEART_PARTICLES = [
  { tx: '-14px', ty: '-16px', color: '#fb7185' },
  { tx: '14px', ty: '-15px', color: '#f43f5e' },
  { tx: '-20px', ty: '-2px', color: '#fda4af' },
  { tx: '20px', ty: '-3px', color: '#fb923c' },
  { tx: '0px', ty: '-22px', color: '#f472b6' },
];

export function LiquidHeartButton({
  storageKey = 'monad_pay_liquid_heart',
  initialCount = 42,
  label = 'Like',
  className = '',
}) {
  const [liked, setLiked] = useState(() => {
    try { return localStorage.getItem(storageKey) === '1'; } catch { return false; }
  });
  const [count, setCount] = useState(() => (liked ? initialCount + 1 : initialCount));
  const [burstKey, setBurstKey] = useState(0);
  const clipId = `heart-clip-${useId().replace(/:/g, '')}`;

  const toggle = () => {
    const next = !liked;
    setLiked(next);
    setCount((c) => (next ? c + 1 : Math.max(0, c - 1)));
    if (next) setBurstKey((k) => k + 1);
    try {
      localStorage.setItem(storageKey, next ? '1' : '0');
    } catch { /* ignore */ }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={liked}
      aria-label={`${label} (${count})`}
      title={liked ? 'Thanks for loving Monad Pay!' : 'Show love for Monad Pay'}
      className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-all cursor-pointer select-none ${
        liked
          ? 'bg-pink-500/15 border-pink-400/40 text-pink-200 shadow-[0_0_20px_-6px_rgba(244,114,182,0.5)]'
          : 'bg-zinc-900/80 border-white/10 text-zinc-400 hover:text-zinc-200 hover:border-pink-400/30'
      } ${className}`}
    >
      <span className="relative w-4 h-4 flex items-center justify-center">
        {/* Burst splash particles */}
        {burstKey > 0 && liked && (
          <span key={burstKey} className="pointer-events-none absolute inset-0 flex items-center justify-center">
            {HEART_PARTICLES.map((p, i) => (
              <span
                key={i}
                className="w-1 h-1 rounded-full animate-heart-burst absolute"
                style={{
                  background: p.color,
                  '--tx': p.tx,
                  '--ty': p.ty,
                }}
              />
            ))}
          </span>
        )}

        <svg
          viewBox="0 0 24 24"
          className={`w-4 h-4 overflow-visible transition-transform duration-300 ${
            burstKey > 0 ? 'animate-squash-pop' : ''
          }`}
          key={`svg-${burstKey}-${liked}`}
        >
          <defs>
            <clipPath id={clipId}>
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
            </clipPath>
            <linearGradient id={`${clipId}-grad`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fb7185" />
              <stop offset="50%" stopColor="#f43f5e" />
              <stop offset="100%" stopColor="#e11d48" />
            </linearGradient>
          </defs>

          {/* Liquid rising wave inside heart clip */}
          <g clipPath={`url(#${clipId})`}>
            <g
              style={{
                transform: liked ? 'translateY(0px)' : 'translateY(22px)',
                transition: 'transform 0.55s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <path
                className="animate-liquid-wave"
                fill={`url(#${clipId}-grad)`}
                d="M0 3 Q6 0 12 3 T24 3 T36 3 T48 3 V26 H0 Z"
              />
            </g>
          </g>

          {/* Crisp outline */}
          <path
            d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
            fill="none"
            stroke={liked ? '#f472b6' : 'currentColor'}
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="font-mono text-[11px] tabular-nums">{count}</span>
    </button>
  );
}
