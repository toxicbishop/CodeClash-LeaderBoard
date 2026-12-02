'use client';

import type { ComponentProps } from 'react';
import { Button } from '@/components/ui/button';

export function HomeContestButton({
  onClick,
  ...props
}: ComponentProps<typeof Button>) {
  const scrollToContest = () => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('contest')?.scrollIntoView({
      behavior: prefersReducedMotion ? 'instant' : 'smooth',
    });
  };

  return (
    <Button
      type="button"
      onClick={(event) => {
        scrollToContest();
        onClick?.(event);
      }}
      {...props}
    />
  );
}
