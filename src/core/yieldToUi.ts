/** Cedează firul principal: atingerile și desenarea ecranului trec înaintea feliei următoare de calcul. */
export function yieldToUi(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}
