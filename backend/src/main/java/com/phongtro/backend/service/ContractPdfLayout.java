package com.phongtro.backend.service;

import com.phongtro.backend.entity.Contract;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAppearanceDictionary;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAppearanceStream;
import org.apache.pdfbox.pdmodel.interactive.form.PDSignatureField;
import org.apache.pdfbox.util.Matrix;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.text.Normalizer;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

final class ContractPdfLayout {
    private static final float LEFT = 51;
    private static final float RIGHT = PDRectangle.A4.getWidth() - LEFT;
    private static final float WIDTH = RIGHT - LEFT;
    private static final float TOP = 752;
    private static final float BOTTOM = 59;
    private static final float BOX_WIDTH = (WIDTH - 12) / 2;
    private static final float BOX_HEIGHT = 104;
    private static final String SIGNING_AREA = "SmartRentalSignatureArea";
    private static final DateTimeFormatter SIGN_TIME = DateTimeFormatter.ofPattern("HH:mm:ss dd/MM/yyyy")
            .withZone(ZoneId.of("Asia/Ho_Chi_Minh"));
    private static final float PANEL_INSET = 11;
    private static final Color INK = new Color(28, 38, 36);
    private static final Color MUTED = new Color(74, 91, 85);
    private static final Color GREEN = new Color(21, 77, 58);
    private static final Color SIGNATURE_BLUE = new Color(26, 64, 137);
    private static final Color PALE_GREEN = new Color(237, 245, 240);
    private static final Color RULE = new Color(190, 209, 198);
    private static final Color AMBER = new Color(119, 65, 16);
    private static final Color PALE_AMBER = new Color(253, 244, 221);
    private static final Pattern SECTION = Pattern.compile("(?iu)^(?:Điều\\s+\\d+\\b|I{1,2}\\.\\s+Bên\\s).*");

    private enum Style {
        LABEL(9, 16, 0, true, true, GREEN),
        TITLE(22, 28, 2, true, true, GREEN),
        CAPTION(9, 15, 0, false, true, MUTED),
        MOTTO(10.5f, 18, 3, true, true, INK),
        MOTTO_SUBTITLE(10, 16, 0, false, true, INK),
        DIVIDER(8, 14, 0, false, true, GREEN),
        SECTION_TITLE(11, 17, 5, true, false, GREEN),
        BODY(10.4f, 16, 0, false, false, INK);

        final float size;
        final float leading;
        final float before;
        final boolean bold;
        final boolean centered;
        final Color color;

        Style(float size, float leading, float before, boolean bold, boolean centered, Color color) {
            this.size = size;
            this.leading = leading;
            this.before = before;
            this.bold = bold;
            this.centered = centered;
            this.color = color;
        }
    }

    private record Fonts(PDType0Font regular, PDType0Font bold) {
        PDType0Font forStyle(Style style) {
            return style.bold ? bold : regular;
        }
    }

    private record Row(String text, Style style, float top, float paddingTop, float paddingBottom) {}

    record Receipt(Contract contract, String signedLabel, String banner) {}

    byte[] render(String code, String content, boolean sandbox, boolean hostedUat, Receipt receipt) throws IOException {
        try (var document = new PDDocument()) {
            String banner = receipt != null && receipt.banner() != null ? receipt.banner()
                    : hostedUat ? "BẢN THỬ NGHIỆM - VNPT SMARTCA DEMO (UAT)"
                    : sandbox ? "BẢN MÔ PHỎNG - KHÔNG CHỨA CHỮ KÝ SỐ SMARTCA THẬT" : null;
            var fonts = new Fonts(loadFont(document, "Regular"), loadFont(document, "Bold"));
            boolean draft = receipt != null && RentalAgreementText.isDraft(receipt.contract());
            String reference = (draft ? "Mã yêu cầu " : "Mã hợp đồng ") + code;
            document.getDocumentInformation().setTitle((draft ? "Dự thảo " : "Hợp đồng thuê phòng ") + code);
            var pages = paginate(content, fonts);
            var last = pages.get(pages.size() - 1);
            if (!draft && !last.isEmpty()) {
                Row row = last.get(last.size() - 1);
                if (row.top() - row.style().leading - row.paddingTop() - row.paddingBottom()
                        < BOTTOM + BOX_HEIGHT + 16) pages.add(List.of());
            }
            if (receipt == null) document.getDocumentInformation().setCustomMetadataValue(SIGNING_AREA, "1");
            for (int i = 0; i < pages.size(); i++) {
                var page = new PDPage(PDRectangle.A4);
                document.addPage(page);
                try (var stream = new PDPageContentStream(document, page)) {
                    drawPage(stream, fonts, pages.get(i), reference, banner, i + 1, pages.size());
                    if (!draft && i == pages.size() - 1) {
                        Contract contract = receipt == null ? null : receipt.contract();
                        for (boolean tenant : new boolean[]{false, true}) {
                            Instant at = contract == null ? null : tenant ? contract.getTenantSignedAt() : contract.getLandlordSignedAt();
                            var signer = at == null ? null : tenant ? contract.getTenant() : contract.getLandlord();
                            String name = signer == null ? "" : signer.getFullName();
                            String txn = at == null ? "" : tenant ? contract.getTenantSignTxnId() : contract.getLandlordSignTxnId();
                            drawBox(stream, fonts, xFor(tenant), BOTTOM, tenant, name,
                                    at == null ? (receipt == null ? "" : "Chưa ký") : receipt.signedLabel(),
                                    at == null ? "" : SIGN_TIME.format(at) + " (GMT+7)", txn, sandbox || hostedUat);
                        }
                    }
                }
            }
            var bytes = new ByteArrayOutputStream();
            document.save(bytes);
            return bytes.toByteArray();
        }
    }

    private static float xFor(boolean tenant) {
        return tenant ? RIGHT - BOX_WIDTH : LEFT;
    }

    private static void drawBox(PDPageContentStream stream, Fonts fonts, float x, float y, boolean tenant,
                                String name, String status, String when, String reference, boolean demo) throws IOException {
        boolean signed = !when.isEmpty();
        Color accent = !signed ? MUTED : demo ? AMBER : GREEN;
        rectangle(stream, signed && demo ? PALE_AMBER : PALE_GREEN, x, y, BOX_WIDTH, BOX_HEIGHT);
        rectangle(stream, accent, x, y + BOX_HEIGHT - 3, BOX_WIDTH, 3);
        String role = tenant ? "BÊN B · BÊN THUÊ" : "BÊN A · BÊN CHO THUÊ";
        write(stream, fonts.bold, 9, accent, x + 10, y + 86, signed ? "CHỮ KÝ " + role : role);
        if (!signed) {
            write(stream, fonts.regular, 10, MUTED, x + 10, y + 53, status);
            return;
        }
        drawSigningMark(stream, accent, x + 11, y + 55);
        String signer = name == null || name.isBlank() ? "Chưa có họ tên" : name.replaceAll("\\p{Cc}", " ").strip();
        float maxWidth = BOX_WIDTH - 54;
        float size = Math.max(10, Math.min(14, maxWidth / width(fonts.bold, 1, signer)));
        var lines = wrap(signer, fonts.bold, size, maxWidth);
        for (int i = 0; i < Math.min(2, lines.size()); i++) {
            write(stream, fonts.bold, size, SIGNATURE_BLUE, x + 41, y + (lines.size() == 1 ? 61 : 68) - i * 13, lines.get(i));
        }
        rectangle(stream, accent, x + 10, y + 48, BOX_WIDTH - 20, 0.5f);
        write(stream, fonts.bold, 9, accent, x + 10, y + 35, status);
        write(stream, fonts.regular, 8, MUTED, x + 10, y + 22, when);
        if (reference != null && !reference.isBlank()) {
            stream.beginText();
            stream.setFont(fonts.regular, 7);
            stream.newLineAtOffset(x + 10, y + 9);
            // Keep transaction IDs copyable even when the font would substitute an "ff" ligature.
            stream.showTextWithPositioning(wrap(reference, fonts.regular, 7, BOX_WIDTH - 20).get(0).split(""));
            stream.endText();
        }
    }

    private static void drawSigningMark(PDPageContentStream stream, Color color, float x, float y) throws IOException {
        stream.saveGraphicsState();
        stream.setStrokingColor(color);
        stream.setLineWidth(1.5f);
        stream.setLineJoinStyle(1);
        stream.setLineCapStyle(1);
        stream.moveTo(x + 10, y + 22);
        stream.lineTo(x + 19, y + 18);
        stream.lineTo(x + 19, y + 11);
        stream.curveTo(x + 19, y + 6, x + 15, y + 2, x + 10, y);
        stream.curveTo(x + 5, y + 2, x + 1, y + 6, x + 1, y + 11);
        stream.lineTo(x + 1, y + 18);
        stream.closeAndStroke();
        stream.moveTo(x + 6, y + 11);
        stream.lineTo(x + 9, y + 8);
        stream.lineTo(x + 14, y + 14);
        stream.stroke();
        stream.restoreGraphicsState();
    }

    // Both representations must be part of the same revision sent to SmartCA.
    static void showSignature(PDDocument doc, PDSignatureField field, boolean tenant, String name,
                              String transactionId, boolean uat) throws IOException {
        if (!"1".equals(doc.getDocumentInformation().getCustomMetadataValue(SIGNING_AREA))) return;
        var widget = field.getWidgets().get(0);
        var appearance = new PDAppearanceStream(doc);
        appearance.setBBox(new PDRectangle(BOX_WIDTH, BOX_HEIGHT));
        appearance.setResources(new org.apache.pdfbox.pdmodel.PDResources());
        var fonts = new Fonts(loadFont(doc, "Regular"), loadFont(doc, "Bold"));
        try (var stream = new PDPageContentStream(doc, appearance)) {
            drawBox(stream, fonts, 0, 0, tenant, name, uat ? "Đã ký thử nghiệm · SmartCA UAT" : "Đã ký số · VNPT SmartCA",
                    "Yêu cầu ký " + SIGN_TIME.format(field.getSignature().getSignDate().toInstant()) + " (GMT+7)", transactionId, uat);
        }
        // Viewers and print drivers may skip annotations. Reuse the exact widget artwork
        // in the page content before hashing, leaving all prior signed bytes untouched.
        var page = doc.getPage(doc.getNumberOfPages() - 1);
        try (var stream = new PDPageContentStream(doc, page, PDPageContentStream.AppendMode.APPEND, true, true)) {
            stream.transform(Matrix.getTranslateInstance(xFor(tenant), BOTTOM));
            stream.drawForm(appearance);
        }
        page.getCOSObject().setNeedToBeUpdated(true);
        var dictionary = new PDAppearanceDictionary();
        dictionary.setNormalAppearance(appearance);
        widget.setAppearance(dictionary);
        widget.setRectangle(new PDRectangle(xFor(tenant), BOTTOM, BOX_WIDTH, BOX_HEIGHT));
        widget.setPrinted(true);
    }

    private static PDType0Font loadFont(PDDocument document, String weight) throws IOException {
        try (var input = ContractPdfLayout.class.getResourceAsStream("/fonts/BeVietnamPro-" + weight + ".ttf")) {
            if (input == null) throw new IOException("Missing Be Vietnam Pro " + weight + " PDF font");
            return PDType0Font.load(document, input, true);
        }
    }

    private static List<List<Row>> paginate(String content, Fonts fonts) throws IOException {
        var pages = new ArrayList<List<Row>>();
        List<Row> page = new ArrayList<>();
        pages.add(page);
        float top = TOP;
        float gap = 0;
        boolean opening = true;
        String text = Normalizer.normalize(content, Normalizer.Form.NFC).replace("\t", "    ");
        for (String original : text.split("\\R", -1)) {
            String line = original.replaceAll("\\p{Cc}", "").strip();
            if (line.isEmpty()) {
                gap = Math.min(gap + 7, 14);
                continue;
            }
            Style style = style(line, opening);
            opening = opening && style != Style.BODY && style != Style.SECTION_TITLE;
            boolean panel = style == Style.SECTION_TITLE;
            var lines = wrap(line, fonts.forStyle(style), style.size, panel ? WIDTH - 2 * PANEL_INSET : WIDTH);
            float before = gap + style.before;
            float minimumBlockHeight = lines.size() * style.leading;
            if (panel) minimumBlockHeight += 10 + 4 * Style.BODY.leading;
            boolean followsHeading = !page.isEmpty() && page.get(page.size() - 1).style() == Style.SECTION_TITLE;
            // Keep short paragraphs intact and leave room for text under a section heading.
            if (!page.isEmpty() && (panel || !followsHeading && lines.size() <= 3) && minimumBlockHeight < TOP - BOTTOM
                    && top - before - minimumBlockHeight < BOTTOM) {
                page = new ArrayList<>();
                pages.add(page);
                top = TOP;
            }
            for (int i = 0; i < lines.size(); i++) {
                float paddingTop = panel && i == 0 ? 5 : 0;
                float paddingBottom = panel && i == lines.size() - 1 ? 5 : 0;
                float height = style.leading + paddingTop + paddingBottom;
                float space = i == 0 && !page.isEmpty() ? before : 0;
                if (top - space - height < BOTTOM) {
                    page = new ArrayList<>();
                    pages.add(page);
                    top = TOP;
                    space = 0;
                }
                top -= space;
                page.add(new Row(lines.get(i), style, top, paddingTop, paddingBottom));
                top -= height;
            }
            gap = panel ? 4 : 0;
        }
        return pages;
    }

    private static Style style(String line, boolean opening) {
        if (SECTION.matcher(line).matches()) return Style.SECTION_TITLE;
        if (!opening) return Style.BODY;
        String upper = line.toUpperCase(Locale.ROOT);
        if (upper.startsWith("PHỤ LỤC ")) return Style.LABEL;
        if (upper.startsWith("HỢP ĐỒNG THUÊ")) return Style.TITLE;
        if (line.startsWith("(")) return Style.CAPTION;
        if (upper.startsWith("CỘNG HÒA") || upper.startsWith("CỘNG HOÀ")) return Style.MOTTO;
        if (upper.startsWith("ĐỘC LẬP")) return Style.MOTTO_SUBTITLE;
        if (line.matches("-{3,}")) return Style.DIVIDER;
        return Style.BODY;
    }

    private static List<String> wrap(String text, PDType0Font font, float size, float limit) throws IOException {
        var lines = new ArrayList<String>();
        int start = 0;
        while (start < text.length()) {
            int end = start;
            int lastSpace = -1;
            float width = 0;
            while (end < text.length()) {
                int codePoint = text.codePointAt(end);
                int next = end + Character.charCount(codePoint);
                float advance = width(font, size, text.substring(end, next));
                if (end > start && width + advance > limit) break;
                if (Character.isWhitespace(codePoint)) lastSpace = end;
                width += advance;
                end = next;
            }
            if (end < text.length() && lastSpace > start) end = lastSpace;
            lines.add(text.substring(start, end).stripTrailing());
            start = end;
            while (start < text.length() && Character.isWhitespace(text.codePointAt(start))) {
                start += Character.charCount(text.codePointAt(start));
            }
        }
        return lines;
    }

    private static void drawPage(PDPageContentStream stream, Fonts fonts, List<Row> page, String reference,
                                 String banner, int pageNumber, int total) throws IOException {
        write(stream, fonts.bold, 12, GREEN, LEFT, 795, "SmartRental");
        writeRight(stream, fonts.regular, 9, MUTED, 796, reference);
        rule(stream, 782);

        if (banner != null) {
            rectangle(stream, PALE_AMBER, LEFT, 758, WIDTH, 17);
            write(stream, fonts.bold, 8.5f, AMBER, LEFT + PANEL_INSET, 764, banner);
        }

        for (Row row : page) {
            Style style = row.style();
            var font = fonts.forStyle(style);
            float x = LEFT;
            if (style == Style.SECTION_TITLE) {
                float height = style.leading + row.paddingTop() + row.paddingBottom();
                rectangle(stream, PALE_GREEN, LEFT, row.top() - height, WIDTH, height);
                rectangle(stream, GREEN, LEFT, row.top() - height, 2, height);
                x += PANEL_INSET;
            } else if (style.centered) {
                x += (WIDTH - width(font, style.size, row.text())) / 2;
            }
            write(stream, font, style.size, style.color, x, row.top() - row.paddingTop() - style.size - 1, row.text());
        }

        rule(stream, 45);
        write(stream, fonts.regular, 8.5f, MUTED, LEFT, 29, "Hợp đồng thuê phòng");
        writeRight(stream, fonts.regular, 8.5f, MUTED, 29, "Trang " + pageNumber + " / " + total);
    }

    private static float width(PDType0Font font, float size, String text) throws IOException {
        return font.getStringWidth(text) * size / 1000;
    }

    private static void rule(PDPageContentStream stream, float y) throws IOException {
        rectangle(stream, RULE, LEFT, y, WIDTH, 0.65f);
    }

    private static void rectangle(PDPageContentStream stream, Color color, float x, float y, float w, float h)
            throws IOException {
        stream.setNonStrokingColor(color);
        stream.addRect(x, y, w, h);
        stream.fill();
    }

    private static void writeRight(PDPageContentStream stream, PDType0Font font, float size, Color color,
                                   float y, String text) throws IOException {
        write(stream, font, size, color, RIGHT - width(font, size, text), y, text);
    }

    private static void write(PDPageContentStream stream, PDType0Font font, float size, Color color,
                              float x, float y, String text) throws IOException {
        stream.setNonStrokingColor(color);
        stream.beginText();
        stream.setFont(font, size);
        stream.newLineAtOffset(x, y);
        // The embedded font's fi/fl/ff ligatures have no Unicode mapping in PDFBox.
        // Keep the letters searchable and copyable in names, email addresses and amenities.
        if (text.indexOf('f') >= 0) stream.showTextWithPositioning(text.split("(?<=f)"));
        else stream.showText(text);
        stream.endText();
    }
}
