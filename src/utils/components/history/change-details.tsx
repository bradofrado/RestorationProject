import dayjs from 'dayjs';
import Link from 'next/link';
import { api, type RouterOutputs } from '~/utils/api';
import { getAuthorName } from '~/utils/change-author';
import { compareText, type TextPart } from '~/utils/compare-text';
import { getHistoryUrl } from '~/utils/types/history';
import Button from '../base/buttons/button';
import { ListSkeleton } from '../base/skeleton';
import { describeError, getErrorCode } from '../essay-editor/describe-error';

type Details = RouterOutputs['history']['getChange'];
type Entry = Details['entries'][number];

const SIDE_NAMES = { before: 'Before', after: 'After' };

/** The services explain why something is refused */
const describeRefusal = (error: unknown) =>
  ['CONFLICT', 'NOT_FOUND', 'BAD_REQUEST', 'FORBIDDEN'].includes(
    getErrorCode(error) ?? ''
  )
    ? (error as Error).message
    : describeError(error);

/** The old and new values of a change, with a button to undo it */
export const ChangeDetails = ({ id }: { id: string }) => {
  const { data: change, error } = api.history.getChange.useQuery(id);
  const undo = api.history.undoChange.useMutation();

  if (error) return <p role="alert">Could not load this change.</p>;
  if (!change) return <ListSkeleton rows={1} lines={3} />;

  return (
    <>
      {change.entries.map((entry) => (
        <EntryDetails
          key={entry.id}
          entry={entry}
          // Undo is simpler for a draft that did not change since
          canRestore={change.undo.type !== 'ready' || !change.mayUndo}
        />
      ))}
      <UndoStatus undo={change.undo} />
      {change.undo.type === 'ready' && change.mayUndo && (
        <Button
          mode="secondary"
          className="mt-3"
          disabled={undo.isLoading}
          onClick={() => undo.mutate(id)}
        >
          {change.isUndo ? 'Redo' : 'Undo'}
        </Button>
      )}
      {undo.error && (
        <p role="alert" className="mt-2 text-sm text-red">
          {describeRefusal(undo.error)}.
        </p>
      )}
    </>
  );
};

const UndoStatus = ({ undo }: { undo: Details['undo'] }) => {
  if (undo.type !== 'blocked') return null;
  if (!undo.laterChanges.length) {
    return (
      <p className="mt-3 text-sm">
        This cannot be undone, because it was changed since.
      </p>
    );
  }
  return (
    <div className="mt-3 text-sm">
      <p>This cannot be undone, because it was changed since:</p>
      <ul className="ml-5 list-disc">
        {undo.laterChanges.map((change) => (
          <li key={change.id}>
            {getAuthorName(change)} {change.summary},{' '}
            {dayjs(change.createdAt).format('MMMM D, YYYY, h:mm A')}
          </li>
        ))}
      </ul>
    </div>
  );
};

const EntryDetails = ({
  entry: { id, itemId, type, title, rows, versions },
  canRestore,
}: {
  entry: Entry;
  canRestore: boolean;
}) => (
  <article className="mb-3 rounded-md border border-rule p-3 text-sm">
    <div className="flex items-baseline justify-between gap-4">
      <h3 className="line-clamp-2 min-w-0 break-words font-medium">{title}</h3>
      <Link
        href={getHistoryUrl(
          type === 'event' || type === 'topic' ? type : 'essay',
          itemId
        )}
        className="shrink-0 underline underline-offset-4"
      >
        All its changes
      </Link>
    </div>
    {rows.length ? (
      <table className="mt-2 w-full table-fixed border-collapse text-left align-top">
        <thead>
          <tr className="text-grey">
            <th className="w-24 py-1 font-normal">
              <span className="sr-only">Field</span>
            </th>
            <th className="py-1 pr-3 font-normal">{SIDE_NAMES.before}</th>
            <th className="py-1 font-normal">{SIDE_NAMES.after}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, before, after }, i) => {
            const parts = compareText(before ?? '', after ?? '');
            return (
              <tr key={i} className="border-t border-rule align-top">
                <th scope="row" className="py-1 pr-2 font-normal text-grey">
                  {label}
                </th>
                <Value parts={parts.before} side="before" />
                <Value parts={parts.after} side="after" />
              </tr>
            );
          })}
        </tbody>
      </table>
    ) : (
      <p className="mt-2 text-grey">Nothing that people can see changed.</p>
    )}
    {canRestore && <RestoreButtons entryId={id} versions={versions} />}
  </article>
);

/** A value with what was removed from it, or added to it, marked */
const Value = ({
  parts,
  side,
}: {
  parts: TextPart[];
  side: keyof typeof SIDE_NAMES;
}) => {
  const Mark = side === 'before' ? 'del' : 'ins';
  const color = side === 'before' ? 'bg-red-200' : 'bg-green-200';
  return (
    <td className="whitespace-pre-wrap break-words py-1 pr-3">
      {parts.length ? (
        parts.map(({ text, isChanged }, i) =>
          isChanged ? (
            <Mark key={i} className={`rounded-sm no-underline ${color}`}>
              {/* A line break alone would not show */}
              {/^\n+$/.test(text) ? text.replace(/\n/g, '↵\n') : text}
            </Mark>
          ) : (
            <span key={i}>{text}</span>
          )
        )
      ) : (
        <span className="text-grey">None</span>
      )}
    </td>
  );
};

const RestoreButtons = ({
  entryId,
  versions,
}: {
  entryId: string;
  versions: Entry['versions'];
}) => {
  const restore = api.history.restoreEssayVersion.useMutation();
  if (!versions.length) return null;

  const onRestore = (side: Entry['versions'][number]) => {
    const isSure = window.confirm(
      'Replace the draft of this essay with this version? Readers see it once you publish it.'
    );
    if (isSure) restore.mutate({ entryId, side });
  };
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        <span>Restore this version:</span>
        {versions.map((side) => (
          <Button
            key={side}
            mode="secondary"
            aria-label={`Restore this version: ${SIDE_NAMES[side]}`}
            disabled={restore.isLoading}
            onClick={() => onRestore(side)}
          >
            {SIDE_NAMES[side]}
          </Button>
        ))}
      </div>
      {restore.data && (
        <p role="status" className="mt-2">
          The draft now has this version.{' '}
          <Link
            href={`/edit/essays?id=${restore.data.pageId}`}
            className="underline underline-offset-4"
          >
            Open the draft
          </Link>
        </p>
      )}
      {restore.error && (
        <p role="alert" className="mt-2 text-red">
          {describeRefusal(restore.error)}.
        </p>
      )}
    </div>
  );
};
