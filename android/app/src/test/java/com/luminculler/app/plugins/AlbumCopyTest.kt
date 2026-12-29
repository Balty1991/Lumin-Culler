package com.luminculler.app.plugins

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AlbumCopyTest {
    @Test
    fun peAndroid8si9FaraPermisiuneSeSpuneDinainte() {
        assertTrue(cannotWriteAlbums(26, false))
        assertTrue(cannotWriteAlbums(28, false))
        assertFalse(cannotWriteAlbums(28, true))
        assertFalse(cannotWriteAlbums(29, false))
        assertFalse(cannotWriteAlbums(36, false))
    }
}
