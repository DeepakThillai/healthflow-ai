/**
 * StarRating — reusable star display + interactive picker.
 *
 * Display mode (interactive=false):  renders filled/half/empty stars from a number.
 * Pick mode   (interactive=true):    hover + click to select 1-5 stars.
 */
import { useState } from 'react';
import { Star } from 'lucide-react';
import { cn } from '@/lib/utils';

// ─── Display: read-only star row ──────────────────────────────────────────────
export function StarDisplay({
  rating,
  totalRatings,
  size = 14,
  showNumber = true,
  className,
}: {
  rating: number | null | undefined;
  totalRatings?: number | null;
  size?: number;
  showNumber?: boolean;
  className?: string;
}) {
  if (!rating) return null;

  const stars = [1, 2, 3, 4, 5];
  return (
    <span className={cn('inline-flex items-center gap-1', className)}>
      <span className="inline-flex items-center gap-0.5">
        {stars.map((s) => {
          const filled = rating >= s;
          const half = !filled && rating >= s - 0.5;
          return (
            <Star
              key={s}
              size={size}
              className={cn(
                'shrink-0',
                filled
                  ? 'fill-[hsl(28_76%_60%)] text-[hsl(28_76%_60%)]'
                  : half
                    ? 'fill-[hsl(28_76%_60%/.5)] text-[hsl(28_76%_60%)]'
                    : 'fill-transparent text-[hsl(var(--border))]',
              )}
            />
          );
        })}
      </span>
      {showNumber && (
        <span className="font-mono-ui text-[10px] font-bold text-[hsl(var(--foreground)/.65)]">
          {rating.toFixed(1)}
          {totalRatings != null && (
            <span className="font-normal text-[hsl(var(--muted-foreground))]">
              {' '}({totalRatings})
            </span>
          )}
        </span>
      )}
    </span>
  );
}

// ─── Picker: interactive 1-5 star selector ────────────────────────────────────
export function StarPicker({
  value,
  onChange,
  disabled = false,
  size = 24,
}: {
  value: number | null;
  onChange: (rating: number) => void;
  disabled?: boolean;
  size?: number;
}) {
  const [hovered, setHovered] = useState<number | null>(null);

  const active = hovered ?? value;

  return (
    <div
      className="inline-flex items-center gap-1"
      role="radiogroup"
      aria-label="Star rating"
      onMouseLeave={() => setHovered(null)}
    >
      {[1, 2, 3, 4, 5].map((s) => (
        <button
          key={s}
          type="button"
          role="radio"
          aria-checked={value === s}
          aria-label={`${s} star${s !== 1 ? 's' : ''}`}
          disabled={disabled}
          onClick={() => onChange(s)}
          onMouseEnter={() => !disabled && setHovered(s)}
          data-testid={`star-${s}`}
          className={cn(
            'focus-ring rounded transition-transform',
            !disabled && 'hover:scale-110 cursor-pointer',
            disabled && 'cursor-not-allowed opacity-60',
          )}
        >
          <Star
            size={size}
            className={cn(
              'transition-colors',
              (active ?? 0) >= s
                ? 'fill-[hsl(28_76%_60%)] text-[hsl(28_76%_60%)]'
                : 'fill-transparent text-[hsl(var(--border))] hover:text-[hsl(28_76%_60%/.6)]',
            )}
          />
        </button>
      ))}
    </div>
  );
}
