package com.luminculler.app.plugins

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread

class ModelFileTest {
    @get:Rule val tmp = TemporaryFolder()
    private val bytes = ByteArray(300_000) { (it % 251).toByte() }

    @Test
    fun treiPorniriDeodataScriuFisierulOSinguraData() {
        val dir = File(tmp.root, "m"); val copies = AtomicInteger(); val go = CountDownLatch(1)
        val seen = java.util.Collections.synchronizedList(ArrayList<ByteArray>())
        val threads = List(3) {
            thread {
                go.await()
                repeat(20) { seen.add(ModelFile.stable(dir, "7", "fete.task") { copies.incrementAndGet(); bytes.inputStream() }.readBytes()) }
            }
        }
        go.countDown(); threads.forEach { it.join() }
        assertEquals(1, copies.get())
        assertEquals(60, seen.size)
        seen.forEach { assertArrayEquals(bytes, it) }
        assertEquals(listOf("7-fete.task"), dir.list()!!.toList())
    }

    @Test
    fun oCopieIntreruptaNuRamaneDreptModel() {
        val dir = File(tmp.root, "m")
        val broken = object : java.io.InputStream() { var n = 0; override fun read(): Int = if (n++ < 100) 1 else throw IOException("fără loc") }
        assertTrue(runCatching { ModelFile.stable(dir, "7", "fete.task") { broken } }.isFailure)
        assertFalse(File(dir, "7-fete.task").exists())
        assertArrayEquals(bytes, ModelFile.stable(dir, "7", "fete.task") { bytes.inputStream() }.readBytes())
    }

    @Test
    fun laActualizareCopiaVechePleacaFaraSaStriceCitireaInceputa() {
        val dir = File(tmp.root, "m")
        val old = ModelFile.stable(dir, "7", "fete.task") { bytes.inputStream() }.inputStream()
        ModelFile.stable(dir, "7", "corp.task") { bytes.inputStream() }
        val new = ModelFile.stable(dir, "8", "fete.task") { byteArrayOf(1, 2, 3).inputStream() }
        assertArrayEquals(byteArrayOf(1, 2, 3), new.readBytes())
        assertArrayEquals(bytes, old.use { it.readBytes() })
        assertEquals(listOf("8-fete.task"), dir.list()!!.toList())
    }

    /** Numele modelului dat direct lui MediaPipe aduce căderea înapoi. */
    @Test
    fun niciunModelNuSeMaiDaDupaNumeleDinPachet() {
        val src = generateSequence(File("").absoluteFile) { it.parentFile }.map { File(it, "src/main/java/com/luminculler/app") }.first { it.isDirectory }
        val direct = src.walkTopDown().filter { it.extension == "kt" && it.name != "ModelFile.kt" && "setModelAsset" in it.readText() }.map { it.name }.toList()
        assertEquals(emptyList<String>(), direct)
    }
}
