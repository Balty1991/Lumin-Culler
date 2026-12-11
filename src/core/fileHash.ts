/**
 * core/fileHash.ts
 *
 * Amprenta criptografica a fisierului intreg (SHA-256), pentru copiile
 * identice. dHash-ul spune „pozele ARATA la fel"; SHA-256 spune „fisierul e
 * ACELASI, octet cu octet". Pentru propuneri de stergere, a doua afirmatie e
 * cea care nu are voie sa greseasca niciodata — de aici exista modulul asta.
 *
 * Nu arunca niciodata: un fisier ilizibil sau un mediu fara crypto.subtle
 * dau `null` („nu stim"), iar codul care consuma amprenta trateaza lipsa ei
 * ca pe o necunoscuta, nu ca pe o potrivire.
 */

export async function sha256Hex(source: Blob): Promise<string | null> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return null;
    const buf = await source.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', buf);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}
