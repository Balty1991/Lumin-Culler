/**
 * lumin/trainInvite.ts
 * O singură invitație la antrenament pe sesiune (Muse val 17, D9): jocul de perechi de pe
 * ecranul de lucru, pasul „antrenează AI-ul” din cardul primei priviri și pauza din citirea
 * întreagă cereau același lucru de trei ori în primele 10 minute. Prima care apare câștigă;
 * celelalte tac până la sesiunea următoare (antrenamentul rămâne oricând la îndemână în Setări).
 */
let invited = false;
export function noteTrainingInvite(): void { invited = true; }
export function trainingInvitedThisSession(): boolean { return invited; }
/** Doar pentru teste. */
export function resetTrainingInvite(): void { invited = false; }
