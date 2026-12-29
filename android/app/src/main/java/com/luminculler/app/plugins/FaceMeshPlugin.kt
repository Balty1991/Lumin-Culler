package com.luminculler.app.plugins

import android.graphics.Bitmap
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.luminculler.app.ReleasableModel
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.core.Delegate
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.facelandmarker.FaceLandmarker

private const val MODEL_FILE = "face_landmarker.task"
// Pozele de grup (tinta principala a aplicatiei) au nevoie de mai mult decat 1
// fata — exemplele oficiale Google folosesc 1 (caz de utilizare selfie);
// acelasi ordin de marime ca detector.maxDetected din faceAnalysis.worker.ts (15).
private const val MAX_FACES = 15

/**
 * Semnale fine de fata (zambet autentic/emotie aproximata/contact vizual),
 * port catre MediaPipe Face Landmarker + formulele din FaceMeshMath.kt.
 * Apelat din src/core/nativeAnalysis.ts (orchestratorul pipeline-ului de
 * analiza pe Android), doar cand exista cel putin o fata detectata.
 */
@CapacitorPlugin(name = "FaceMesh")
class FaceMeshPlugin : Plugin() {
    /**
     * Firul propriu al acestui plugin. Vezi PluginWork.kt: toate apelurile de
     * plugin treceau printr-un singur fir al Capacitor, si de acolo venea
     * paralelismul efectiv de 1,4 din 4 masurat pe telefon.
     */
    private val executor = pluginExecutor("FaceMesh", fundal = true)

    /**
     * Firul pentru ce așteaptă omul CHIAR ACUM („Trimite protejat”): prioritate normală și în afara
     * cozii de mai sus. Pe firul de fundal, cele trei căutări stăteau după analiza galeriei și rulau
     * pe nucleele mici: 8–9 secunde cu butonul blocat (filmare, 25 dec.).
     */
    private val acum = pluginExecutor("FaceMeshAcum")

    override fun handleOnDestroy() {
        executor.opresteSiInchide { faceLandmarkerHolder.release() }
        acum.opresteSiInchide { quickHolder.release() }
        super.handleOnDestroy()
    }


    /** Vezi ModelRegistry: `by lazy` nu se poate reseta, iar modelul asta
     *  tinea greutatile in memorie nativa si cat timp aplicatia statea in
     *  fundal — exact ce masoara Play ca Anonymous RSS. */
    private fun createLandmarker(delegate: Delegate): FaceLandmarker {
        val baseOptions = BaseOptions.builder()
            .setModelAssetPath(MODEL_FILE)
            .setDelegate(delegate)
            .build()
        val options = FaceLandmarker.FaceLandmarkerOptions.builder()
            .setBaseOptions(baseOptions)
            .setNumFaces(MAX_FACES)
            .setOutputFaceBlendshapes(true)
            .setOutputFacialTransformationMatrixes(true)
            .setRunningMode(RunningMode.IMAGE)
            .build()
        return FaceLandmarker.createFromOptions(context, options)
    }

    // Procesorul, nu placa video: aceeași placă desenează și ecranul aplicației. Raportul de
    // blocaje din 12 nov. (cu Long Animation Frames) arăta cadre de ~900 ms în care codul
    // aplicației rula doar ~90 ms — ecranul aștepta după placa video, ocupată de modele.
    // Modelele sunt mici și rulează oricum cu prioritate de fundal.
    private val faceLandmarkerHolder = ReleasableModel<FaceLandmarker>({ createLandmarker(Delegate.CPU) }, { it.close() })

    /**
     * Instanță separată, creată pe firul `acum` (firele modelului moștenesc prioritatea lui) și fără
     * expresii și matrici: aici contează doar UNDE sunt fețele. Se închide după căutare, nu stă în memorie.
     */
    private val quickHolder = ReleasableModel<FaceLandmarker>({
        FaceLandmarker.createFromOptions(context, FaceLandmarker.FaceLandmarkerOptions.builder()
            .setBaseOptions(BaseOptions.builder().setModelAssetPath(MODEL_FILE).setDelegate(Delegate.CPU).build())
            .setNumFaces(MAX_FACES)
            .setRunningMode(RunningMode.IMAGE)
            .build())
    }, { it.close() })

    /**
     * Doar casetele fețelor, repede, într-un singur apel: `whole` = și poza întreagă, `grid` = bucăți pe
     * latură (0, 2, 3), `last` = nu mai urmează altă căutare, modelul se poate închide. `sharp` = și
     * fețele din profil sau departe (SharpFaces), pe poza întreagă și pe bucăți 2×2.
     */
    @PluginMethod
    fun findFaces(call: PluginCall) {
        acum.ruleaza(call, "Face search failed") {
            try {
                val bitmap: Bitmap = resolveInputBitmap(context, call) ?: return@ruleaza
                val grid = (call.getInt("grid", 0) ?: 0).coerceIn(0, 3)
                val kept = mutableListOf<DoubleArray>()
                if (call.getBoolean("whole", true) == true) boxesInto(bitmap, 0, 0, kept)
                if (grid >= 2) forEachTile(bitmap, grid) { tile, x, y -> boxesInto(tile, x, y, kept) }
                // Dacă modelul acesta nu pornește, rămân fețele de mai sus, nu cade toată căutarea.
                if (call.getBoolean("sharp", false) == true) runCatching { sharpInto(bitmap, kept) }
                val faces = JSArray()
                for (b in kept) {
                    val box = JSObject()
                    box.put("left", b[0])
                    box.put("top", b[1])
                    box.put("width", b[2] - b[0])
                    box.put("height", b[3] - b[1])
                    faces.put(JSObject().put("boundingBox", box))
                }
                call.resolve(packed(faces, bitmap))
            } finally {
                if (call.getBoolean("last", true) == true) quickHolder.release()
            }
        }
    }

    private fun sharpInto(bitmap: Bitmap, kept: MutableList<DoubleArray>) {
        SharpFaces(context).use { sharp ->
            fun keep(b: DoubleArray, x: Int, y: Int) {
                val box = doubleArrayOf(b[0] + x, b[1] + y, b[2] + x, b[3] + y)
                if (kept.none { centerInside(box, it) || centerInside(it, box) }) kept.add(box)
            }
            for (b in sharp.find(bitmap)) keep(b, 0, 0)
            forEachTile(bitmap, 2) { tile, x, y ->
                for (b in sharp.find(tile)) if (!YuNetMath.cutByTile(b, tile.width, tile.height, x, y, bitmap.width, bitmap.height)) keep(b, x, y)
            }
        }
    }

    private fun boxesInto(img: Bitmap, offX: Int, offY: Int, kept: MutableList<DoubleArray>) {
        val result = quickHolder.use { it.detect(BitmapImageBuilder(img).build()) } ?: return
        for (points in result.faceLandmarks()) {
            val box = doubleArrayOf(
                offX + points.minOf { it.x() }.toDouble() * img.width, offY + points.minOf { it.y() }.toDouble() * img.height,
                offX + points.maxOf { it.x() }.toDouble() * img.width, offY + points.maxOf { it.y() }.toDouble() * img.height
            )
            if (kept.none { centerInside(box, it) || centerInside(it, box) }) kept.add(box)
        }
    }

    @PluginMethod
    fun analyzeFaceMesh(call: PluginCall) {
        // Decodarea imaginii SI inferenta pleaca amandoua de pe firul puntii —
        // vezi PluginWork.kt. `resolveInputBitmap` respinge singur apelul cand
        // nu are ce decoda, deci un `return@ruleaza` gol e raspunsul complet.
        executor.ruleaza(call, "Face mesh analysis failed") {
            val bitmap: Bitmap = resolveInputBitmap(context, call) ?: return@ruleaza
            // `grid`: în câte bucăți pe latură se caută (0 = poza întreagă). `tiles` e forma veche, 3×3.
            val grid = (call.getInt("grid", 0) ?: 0).coerceIn(0, 3)
            call.resolve(when {
                grid >= 2 -> analyzeTiled(bitmap, grid)
                call.getBoolean("tiles", false) == true -> analyzeTiled(bitmap, 3)
                else -> analyze(bitmap)
            })
        }
    }

    private fun analyze(bitmap: Bitmap): JSObject {
        val facesArray = JSArray()
        detectInto(bitmap, 0, 0, facesArray, null)
        return packed(facesArray, bitmap)
    }

    private fun packed(facesArray: JSArray, bitmap: Bitmap): JSObject {
        val out = JSObject()
        out.put("faces", facesArray)
        // Dimensiunile pe care s-au masurat casetele — partea de JS le
        // normalizeaza cu ele, exact ca la FaceDetection. Pe calea cu URI,
        // bitmap-ul poate fi subesantionat, deci nu se pot presupune.
        out.put("imageWidth", bitmap.width)
        out.put("imageHeight", bitmap.height)
        return out
    }

    /**
     * Fețele mici (oameni în picioare, în cadru întreg): detectorul din FaceLandmarker e făcut
     * pentru fețe apropiate și nu le vede (raportat: doi copii cu Moș Crăciun, „nu li se văd
     * fețele”). Aici poza se caută pe bucăți suprapuse, fiecare mărită de model la intrarea lui:
     * 2×2 de câte 60% (o familie în cadru: măsurat, întreaga vedea 2 din 4 fețe, bucățile pe toate)
     * sau 3×3 de câte 40% (oameni departe). O față văzută în două bucăți se păstrează o singură dată.
     */
    private fun analyzeTiled(bitmap: Bitmap, grid: Int): JSObject {
        val facesArray = JSArray()
        val kept = mutableListOf<DoubleArray>() // casete [stânga, sus, dreapta, jos] în pixeli
        forEachTile(bitmap, grid) { tile, x, y -> detectInto(tile, x, y, facesArray, kept) }
        return packed(facesArray, bitmap)
    }

    /** Bucățile suprapuse ale pozei, pe rând, cu locul fiecăreia; eliberate după folosire. */
    private inline fun forEachTile(bitmap: Bitmap, grid: Int, treaba: (Bitmap, Int, Int) -> Unit) {
        val part = if (grid == 2) 0.6 else 0.4
        val tw = (bitmap.width * part).toInt().coerceAtLeast(1)
        val th = (bitmap.height * part).toInt().coerceAtLeast(1)
        for (row in 0 until grid) for (col in 0 until grid) {
            val x = ((bitmap.width - tw) * col / (grid - 1).toDouble()).toInt()
            val y = ((bitmap.height - th) * row / (grid - 1).toDouble()).toInt()
            val tile = Bitmap.createBitmap(bitmap, x, y, tw, th)
            try { treaba(tile, x, y) } finally { if (tile !== bitmap) tile.recycle() }
        }
    }

    /** Centrul casetei `a` cade în `b`: aceeași față, văzută din bucata vecină. */
    private fun centerInside(a: DoubleArray, b: DoubleArray): Boolean {
        val cx = (a[0] + a[2]) / 2
        val cy = (a[1] + a[3]) / 2
        return cx >= b[0] && cx <= b[2] && cy >= b[1] && cy <= b[3]
    }

    /**
     * Fețele găsite în `img` (o bucată din poză la (offX, offY), sau poza întreagă), cu mesh-ul în
     * pixelii pozei întregi. `kept`, dacă e dat, ține casetele deja găsite: o
     * față al cărei centru cade într-una din ele e aceeași față, văzută din bucata vecină.
     */
    private fun detectInto(img: Bitmap, offX: Int, offY: Int, facesArray: JSArray, kept: MutableList<DoubleArray>?) {
        val mpImage = BitmapImageBuilder(img).build()
        CrashLog.pas(">FaceMesh")
        val result = try { faceLandmarkerHolder.use { it.detect(mpImage) } } finally { CrashLog.pas("<FaceMesh") }
        if (result == null) return

        val landmarksPerFace = result.faceLandmarks()
        val blendshapesPerFace = if (result.faceBlendshapes().isPresent) result.faceBlendshapes().get() else emptyList()
        val matricesPerFace = if (result.facialTransformationMatrixes().isPresent) result.facialTransformationMatrixes().get() else emptyList()

        for (i in landmarksPerFace.indices) {
            if (facesArray.length() >= MAX_FACES) return
            // Normalizat (0..1) -> pixel, acelasi format ("coordonate PIXEL") ca mesh-ul Human.js din JS.
            val mesh = landmarksPerFace[i].map {
                FaceMeshMath.Point(offX + it.x().toDouble() * img.width, offY + it.y().toDouble() * img.height)
            }
            if (kept != null) {
                val box = doubleArrayOf(mesh.minOf { it.x }, mesh.minOf { it.y }, mesh.maxOf { it.x }, mesh.maxOf { it.y })
                if (kept.any { centerInside(box, it) || centerInside(it, box) }) continue
                kept.add(box)
            }

            val blendshapeMap: Map<String, Double> = if (i < blendshapesPerFace.size) {
                blendshapesPerFace[i].associate { it.categoryName() to it.score().toDouble() }
            } else emptyMap()
            val emotion = FaceMeshMath.approximateEmotion(blendshapeMap)

            val leftOpen = FaceMeshMath.eyeOpenness(mesh, FaceMeshMath.LEFT_EYE)
            val rightOpen = FaceMeshMath.eyeOpenness(mesh, FaceMeshMath.RIGHT_EYE)
            val mouthOpen = FaceMeshMath.isMouthOpen(mesh)

            val faceObj = JSObject()
            // CASETA fetei, dedusa din mesh. Pana acum lipsea, si de-aia FaceMesh
            // nu putea fi decat un al doilea detector, agregat pe grup: fara
            // caseta nu exista compozitie, incadrare, spatiu deasupra capului sau
            // decupaj pentru recunoastere. Cu ea, un singur model da tot ce da
            // acum doua (vezi core/faceEngine.ts).
            //
            // Min/max peste toate cele 478 de puncte: FaceLandmarker nu intoarce
            // o caseta, iar mesh-ul o descrie mai exact decat ar face-o oricum un
            // dreptunghi de detector — punctele urmaresc conturul real al fetei.
            val stanga = mesh.minOf { it.x }
            val sus = mesh.minOf { it.y }
            val dreapta = mesh.maxOf { it.x }
            val jos = mesh.maxOf { it.y }
            val boxObj = JSObject()
            boxObj.put("left", stanga)
            boxObj.put("top", sus)
            boxObj.put("width", dreapta - stanga)
            boxObj.put("height", jos - sus)
            faceObj.put("boundingBox", boxObj)
            faceObj.put("smile", emotion.happy)
            faceObj.put("emotionSurprise", emotion.surprise)
            faceObj.put("emotionNegative", emotion.negative)
            val eyesOpenObj = JSObject()
            eyesOpenObj.put("left", leftOpen)
            eyesOpenObj.put("right", rightOpen)
            faceObj.put("eyesOpen", eyesOpenObj)
            faceObj.put("mouthOpen", mouthOpen)
            faceObj.put("genuineSmile", FaceMeshMath.isGenuineSmile(emotion.happy, leftOpen, rightOpen))
            faceObj.put("awkwardExpression", FaceMeshMath.isAwkwardExpression(mouthOpen, emotion.happy, emotion.surprise))
            faceObj.put("engagement", FaceMeshMath.engagementScore(emotion.happy, emotion.surprise, emotion.negative))

            if (i < matricesPerFace.size) {
                val pose = FaceMeshMath.headPoseFromMatrix(matricesPerFace[i])
                faceObj.put("eyeContact", FaceMeshMath.eyeContactScore(pose.yaw, pose.pitch))
                // Înclinarea capului, în grade: privirea în jos (la tort, la o jucărie) coboară
                // pleoapele și semăna cu un clipit (raportat). Partea de JS o folosește la verdict.
                faceObj.put("pitch", Math.toDegrees(pose.pitch))
            }

            facesArray.put(faceObj)
        }
    }
}
