'use client';

import { useState } from 'react';
import { MCP_ADDRESS } from '~/utils/types/contribute';

export const CopyAddress = () => {
  const [message, setMessage] = useState('');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(MCP_ADDRESS);
      setMessage('Copied');
    } catch {
      setMessage('Could not copy. Select the address and copy it yourself.');
    }
  };

  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <code className="flex min-h-[44px] min-w-0 items-center break-all border border-rule bg-white px-4 py-2 text-[15px]">
          {MCP_ADDRESS}
        </code>
        <button
          type="button"
          onClick={() => void copy()}
          className="min-h-[44px] bg-ink px-5 font-semibold text-white hover:bg-primary-dark focus-visible:outline-ink"
        >
          Copy address
        </button>
      </div>
      <p role="status" className="mt-2 min-h-[24px] text-[15px] text-grey">
        {message}
      </p>
    </div>
  );
};
