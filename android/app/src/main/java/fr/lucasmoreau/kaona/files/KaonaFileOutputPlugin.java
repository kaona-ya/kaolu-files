package fr.lucasmoreau.kaona.files;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.pdf.PdfRenderer;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.system.ErrnoException;
import android.system.OsConstants;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Files leaving the app: the page sends one piece by piece into a private copy, which is then written
 * where the person chooses (ACTION_CREATE_DOCUMENT), offered to another app (ACTION_SEND through the
 * FileProvider) or printed (PrintManager). No storage permission is needed.
 *
 * The contract (methods, answers, error codes, who deletes the copies) is the same as on the iPhone
 * and is described at the top of src/utils/fileOutput.ts.
 *
 * Each copy is alone in its own folder, named by its id: kaona-file-output/<id>/<file name>.
 */
@CapacitorPlugin(name = "KaonaFileOutput")
public class KaonaFileOutputPlugin extends Plugin {

    private static final String COPIES = "kaona-file-output";
    private static final long KEPT_MS = 24L * 60 * 60 * 1000;
    private static final int MAX_NAME_BYTES = 255;

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private volatile boolean saveWindowOpen;

    @Override
    public void load() {
        io.execute(this::deleteOldCopies);
    }

    // MARK: - Copies

    /** A file name and nothing else: no separator, no control character, not hidden, not "..". */
    static boolean isPlainName(String name) {
        if (name == null || name.trim().isEmpty() || name.startsWith(".")) return false;
        for (int i = 0; i < name.length(); i++) {
            char c = name.charAt(i);
            if (c == '/' || c == '\\' || Character.isISOControl(c)) return false;
        }
        return name.getBytes(StandardCharsets.UTF_8).length <= MAX_NAME_BYTES;
    }

    private File copies() {
        return new File(getContext().getCacheDir(), COPIES);
    }

    /** The folder of a copy; null unless the id is one this plugin can have given. */
    private File folderOf(String id) {
        try {
            return id != null && UUID.fromString(id).toString().equals(id) ? new File(copies(), id) : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private File findCopy(String id) {
        File folder = folderOf(id);
        File[] files = folder == null ? null : folder.listFiles();
        return files != null && files.length == 1 ? files[0] : null;
    }

    private void deleteOldCopies() {
        File[] folders = copies().listFiles();
        if (folders == null) return;
        long limit = System.currentTimeMillis() - KEPT_MS;
        for (File folder : folders) if (folder.lastModified() < limit) deleteTree(folder);
    }

    private static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] children = f.listFiles();
        if (children != null) for (File c : children) deleteTree(c);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    private static void reject(PluginCall call, Exception e, String code) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof ErrnoException && ((ErrnoException) t).errno == OsConstants.ENOSPC) code = "NO_SPACE";
        }
        call.reject(e.getMessage() == null ? code : e.getMessage(), code);
    }

    @PluginMethod
    public void begin(PluginCall call) {
        String name = call.getString("name");
        if (!isPlainName(name)) {
            call.reject("Refused file name.", "BAD_NAME");
            return;
        }
        io.execute(() -> {
            deleteOldCopies();
            String id = UUID.randomUUID().toString();
            File folder = new File(copies(), id);
            try {
                if (!folder.mkdirs() || !new File(folder, name).createNewFile()) throw new IOException("No room for the copy.");
                JSObject ret = new JSObject();
                ret.put("id", id);
                call.resolve(ret);
            } catch (Exception e) {
                deleteTree(folder);
                reject(call, e, "NO_SPACE");
            }
        });
    }

    @PluginMethod
    public void append(PluginCall call) {
        String id = call.getString("id");
        Integer offset = call.getInt("offset");
        String data = call.getString("data");
        io.execute(() -> {
            File copy = findCopy(id);
            if (copy == null) {
                call.reject("Unknown copy.", "NOT_FOUND");
                return;
            }
            if (offset == null || data == null || offset != copy.length()) {
                call.reject("Piece out of order.", "BAD_CHUNK");
                return;
            }
            try (OutputStream out = new FileOutputStream(copy, true)) {
                out.write(Base64.decode(data, Base64.NO_WRAP));
            } catch (IllegalArgumentException e) {
                call.reject("Damaged piece.", "BAD_CHUNK");
                return;
            } catch (Exception e) {
                reject(call, e, "NO_SPACE");
                return;
            }
            JSObject ret = new JSObject();
            ret.put("size", copy.length());
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void discard(PluginCall call) {
        File folder = folderOf(call.getString("id"));
        io.execute(() -> {
            deleteTree(folder);
            call.resolve();
        });
    }

    private static String mimeFor(String name) {
        int dot = name.lastIndexOf('.');
        String ext = dot > 0 ? name.substring(dot + 1).toLowerCase(Locale.ROOT) : "";
        String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return mime != null ? mime : "application/octet-stream";
    }

    // MARK: - Save

    @PluginMethod
    public void save(PluginCall call) {
        File copy = findCopy(call.getString("id"));
        Integer size = call.getInt("size");
        if (copy == null) {
            call.reject("Unknown copy.", "NOT_FOUND");
            return;
        }
        String refused = saveWindowOpen ? "BUSY" : size == null || size != copy.length() ? "BAD_CHUNK" : null;
        if (refused != null) {
            deleteTree(copy.getParentFile());
            call.reject("File not saved.", refused);
            return;
        }
        // The type follows the extension: with any other type the system adds an extension of its own.
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(mimeFor(copy.getName()))
            .putExtra(Intent.EXTRA_TITLE, copy.getName());
        saveWindowOpen = true;
        try {
            startActivityForResult(call, intent, "onPlaceChosen");
        } catch (ActivityNotFoundException e) {
            saveWindowOpen = false;
            deleteTree(copy.getParentFile());
            call.reject("No window to choose a place.", "UNAVAILABLE");
        }
    }

    @ActivityCallback
    private void onPlaceChosen(PluginCall call, ActivityResult result) {
        saveWindowOpen = false;
        if (call == null) return;
        File copy = findCopy(call.getString("id"));
        Uri target = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        io.execute(() -> {
            try {
                JSObject ret = new JSObject();
                if (target != null) {
                    writeTo(target, copy);
                    String name = displayName(target);
                    ret.put("name", name != null ? name : copy.getName());
                }
                ret.put("saved", target != null);
                if (copy != null) deleteTree(copy.getParentFile());
                call.resolve(ret);
            } catch (Exception e) {
                if (copy != null) deleteTree(copy.getParentFile());
                reject(call, e, "WRITE_FAILED");
            }
        });
    }

    /** Writes the whole copy; an empty file created for it is removed when the writing fails. */
    private void writeTo(Uri target, File copy) throws Exception {
        ContentResolver cr = getContext().getContentResolver();
        boolean wasEmpty = sizeOf(target) == 0;
        try {
            if (copy == null) throw new IOException("The copy is gone.");
            try (InputStream in = new FileInputStream(copy); OutputStream out = cr.openOutputStream(target, "wt")) {
                if (out == null) throw new IOException("The chosen place cannot be opened.");
                pour(in, out, null);
                out.flush();
            }
        } catch (Exception e) {
            if (wasEmpty) {
                try {
                    DocumentsContract.deleteDocument(cr, target);
                } catch (Exception ignored) {
                    // The place refuses this too: nothing more can be done from here
                }
            }
            throw e;
        }
    }

    private static boolean pour(InputStream in, OutputStream out, CancellationSignal stop) throws IOException {
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) != -1) {
            if (stop != null && stop.isCanceled()) return false;
            out.write(buf, 0, n);
        }
        return true;
    }

    /** Size of the file, or -1 when the place does not tell. */
    private long sizeOf(Uri file) {
        try (Cursor c = getContext().getContentResolver().query(file, new String[] { OpenableColumns.SIZE }, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getLong(0);
        } catch (Exception ignored) {
        }
        return -1;
    }

    private String displayName(Uri file) {
        try (Cursor c = getContext().getContentResolver().query(file, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {
        }
        return null;
    }

    // MARK: - Share

    @PluginMethod
    public void share(PluginCall call) {
        JSArray ids = call.getArray("ids", new JSArray());
        ArrayList<Uri> uris = new ArrayList<>();
        String type = null;
        for (int i = 0; i < ids.length(); i++) {
            File copy = findCopy(ids.optString(i));
            if (copy == null) {
                call.reject("Unknown copy.", "NOT_FOUND");
                return;
            }
            uris.add(FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", copy));
            type = commonType(type, mimeFor(copy.getName()));
        }
        if (uris.isEmpty()) {
            call.reject("No file to share.", "NOT_FOUND");
            return;
        }
        Intent send;
        if (uris.size() == 1) {
            send = new Intent(Intent.ACTION_SEND);
            send.putExtra(Intent.EXTRA_STREAM, uris.get(0));
        } else {
            send = new Intent(Intent.ACTION_SEND_MULTIPLE);
            send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
        }
        send.setType(type);
        String title = call.getString("title", "");
        send.putExtra(Intent.EXTRA_TITLE, title);
        send.putExtra(Intent.EXTRA_SUBJECT, title);
        ClipData clip = ClipData.newRawUri("", uris.get(0));
        for (int i = 1; i < uris.size(); i++) clip.addItem(new ClipData.Item(uris.get(i)));
        send.setClipData(clip);
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(send, null);
        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            getActivity().startActivity(chooser);
        } catch (ActivityNotFoundException e) {
            call.reject("No share sheet.", "UNAVAILABLE");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("opened", true);
        call.resolve(ret);
    }

    /** The type of a group of files: the same one, else "image/*" and the like, else anything. */
    static String commonType(String group, String type) {
        if (group == null || group.equals(type)) return type;
        String family = type.substring(0, type.indexOf('/') + 1);
        return group.startsWith(family) ? family + "*" : "*/*";
    }

    // MARK: - Print

    @PluginMethod
    public void print(PluginCall call) {
        File copy = findCopy(call.getString("id"));
        if (copy == null) {
            call.reject("Unknown copy.", "NOT_FOUND");
            return;
        }
        PrintManager manager = getContext().getPackageManager().hasSystemFeature(PackageManager.FEATURE_PRINTING)
            ? (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE)
            : null;
        if (manager == null) {
            call.reject("This device cannot print.", "UNAVAILABLE");
            return;
        }
        final int pages;
        final boolean landscape;
        try (
            ParcelFileDescriptor file = ParcelFileDescriptor.open(copy, ParcelFileDescriptor.MODE_READ_ONLY);
            PdfRenderer pdf = new PdfRenderer(file);
            PdfRenderer.Page first = pdf.openPage(0)
        ) {
            pages = pdf.getPageCount();
            landscape = first.getWidth() > first.getHeight();
        } catch (Exception e) {
            call.reject("This document cannot be printed.", "BAD_PDF");
            return;
        }
        PrintAttributes sheet = new PrintAttributes.Builder()
            .setMediaSize(landscape ? PrintAttributes.MediaSize.UNKNOWN_LANDSCAPE : PrintAttributes.MediaSize.UNKNOWN_PORTRAIT)
            .build();
        String title = call.getString("title", copy.getName());
        getActivity().runOnUiThread(() -> {
            try {
                manager.print(title, new CopyPrintAdapter(copy, pages), sheet);
            } catch (Exception e) {
                reject(call, e, "UNAVAILABLE");
                return;
            }
            JSObject ret = new JSObject();
            ret.put("opened", true);
            call.resolve(ret);
        });
    }

    /** Hands the PDF as it is to the print system, which picks the pages and fits them to the paper. */
    private final class CopyPrintAdapter extends PrintDocumentAdapter {

        private final File copy;
        private final int pages;

        CopyPrintAdapter(File copy, int pages) {
            this.copy = copy;
            this.pages = pages;
        }

        @Override
        public void onLayout(PrintAttributes before, PrintAttributes after, CancellationSignal stop, LayoutResultCallback done, Bundle extras) {
            if (stop.isCanceled()) {
                done.onLayoutCancelled();
                return;
            }
            PrintDocumentInfo info = new PrintDocumentInfo.Builder(copy.getName())
                .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                .setPageCount(pages)
                .build();
            done.onLayoutFinished(info, !after.equals(before));
        }

        @Override
        public void onWrite(PageRange[] ranges, ParcelFileDescriptor destination, CancellationSignal stop, WriteResultCallback done) {
            io.execute(() -> {
                try (InputStream in = new FileInputStream(copy)) {
                    // The print system closes the destination itself
                    if (pour(in, new FileOutputStream(destination.getFileDescriptor()), stop)) {
                        done.onWriteFinished(new PageRange[] { PageRange.ALL_PAGES });
                    } else {
                        done.onWriteCancelled();
                    }
                } catch (IOException e) {
                    done.onWriteFailed(null);
                }
            });
        }

        @Override
        public void onFinish() {
            io.execute(() -> deleteTree(copy.getParentFile()));
        }
    }
}
