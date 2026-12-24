import { useState } from 'react';
import { isNativeMediaLibraryAvailable } from '../core/nativeMediaLibrary';
import { useTr } from './context';
import { Icon } from './icons';

/**
 * lumin/CloudNote.tsx
 * Înainte de primele ștergeri: ce se poate întâmpla cu copia din Google Photos. Plângere frecventă la
 * aplicațiile de curățenie („am șters, dar poza e tot acolo” sau invers). Nu promitem un rezultat, fiindcă
 * depinde de setările omului. Rămâne până apasă „Am înțeles”.
 */
const KEY = 'lx.cloudNoteSeen';
export function cloudNoteSeen(): boolean { try { return localStorage.getItem(KEY) === '1'; } catch { return true; } }

export function CloudNote() {
  const tr = useTr();
  const [seen, setSeen] = useState(cloudNoteSeen);
  if (seen || !isNativeMediaLibraryAvailable()) return null;
  return (
    <div className="v38-cloudnote" role="note">
      <Icon name="trash" size={18} />
      <p>{tr('v38.cloud.note')}</p>
      <button type="button" onClick={e => { e.stopPropagation(); try { localStorage.setItem(KEY, '1'); } catch { /* fără stocare */ } setSeen(true); }}>{tr('v38.cloud.ok')}</button>
    </div>
  );
}
