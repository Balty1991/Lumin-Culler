import { useState } from 'react';
import { readReasons, rulesFrom, rulesOff, setRuleOff, type ReasonRule } from '../core/learning/reasons';
import { useTr } from './context';

/**
 * lumin/LearnedRules.tsx
 * „Ce am reținut din motivele tale”: regulile ieșite din „De ce?”, pe înțeles, fiecare cu întrerupătorul ei.
 * Fără nicio regulă nu apare nimic.
 */
export function LearnedRules() {
  const tr = useTr();
  const [off, setOff] = useState(rulesOff);
  const [rules] = useState(() => rulesFrom(readReasons()));
  if (!rules.length) return null;
  const toggle = (r: ReasonRule) => { setRuleOff(r, !off.has(r)); setOff(rulesOff()); };
  return (
    <section className="v38-ai-block">
      <h3>{tr('v41.rule.title')}</h3>
      {rules.map(r => (
        <button key={r} className="lx-row button" role="switch" aria-checked={!off.has(r)} onClick={() => toggle(r)}>
          <span><b>{tr(`v41.rule.${r}`)}</b><small>{tr(`v41.rule.${r}.sub`)}</small></span>
          <span className={off.has(r) ? 'lx-pill' : 'lx-pill ok'}>{tr(off.has(r) ? 'lx.switch.off' : 'lx.switch.on')}</span>
        </button>
      ))}
    </section>
  );
}
