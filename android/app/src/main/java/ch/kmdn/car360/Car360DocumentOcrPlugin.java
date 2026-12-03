package ch.kmdn.car360;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/**
 * 100% on-device offline OCR plugin for Android powered by Google ML Kit
 * Text Recognition v2 (bundled Latin model — zero cloud API, works in airplane mode).
 * Preserves horizontal table row & column alignment via bounding-box clustering.
 */
@CapacitorPlugin(name = "Car360DocumentOcr")
public class Car360DocumentOcrPlugin extends Plugin {

    private static final int MAX_DIMENSION_PX = 2800;

    private static final class PositionedLine {
        final int top;
        final int centerY;
        final int left;
        final int height;
        final String text;

        PositionedLine(int top, int centerY, int left, int height, String text) {
            this.top = top;
            this.centerY = centerY;
            this.left = left;
            this.height = height;
            this.text = text;
        }
    }

    @PluginMethod
    public void recognizeImage(PluginCall call) {
        String base64 = call.getString("base64");
        if (base64 == null || base64.trim().isEmpty()) {
            call.reject("Missing base64 image payload");
            return;
        }

        // Strip optional data URI prefix if present
        String cleanBase64 = base64;
        int commaIdx = cleanBase64.indexOf(',');
        if (cleanBase64.startsWith("data:") && commaIdx >= 0) {
            cleanBase64 = cleanBase64.substring(commaIdx + 1);
        }

        byte[] imageBytes;
        try {
            imageBytes = Base64.decode(cleanBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException err) {
            call.reject("Invalid base64 image data", err);
            return;
        }

        Bitmap bitmap = decodeBoundedBitmap(imageBytes);
        if (bitmap == null) {
            call.reject("Unable to decode image bytes into bitmap");
            return;
        }

        InputImage inputImage = InputImage.fromBitmap(bitmap, 0);
        TextRecognizer recognizer = TextRecognition.getClient(
            TextRecognizerOptions.DEFAULT_OPTIONS
        );

        recognizer
            .process(inputImage)
            .addOnSuccessListener(visionText -> {
                String formattedText = reconstructStructuredRows(visionText);
                bitmap.recycle();
                recognizer.close();

                JSObject pageObj = new JSObject();
                pageObj.put("pageNumber", 1);
                pageObj.put("rawText", formattedText);

                JSArray pages = new JSArray();
                pages.put(pageObj);

                JSObject result = new JSObject();
                result.put("pages", pages);
                call.resolve(result);
            })
            .addOnFailureListener(err -> {
                bitmap.recycle();
                recognizer.close();
                call.reject("ML Kit offline OCR failed: " + err.getMessage(), err);
            });
    }

    private static Bitmap decodeBoundedBitmap(byte[] bytes) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
            return null;
        }

        int sampleSize = 1;
        int longest = Math.max(bounds.outWidth, bounds.outHeight);
        while (longest / sampleSize > MAX_DIMENSION_PX) {
            sampleSize *= 2;
        }

        BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
        decodeOpts.inSampleSize = sampleSize;
        decodeOpts.inPreferredConfig = Bitmap.Config.ARGB_8888;
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, decodeOpts);
    }

    /**
     * Groups ML Kit recognized lines by vertical proximity so multi-column
     * amortization tables, insurance tables and Swiss/EU registration rows stay aligned.
     */
    private static String reconstructStructuredRows(Text visionText) {
        List<PositionedLine> lines = new ArrayList<>();
        for (Text.TextBlock block : visionText.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                String txt = line.getText().trim();
                if (txt.isEmpty()) continue;
                Rect box = line.getBoundingBox();
                if (box != null) {
                    int h = Math.max(12, box.height());
                    lines.add(new PositionedLine(box.top, box.centerY(), box.left, h, txt));
                } else {
                    lines.add(new PositionedLine(0, 0, 0, 20, txt));
                }
            }
        }

        if (lines.isEmpty()) {
            return visionText.getText() != null ? visionText.getText().trim() : "";
        }

        Collections.sort(lines, Comparator.comparingInt((PositionedLine l) -> l.centerY)
            .thenComparingInt(l -> l.left));

        List<List<PositionedLine>> rows = new ArrayList<>();
        for (PositionedLine item : lines) {
            if (rows.isEmpty()) {
                List<PositionedLine> firstRow = new ArrayList<>();
                firstRow.add(item);
                rows.add(firstRow);
                continue;
            }

            List<PositionedLine> lastRow = rows.get(rows.size() - 1);
            PositionedLine anchor = lastRow.get(0);
            int tolerance = Math.max(10, (int) (Math.min(anchor.height, item.height) * 0.6));
            if (Math.abs(item.centerY - anchor.centerY) <= tolerance) {
                lastRow.add(item);
            } else {
                List<PositionedLine> nextRow = new ArrayList<>();
                nextRow.add(item);
                rows.add(nextRow);
            }
        }

        StringBuilder sb = new StringBuilder();
        for (int r = 0; r < rows.size(); r++) {
            List<PositionedLine> row = rows.get(r);
            Collections.sort(row, Comparator.comparingInt(l -> l.left));
            for (int c = 0; c < row.size(); c++) {
                if (c > 0) sb.append("  ");
                sb.append(row.get(c).text);
            }
            if (r < rows.size() - 1) sb.append('\n');
        }
        return sb.toString().trim();
    }
}
