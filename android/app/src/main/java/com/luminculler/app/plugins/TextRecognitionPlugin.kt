package com.luminculler.app.plugins

import android.graphics.Bitmap
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.luminculler.app.ReleasableModel
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions

/**
 * Analiza AI nativa (Faza 5) — recunoastere de text (OCR) cu Google ML Kit
 * (script Latin, acopera romana), bundle-uit direct in APK (ca FaceDetectionPlugin,
 * Faza 1) — offline imediat, fara Play Services.
 *
 * Scop: textul dens/aliniat e un semnal puternic ca o poza e de fapt un
 * document/o captura de ecran, nu o poza reala — exact bug-ul reparat mai
 * devreme in sesiune (documente aprobate automat, pentru ca nici COCO nici
 * ImageNet nu recunosc "document"). `textCoverage` (fractiunea din cadru
 * acoperita de cutii de text) e semnalul derivat gata pentru o faza viitoare
 * de conectare la decidePhotoStatus — NECONECTAT inca, la fel ca restul
 * plugin-urilor native.
 */
@CapacitorPlugin(name = "TextRecognition")
class TextRecognitionPlugin : Plugin() {
    /**
     * Firul propriu al acestui plugin. Vezi PluginWork.kt: toate apelurile de
     * plugin treceau printr-un singur fir al Capacitor, si de acolo venea
     * paralelismul efectiv de 1,4 din 4 masurat pe telefon.
     */
    private val executor = pluginExecutor("TextRecognition", fundal = true)
    private val ascultatori = executor.pentruAscultatori()

    override fun handleOnDestroy() {
        executor.opresteSiInchide { recognizerHolder.release() }
        super.handleOnDestroy()
    }


    /** Vezi ModelRegistry. Detectoarele ML Kit sunt ASINCRONE, deci
     *  eliberarea se leaga de terminarea inferentei (addOnCompleteListener),
     *  nu de intoarcerea functiei: inchiderea unui detector in timp ce
     *  ruleaza pe alt fir e un crash, nu o exceptie prinsa. */
    private val recognizerHolder = ReleasableModel({ TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS) }, { it.close() })

    @PluginMethod
    fun detectText(call: PluginCall) {
        // Vezi PluginWork.kt: decodarea imaginii si trimiterea catre model pleaca
        // de pe firul unic al puntii. Ascultatorii Task-ului primesc si ei
        // `executor` mai jos — fara el ruleaza pe firul PRINCIPAL, adica exact
        // peste WebView.
        executor.ruleaza(call, "Text recognition failed") { detectTextLaFir(call) }
    }

    /** Corpul lui `detectText`, pe firul plugin-ului. */
    private fun detectTextLaFir(call: PluginCall) {
        // Preferam `imageUri` (fara nicio imagine peste punte); `imageBase64`
        // ramane pentru pozele care nu vin din galerie. Vezi BitmapUtils.kt.
        val bitmap: Bitmap = resolveInputBitmap(context, call) ?: return

        val image = InputImage.fromBitmap(bitmap, 0)
        CrashLog.pas(">TextRecognition")
        recognizerHolder.beginUse().process(image)
            .addOnCompleteListener(ascultatori) { recognizerHolder.endUse(); CrashLog.pas("<TextRecognition") }
            .addOnSuccessListener(ascultatori) { text ->
                val blocksArray = JSArray()
                val frameArea = (bitmap.width * bitmap.height).toDouble()
                var textArea = 0.0
                for (block in text.textBlocks) {
                    val box = block.boundingBox ?: continue
                    val blockObj = JSObject()
                    blockObj.put("text", block.text)
                    val boxObj = JSObject()
                    boxObj.put("left", box.left)
                    boxObj.put("top", box.top)
                    boxObj.put("width", box.width())
                    boxObj.put("height", box.height())
                    blockObj.put("box", boxObj)
                    blocksArray.put(blockObj)
                    textArea += (box.width() * box.height()).toDouble()
                }
                val result = JSObject()
                result.put("blocks", blocksArray)
                // Aproximare simpla (suma ariilor cutiilor, NU o uniune reala) —
                // suficient de precisa cat timp cutiile de text nu se suprapun
                // semnificativ, ceea ce e cazul tipic la OCR.
                result.put("textCoverage", if (frameArea > 0) (textArea / frameArea).coerceIn(0.0, 1.0) else 0.0)
                call.resolve(result)
                // Eliberat ABIA aici, dupa ce s-au citit latimea si inaltimea de
                // mai sus. E cea mai mare imagine din toata aplicatia: OCR-ul e
                // singurul model care chiar are nevoie de pixeli (text mic pe un
                // bon/o captura de ecran), deci primeste poza la 2560 px — vreo
                // 20 MB, fata de ~5 MB cat primesc celelalte la 1280. Nu vine
                // din cache (vezi sePastreazaInCache in BitmapUtils.kt: nimeni
                // n-o cere a doua oara), deci recycleIfOwned chiar o elibereaza,
                // pe loc, in loc s-o lase in seama colectorului — exact memoria
                // pe care o masoara Play.
                recycleIfOwned(bitmap)
            }
            .addOnFailureListener(ascultatori) { e ->
                recycleIfOwned(bitmap)
                call.reject("Text recognition failed: ${e.message}", e)
            }
    }
}
