/**
 * lumin/sortCount.ts
 * „10 poze” pe buton, apoi „1 din 11” în sortare: pachetul aduce lângă fiecare poză și celelalte cadre ale
 * seriei ei, iar contorul le număra și pe ele. Contorul merge acum doar după pozele promise; un cadru adus
 * lângă ele poartă numărul pozei lui (banda de sub poză arată unde ești în serie). O singură regulă, deci
 * orice buton care spune câte poze deschide spune același număr ca sortarea.
 */
export function sortCount(asked: readonly string[], queue: readonly string[], index: number): { at: number; total: number } {
  const want = new Set(asked);
  let at = 0, total = 0;
  queue.forEach((id, i) => { if (want.has(id)) { total++; if (i <= index) at++; } });
  // Pachetul reluat poate avea doar cadre vecine rămase: atunci se numără ele.
  if (!total) return { at: Math.min(index + 1, queue.length), total: queue.length };
  return { at: Math.max(1, at), total };
}
