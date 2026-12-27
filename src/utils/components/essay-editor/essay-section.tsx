import { ChevronDown } from 'lucide-react';
import { type ReactNode } from 'react';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '../base/collapsible';

interface EssaySectionProps {
  title: string;
  children: ReactNode;
}

/** Settings of an essay, closed until someone needs them */
export const EssaySection = ({ title, children }: EssaySectionProps) => (
  <Collapsible className="rounded-md border border-rule">
    <CollapsibleTrigger className="group flex min-h-[44px] w-full items-center justify-between gap-3 rounded-md px-4 py-2.5 text-left text-sm font-medium hover:bg-tint">
      {title}
      <ChevronDown
        aria-hidden
        className="size-4 shrink-0 text-grey transition-transform duration-200 group-data-[state=open]:rotate-180 motion-reduce:transition-none"
      />
    </CollapsibleTrigger>
    {/* Closing must not lose unsaved details, or an invite link shown once */}
    <CollapsibleContent forceMount>
      <div className="px-4 pb-4 pt-2">{children}</div>
    </CollapsibleContent>
  </Collapsible>
);
