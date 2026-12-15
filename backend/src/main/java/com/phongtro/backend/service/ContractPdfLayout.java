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

    byte[] render(String code, String content, boolean sandbox, boolean hostedUat, Contract receipt) throws IOException {
        try (var document = new PDDocument()) {
            var fonts = new Fonts(loadFont(document, "Regular"), loadFont(document, "Bold"));
            document.getDocumentInformation().setTitle("Hợp đồng thuê phòng " + code);
            var pages = paginate(content, fonts);
            var last = pages.get(pages.size() - 1);
            if (!last.isEmpty()) {
                Row row = last.get(last.size() - 1);
                if (row.top() - row.style().leading - row.paddingTop() - row.paddingBottom()
                        < BOTTOM + BOX_HEIGHT + 16) pages.add(List.of());
            }
            document.getDocumentInformation().setCustomMetadataValue(SIGNING_AREA, "1");
            for (int i = 0; i < pages.size(); i++) {
                var page = new PDPage(PDRectangle.A4);
                document.addPage(page);
                try (var stream = new PDPageContentStream(document, page)) {
                    drawPage(stream, fonts, pages.get(i), code, sandbox, hostedUat, i + 1, pages.size());
                    if (i == pages.size() - 1) {
                        for (boolean tenant : new boolean[]{false, true}) {
                            Instant at = receipt == null ? null : tenant ? receipt.getTenantSignedAt() : receipt.getLandlordSignedAt();
                            String name = at == null ? "" : (tenant ? receipt.getTenant() : receipt.getLandlord()).getFullName();
                            String txn = at == null ? "" : tenant ? receipt.getTenantSignTxnId() : receipt.getLandlordSignTxnId();
                            drawBox(stream, fonts, xFor(tenant), BOTTOM, tenant, name,
                                    at == null ? (receipt == null ? "" : "Chưa ký") : sandbox ? "Đã ký mô phỏng" : "Đã ghi nhận ký (hồ sơ cũ)",
                                    at == null ? "" : SIGN_TIME.format(at) + " (GMT+7)", txn);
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
                                String name, String status, String when, String reference) throws IOException {
        rectangle(stream, PALE_GREEN, x, y, BOX_WIDTH, BOX_HEIGHT);
        rectangle(stream, GREEN, x, y + BOX_HEIGHT - 3, BOX_WIDTH, 3);
        write(stream, fonts.bold, 9, GREEN, x + 10, y + 84, tenant ? "BÊN B · BÊN THUÊ" : "BÊN A · BÊN CHO THUÊ");
        write(stream, fonts.bold, 10, INK, x + 10, y + 68, status);
        if (name != null && !name.isBlank()) {
            var lines = wrap(name.replaceAll("\\p{Cc}", " ").strip(), fonts.bold, 9, BOX_WIDTH - 20);
            for (int i = 0; i < Math.min(2, lines.size()); i++)
                write(stream, fonts.bold, 9, INK, x + 10, y + 53 - i * 12, lines.get(i));
        }
        write(stream, fonts.regular, 8, MUTED, x + 10, y + 25, when);
        if (reference != null && !reference.isBlank()) {
            stream.beginText();
            stream.setFont(fonts.regular, 7);
            stream.newLineAtOffset(x + 10, y + 11);
            // Keep transaction IDs copyable even when the font would substitute an "ff" ligature.
            stream.showTextWithPositioning(wrap(reference, fonts.regular, 7, BOX_WIDTH - 20).get(0).split(""));
            stream.endText();
        }
    }

    // The widget is part of the revision sent to SmartCA. Never rewrite an already signed PDF.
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
                    "Mã giao dịch ký", transactionId);
        }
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
            if (panel) minimumBlockHeight += 24 + Style.BODY.leading;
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

    private static void drawPage(PDPageContentStream stream, Fonts fonts, List<Row> page, String code,
                                 boolean sandbox, boolean hostedUat, int pageNumber, int total) throws IOException {
        write(stream, fonts.bold, 12, GREEN, LEFT, 795, "SmartRental");
        String reference = "Mã hợp đồng " + code;
        writeRight(stream, fonts.regular, 9, MUTED, 796, reference);
        rule(stream, 782);

        if (sandbox || hostedUat) {
            rectangle(stream, PALE_AMBER, LEFT, 758, WIDTH, 17);
            write(stream, fonts.bold, 8.5f, AMBER, LEFT + PANEL_INSET, 764,
                    hostedUat ? "BẢN THỬ NGHIỆM - VNPT SMARTCA DEMO (UAT)"
                            : "BẢN MÔ PHỎNG - KHÔNG CHỨA CHỮ KÝ SỐ SMARTCA THẬT");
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
        stream.showText(text);
        stream.endText();
    }
}
