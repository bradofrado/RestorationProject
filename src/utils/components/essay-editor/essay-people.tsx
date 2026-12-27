import { type EssayRole } from '@prisma/client';
import dayjs from 'dayjs';
import { type FormEvent, useId, useState } from 'react';
import { api, type RouterOutputs } from '~/utils/api';
import {
  ESSAY_ROLE_NAMES,
  ESSAY_ROLES,
  getInviteUrl,
  INVITE_ROLES,
} from '~/utils/essay-access';
import Button from '../base/buttons/button';
import { ListSkeleton } from '../base/skeleton';
import { SelectDropdown } from '../base/select-dropdown';
import { describeError } from './describe-error';

type People = RouterOutputs['essayPeople']['list'];

const getRoleItems = <T extends EssayRole>(roles: readonly T[]) =>
  roles.map((id) => ({ id, name: ESSAY_ROLE_NAMES[id] }));

/** Where owners decide who can open an essay */
export const EssayPeople = ({ pageId }: { pageId: string }) => {
  const { client } = api.useUtils();
  // Mutation hooks load every query again, which would disturb the editor
  const query = api.essayPeople.list.useQuery(pageId);
  const [error, setError] = useState<string>();
  const [isBusy, setIsBusy] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    setIsBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (error) {
      setError(`That did not work. ${describeError(error)}.`);
    }
    await query.refetch();
    setIsBusy(false);
  };

  if (query.error) return <p role="alert">Could not load the people.</p>;
  if (!query.data) return <ListSkeleton rows={2} lines={1} />;
  const { members, invites } = query.data;

  return (
    <div className="text-sm">
      {!members.length && (
        <p className="text-grey">Only admins can open this essay.</p>
      )}
      <ul className="divide-y divide-rule">
        {members.map((member) => (
          <MemberItem
            key={member.id}
            member={member}
            isBusy={isBusy}
            onChangeRole={(role) =>
              void run(() =>
                client.essayPeople.changeRole.mutate({
                  pageId,
                  userId: member.id,
                  role,
                })
              )
            }
            onRemove={() => {
              if (!window.confirm(`Remove ${member.name} from this essay?`)) {
                return;
              }
              void run(() =>
                client.essayPeople.remove.mutate({ pageId, userId: member.id })
              );
            }}
          />
        ))}
        {invites.map(({ id, email, role, expiresAt }) => (
          <li
            key={id}
            className="flex flex-wrap items-center justify-between gap-2 py-2"
          >
            <span className="min-w-0 break-words">
              {email}{' '}
              <span className="text-grey">
                invited as {ESSAY_ROLE_NAMES[role].toLowerCase()}, until{' '}
                {dayjs(expiresAt).format('MMMM D')}
              </span>
            </span>
            <Button
              mode="secondary"
              disabled={isBusy}
              aria-label={`Revoke the invite for ${email}`}
              onClick={() =>
                void run(() =>
                  client.essayPeople.revokeInvite.mutate({
                    pageId,
                    inviteId: id,
                  })
                )
              }
            >
              Revoke
            </Button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-2 text-red">
          {error}
        </p>
      )}
      <InviteForm
        isBusy={isBusy}
        onInvite={async (input) => {
          let token: string | undefined;
          await run(async () => {
            ({ token } = await client.essayPeople.invite.mutate({
              pageId,
              ...input,
            }));
          });
          return token;
        }}
      />
    </div>
  );
};

const MemberItem = ({
  member: { name, email, role },
  isBusy,
  onChangeRole,
  onRemove,
}: {
  member: People['members'][number];
  isBusy: boolean;
  onChangeRole: (role: EssayRole) => void;
  onRemove: () => void;
}) => (
  <li className="flex flex-wrap items-center justify-between gap-2 py-2">
    <span className="min-w-0 break-words">
      <span className="font-medium">{name}</span>{' '}
      <span className="text-grey">{email}</span>
    </span>
    <span className="flex items-center gap-2">
      <SelectDropdown
        label={`Role of ${name} in this essay`}
        disabled={isBusy}
        value={role}
        items={getRoleItems(ESSAY_ROLES)}
        onChange={onChangeRole}
      />
      <Button
        mode="secondary"
        disabled={isBusy}
        aria-label={`Remove ${name}`}
        onClick={onRemove}
      >
        Remove
      </Button>
    </span>
  </li>
);

interface InviteFormProps {
  isBusy: boolean;
  /** Gives nothing when it did not work */
  onInvite: (input: {
    email: string;
    role: (typeof INVITE_ROLES)[number];
  }) => Promise<string | undefined>;
}

const InviteForm = ({ isBusy, onInvite }: InviteFormProps) => {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<(typeof INVITE_ROLES)[number]>('EDITOR');
  const [created, setCreated] = useState<{ email: string; link: string }>();
  const [isCopied, setIsCopied] = useState(false);
  const linkId = useId();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCreated(undefined);
    setIsCopied(false);
    const token = await onInvite({ email, role });
    if (!token) return;
    const link = new URL(getInviteUrl(token), window.location.origin).href;
    setCreated({ email, link });
    setEmail('');
  };

  return (
    <>
      <form
        onSubmit={(e) => void onSubmit(e)}
        className="mt-3 flex flex-wrap items-end gap-2 font-medium"
      >
        <label className="min-w-0 grow">
          Invite by email
          <input
            type="email"
            required
            maxLength={320}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-1.5 text-sm font-normal"
          />
        </label>
        <div>
          <span aria-hidden className="mb-1 block">
            As
          </span>
          <SelectDropdown
            label="Invite as"
            value={role}
            items={getRoleItems(INVITE_ROLES)}
            onChange={setRole}
          />
        </div>
        <Button type="submit" disabled={isBusy}>
          Create link
        </Button>
      </form>
      {created && (
        <div role="status" className="mt-3 rounded-md bg-tint p-3">
          <label htmlFor={linkId}>
            Send this link to {created.email}. It works once, for 14 days, and
            is not shown again.
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id={linkId}
              readOnly
              value={created.link}
              onFocus={(e) => e.target.select()}
              className="min-w-0 grow rounded-md border border-gray-300 px-3 py-1.5 text-sm"
            />
            <Button
              mode="secondary"
              onClick={() =>
                void navigator.clipboard
                  .writeText(created.link)
                  .then(() => setIsCopied(true))
              }
            >
              {isCopied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </div>
      )}
    </>
  );
};
