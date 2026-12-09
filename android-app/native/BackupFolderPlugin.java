package com.mundial45.recordatorios;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;

import androidx.activity.result.ActivityResult;
import androidx.documentfile.provider.DocumentFile;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Copia de seguridad en una carpeta elegida por el usuario (Storage Access Framework). */
@CapacitorPlugin(name = "BackupFolder")
public class BackupFolderPlugin extends Plugin {

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
                | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(call, intent, "pickFolderResult");
    }

    @ActivityCallback
    private void pickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("cancelado");
            return;
        }
        Uri uri = result.getData().getData();
        try {
            getContext().getContentResolver().takePersistableUriPermission(uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        } catch (Exception e) {
            call.reject("No se pudo conservar el permiso: " + e.getMessage());
            return;
        }
        DocumentFile dir = DocumentFile.fromTreeUri(getContext(), uri);
        JSObject ret = new JSObject();
        ret.put("uri", uri.toString());
        ret.put("name", dir != null && dir.getName() != null ? dir.getName() : "");
        call.resolve(ret);
    }

    private DocumentFile dir(PluginCall call) {
        String u = call.getString("uri");
        if (u == null) return null;
        DocumentFile d = DocumentFile.fromTreeUri(getContext(), Uri.parse(u));
        return (d != null && d.canWrite()) ? d : null;
    }

    @PluginMethod
    public void writeFile(PluginCall call) {
        try {
            DocumentFile d = dir(call);
            String name = call.getString("name"), text = call.getString("text");
            if (d == null || name == null || text == null) { call.reject("Carpeta no disponible: vuelve a elegirla"); return; }
            DocumentFile f = d.findFile(name);
            if (f == null) f = d.createFile("application/json", name);
            if (f == null) { call.reject("No se pudo crear el archivo"); return; }
            ContentResolver cr = getContext().getContentResolver();
            try (OutputStream os = cr.openOutputStream(f.getUri(), "wt")) {
                if (os == null) { call.reject("No se pudo abrir el archivo"); return; }
                os.write(text.getBytes(StandardCharsets.UTF_8));
            }
            call.resolve();
        } catch (Exception e) {
            call.reject("Error al escribir: " + e.getMessage());
        }
    }

    @PluginMethod
    public void readFile(PluginCall call) {
        try {
            DocumentFile d = dir(call);
            String name = call.getString("name");
            DocumentFile f = (d == null || name == null) ? null : d.findFile(name);
            if (f == null) { call.reject("No existe " + name); return; }
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            try (InputStream is = getContext().getContentResolver().openInputStream(f.getUri())) {
                if (is == null) { call.reject("No se pudo abrir el archivo"); return; }
                byte[] buf = new byte[8192];
                int n;
                while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
            }
            JSObject ret = new JSObject();
            ret.put("text", new String(bos.toByteArray(), StandardCharsets.UTF_8));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Error al leer: " + e.getMessage());
        }
    }

    @PluginMethod
    public void listFiles(PluginCall call) {
        DocumentFile d = dir(call);
        if (d == null) { call.reject("Carpeta no disponible: vuelve a elegirla"); return; }
        JSArray arr = new JSArray();
        for (DocumentFile f : d.listFiles()) if (f.getName() != null) arr.put(f.getName());
        JSObject ret = new JSObject();
        ret.put("files", arr);
        call.resolve(ret);
    }

    @PluginMethod
    public void deleteFile(PluginCall call) {
        DocumentFile d = dir(call);
        String name = call.getString("name");
        DocumentFile f = (d == null || name == null) ? null : d.findFile(name);
        if (f != null) f.delete();
        call.resolve();
    }
}
