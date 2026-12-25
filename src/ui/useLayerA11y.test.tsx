import { act, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { useLayerA11y } from './useLayerA11y';

let again: () => void;
function Layer() {
  const [, tick] = useState(0);
  again = () => tick(n => n + 1);
  const layer = useLayerA11y<HTMLDivElement>();
  // Ref scris pe loc, ca în vizualizator: o funcție nouă la fiecare redesenare.
  return <div ref={el => { layer(el); }} data-testid="strat"><input aria-label="nume" /></div>;
}

describe('useLayerA11y', () => {
  it('redesenarea stratului nu ia focusul din câmpul în care se scrie', async () => {
    render(<Layer />);
    expect(document.activeElement).toBe(screen.getByTestId('strat'));
    screen.getByLabelText('nume').focus();
    await act(async () => { again(); });
    expect(document.activeElement).toBe(screen.getByLabelText('nume'));
  });
  it('la închidere focusul revine și pagina se citește din nou', async () => {
    const back = document.createElement('button'); document.body.append(back); back.focus();
    const { unmount } = render(<Layer />);
    expect(back.getAttribute('aria-hidden')).toBe('true');
    unmount();
    await act(async () => {});
    expect(back.hasAttribute('aria-hidden')).toBe(false);
    expect(document.activeElement).toBe(back);
    back.remove();
  });
});
