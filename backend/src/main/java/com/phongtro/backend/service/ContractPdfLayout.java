package com.phongtro.backend.service;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.text.Normalizer;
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

    byte[] render(String code, String content, boolean sandbox, boolean hostedUat) throws IOException {
        try (var document = new PDDocument()) {
            var fonts = new Fonts(loadFont(document, "Regular"), loadFont(document, "Bold"));
            document.getDocumentInformation().setTitle("Hợp đồng thuê phòng " + code);
            var pages = paginate(content, fonts);
            for (int i = 0; i < pages.size(); i++) {
                var page = new PDPage(PDRectangle.A4);
                document.addPage(page);
                try (var stream = new PDPageContentStream(document, page)) {
                    drawPage(stream, fonts, pages.get(i), code, sandbox, hostedUat, i + 1, pages.size());
                }
            }
            var bytes = new ByteArrayOutputStream();
            document.save(bytes);
            return bytes.toByteArray();
        }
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
