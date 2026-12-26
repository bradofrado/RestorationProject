import * as Popover from '@radix-ui/react-popover';
import { useId, useState } from 'react';
import { isWebLink } from '~/utils/essay-document/schema';
import Button from '../base/buttons/button';
import { type FootnoteForm } from './footnote-context';

interface FootnotePopupProps {
  form: FootnoteForm;
  onClose: () => void;
}

const inputClass =
  'mt-1 w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm text-gray-900';

export const FootnotePopup = ({ form, onClose }: FootnotePopupProps) => {
  const [link, setLink] = useState(form.footnote.link);
  const [note, setNote] = useState(form.footnote.note ?? '');
  const [hasError, setHasError] = useState(false);
  const errorId = useId();

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isWebLink(link.trim())) {
      setHasError(true);
      return;
    }
    onClose();
    form.onSave({ link: link.trim(), note: note.trim() });
  };

  return (
    <Popover.Root open onOpenChange={(isOpen) => !isOpen && onClose()}>
      <Popover.Anchor
        virtualRef={{ current: { getBoundingClientRect: form.getRect } }}
      />
      <Popover.Portal>
        <Popover.Content
          aria-label="Footnote"
          sideOffset={6}
          collisionPadding={8}
          onCloseAutoFocus={(e) => e.preventDefault()}
          className="z-50 w-80 max-w-[calc(100vw-16px)] rounded-md border border-gray-300 bg-white p-3 font-sans shadow-lg"
        >
          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <label className="text-sm font-medium text-gray-900">
              Link
              <input
                className={inputClass}
                value={link}
                onChange={(e) => {
                  setLink(e.target.value);
                  setHasError(false);
                }}
                placeholder="https://"
                aria-invalid={hasError}
                aria-describedby={hasError ? errorId : undefined}
              />
            </label>
            {hasError && (
              <p id={errorId} role="alert" className="text-sm text-red">
                Enter a link that starts with https:// or http://
              </p>
            )}
            <label className="text-sm font-medium text-gray-900">
              Note
              <textarea
                className={inputClass}
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>
            <div className="flex gap-2">
              <Button type="submit">
                {form.onDelete ? 'Update' : 'Add footnote'}
              </Button>
              {form.onDelete && (
                <Button
                  type="button"
                  mode="secondary"
                  onClick={() => {
                    onClose();
                    form.onDelete?.();
                  }}
                >
                  Delete
                </Button>
              )}
            </div>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
};
