package com.luminculler.app.plugins

import com.getcapacitor.PluginCall
import java.util.concurrent.Executor
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException

/**
 * Un fir propriu pentru fiecare plugin, in loc de firul unic al Capacitor.
 *
 * DE CE. Toate apelurile de plugin ale unei aplicatii Capacitor trec printr-un
 * SINGUR fir — `HandlerThread("CapacitorPlugins")`, Bridge.java. Aplicatia asta
 * cere pe fiecare poza patru modele diferite, fiecare in propriul plugin, si
 * pana la auditul de dinaintea lansarii toate se asezau la coada pe firul ala.
 * De acolo venea paralelismul EFECTIV de 1,4 masurat din 4: partea de JS chiar
 * pornea patru poze deodata, dar partea nativa le executa aproape una cate una.
 * Nu procesorul era saturat — coada era.
 *
 * Un fir per plugin, nu un pool comun, si asta e alegerea importanta:
 *
 *  - modelele MediaPipe si ML Kit NU sunt sigure la apeluri concurente pe
 *    ACEEASI instanta (vezi si ReleasableModel.use, care serializeaza
 *    inferenta). Un fir per plugin da exact garantia de care au nevoie, fara
 *    lacate in plus si fara sa fie nevoie de cate o instanta per fir;
 *  - modele DIFERITE ruleaza acum chiar in paralel, ceea ce era tot rostul;
 *  - numarul de fire ramane marginit si previzibil (cate plugin-uri, atat),
 *    nu creste cu numarul de poze in zbor. Presiunea pe memorie si pe GPU —
 *    cauza confirmata a crash-urilor native de acum cateva runde — ramane
 *    plafonata de `nativeAnalysisConcurrency()` in partea de JS, exact ca
 *    inainte.
 *
 * Firele sunt "daemon": nu tin procesul viu daca aplicatia se inchide cu o
 * inferenta in curs.
 */
fun pluginExecutor(nume: String, fundal: Boolean = false): ExecutorService =
    Executors.newSingleThreadExecutor { r ->
        // Analiza galeriei rulează cu prioritate de fundal: raportul de blocaje (12 nov.)
        // arăta ecranul înghețat ~1 s exact cât rulau modelele (FaceMesh, ImageAnalysis,
        // OCR) — concurau de la egal la egal cu firul care desenează. Firele create de
        // modele din firul ăsta (XNNPACK, MediaPipe) moștenesc aceeași prioritate.
        Thread({
            if (fundal && !AnalysisPriority.plina) android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND)
            r.run()
        }, "Lumin-$nume").apply { isDaemon = true }
    }

/**
 * Ruleaza treaba unui `@PluginMethod` pe firul plugin-ului, nu pe cel al puntii.
 *
 * Orice exceptie devine un `call.reject` — pe un executor, o exceptie scapata
 * n-ar avea unde sa fie prinsa si ar lasa apelul din JS agatat pentru
 * totdeauna, in loc sa esueze. Capacitor accepta `resolve`/`reject` de pe orice
 * fir, deci nu e nevoie de nicio intoarcere pe firul puntii.
 */
fun ExecutorService.ruleaza(call: PluginCall, mesajEroare: String, treaba: () -> Unit) {
    // Un apel sosit dupa ce plugin-ul si-a oprit firul (activitatea distrusa, aplicatia in
    // inchidere) arunca RejectedExecutionException direct din execute — raportat in Play
    // (3.6.3) ca blocare a aplicatiei. Apelul esueaza curat, aplicatia nu cade.
    try {
        execute {
            try {
                treaba()
            } catch (e: Exception) {
                call.reject("$mesajEroare: ${e.message}", e)
            } catch (e: OutOfMemoryError) {
                // Nu e o Exception: scăpată de pe firul ăsta, închidea aplicația. O poză prea mare
                // pentru memoria rămasă (telefoane de 3-4 GB) pică singură, iar citirea merge mai departe.
                releaseBitmapCache()
                call.reject("$mesajEroare: memorie insuficientă")
            } catch (e: LinkageError) {
                // O metodă sau o bibliotecă nativă care lipsește pe telefonul ăsta: tot un eșec, nu o cădere.
                call.reject("$mesajEroare: ${e.message}")
            }
        }
    } catch (e: java.util.concurrent.RejectedExecutionException) {
        call.reject("$mesajEroare: plugin oprit", e)
    }
}

/**
 * Firul plugin-ului, pentru ascultătorii ML Kit. Răspunsul modelului poate sosi după ce plugin-ul
 * și-a oprit firul (activitatea închisă în timpul citirii); `execute` arunca atunci pe firul ML Kit,
 * unde n-o prinde nimeni, și aplicația cădea. Pagina care aștepta răspunsul nu mai există.
 */
fun ExecutorService.pentruAscultatori(): Executor = Executor { r ->
    try { execute(r) } catch (_: RejectedExecutionException) { }
}

/**
 * Oprește firul și închide modelul pe el, după treaba deja începută. Închis de pe firul principal
 * în timpul unei inferențe, modelul nativ dispărea de sub ea, iar procesul murea fără mesaj.
 */
fun ExecutorService.opresteSiInchide(inchide: () -> Unit) {
    runCatching { execute { runCatching { inchide() } } }
    shutdown()
}
