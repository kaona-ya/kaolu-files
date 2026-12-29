package fr.lucasmoreau.kaona.files;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class KaonaFileOutputPluginTest {

    @Test
    public void plainNamesAreAccepted() {
        for (String name : new String[] { "Contrat 12.pdf", "archive.tar.gz", "عقد.pdf", "a..b.pdf", "sans extension" }) {
            assertTrue(name, KaonaFileOutputPlugin.isPlainName(name));
        }
    }

    @Test
    public void pathsAndHiddenNamesAreRefused() {
        String tooLong = new String(new char[252]).replace('\0', 'x') + ".pdf";
        for (String name : new String[] { null, "", "  ", ".", "..", ".cache", "../a.pdf", "a/b.pdf", "a\\b.pdf", "a\u0000.pdf", "a\nb.pdf", tooLong }) {
            assertFalse(String.valueOf(name), KaonaFileOutputPlugin.isPlainName(name));
        }
    }

    @Test
    public void severalFilesShareTheirCommonType() {
        assertEquals("application/pdf", KaonaFileOutputPlugin.commonType(null, "application/pdf"));
        assertEquals("application/pdf", KaonaFileOutputPlugin.commonType("application/pdf", "application/pdf"));
        assertEquals("image/*", KaonaFileOutputPlugin.commonType("image/png", "image/jpeg"));
        assertEquals("*/*", KaonaFileOutputPlugin.commonType("image/png", "application/pdf"));
    }
}
