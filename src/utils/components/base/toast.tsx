'use client';

import { useCallback, useEffect, useState } from 'react';

const SHOWN_FOR_MS = 3000;

/** A short message at the bottom of the window, which goes away by itself */
export const useToast = () => {
  // An object, so that the same message again starts the time over
  const [shown, setShown] = useState<{ message: string }>();

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(undefined), SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  const showToast = useCallback((message: string) => setShown({ message }), []);

  // Always there, because screen readers only read changes to a status
  const toast = (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
    >
      {shown && (
        <p className="border border-band-line bg-ink px-5 py-3 text-[15px] font-semibold text-white shadow-lg">
          {shown.message}
        </p>
      )}
    </div>
  );

  return { toast, showToast };
};
