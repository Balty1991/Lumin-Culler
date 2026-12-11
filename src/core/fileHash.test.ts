import { describe, it, expect } from 'vitest';
import { sha256Hex } from './fileHash';

describe('sha256Hex', () => {
  it('amprenta cunoscuta pentru "abc"', async () => {
    await expect(sha256Hex(new Blob(['abc']))).resolves.toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
  });

  it('amprenta cunoscuta pentru fisierul gol', async () => {
    await expect(sha256Hex(new Blob([]))).resolves.toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    );
  });

  it('acelasi continut, aceeasi amprenta; continut diferit, amprenta diferita', async () => {
    const a = await sha256Hex(new Blob(['poza-1']));
    const b = await sha256Hex(new Blob(['poza-1']));
    const c = await sha256Hex(new Blob(['poza-2']));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });
});
