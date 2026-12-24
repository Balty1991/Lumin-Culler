import type { ReactNode } from 'react';
import { Icon } from './icons';

/**
 * lumin/CleanRow.tsx
 * Un rând din listele de jos ale Curățeniei: iconiță, titlu, un rând sub el, cifra și săgeata, toate
 * pe aceleași coloane. Înlocuiește cutiile cu butoane mici centrate (raportat cu filmare).
 */
export function CleanRow({ icon, title, sub, value, onClick, disabled }: {
  icon?: string; title: ReactNode; sub?: ReactNode; value?: ReactNode; onClick: () => void; disabled?: boolean;
}) {
  return (
    <button type="button" className="v40v-row" disabled={disabled} onClick={onClick}>
      {icon && <Icon name={icon as 'broom'} size={20} />}
      <span className="v40v-text"><b>{title}</b>{sub && <small>{sub}</small>}</span>
      {value !== undefined && <span className={typeof value === 'string' && !/\d/.test(value) ? 'v40v-value is-word' : 'v40v-value'}>{value}</span>}
      <i className="v40v-go" aria-hidden="true">›</i>
    </button>
  );
}
