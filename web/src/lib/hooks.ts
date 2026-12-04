/* Small shared hooks for the modules. */
import { useSession } from '../auth/session';
import { useI18n } from '../i18n';
import { useList } from './data';
import type { MemberRec } from './types';
import type { PCtx } from '../print/templates';

export const useMembers = () => useList<MemberRec>('members', { sort: 'code' });

/** what every printable document needs: translations, the cooperative, its members */
export function usePCtx(): PCtx | null {
  const { t } = useI18n();
  const { tenant } = useSession();
  const members = useMembers();
  if (!tenant || !members.data) return null;
  return { t, tenant, members: members.data };
}

/** "Name (AR)" picker for catalog records */
export function useName() {
  const { pick } = useI18n();
  return (x?: { name?: string; name_ar?: string } | null) => (x ? pick(x.name, x.name_ar) : '—');
}
