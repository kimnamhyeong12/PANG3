package com.fieldwork.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fieldwork.config.FieldworkProperties;
import com.fieldwork.util.ProjectPaths;
import org.springframework.stereotype.Component;

import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * REPORT_SCHEMA v1 JSON -> 단일 HTML 문자열 (인라인 CSS, 사진은 축소 JPEG data URI).
 * 지도는 서버에서 만든 정적 위치도 이미지(D29, 핀 클릭 → 카드)를 넣고, window.REPORT_KAKAO_KEY 가 주입된
 * 화면(웹 미리보기·앱)에서만 카카오 지도로 바꿔 확대할 수 있게 한다. 위치 표는 항상 출력(행 클릭 → 카드).
 */
@Component
public class ReportHtmlRenderer {
    private static final int MAX_PHOTO_PX = 960; // 눌러서 크게 보기(D29)에 쓸 수 있는 크기
    private static final long MAX_PIXELS = 40_000_000L;
    private static final long MAX_FILE_BYTES = 25L * 1024 * 1024;
    private static final Pattern FILE_URL = Pattern.compile("^/api/files/(\\d+)/([^/\\\\]+)$");
    private static final String[] SECTION_COLORS = {
            "#2477F3", "#12A9A5", "#BE9446", "#E34D59", "#4F9588", "#1551A6", "#C87973", "#078A88"};
    /** 앱 지도 핀과 같은 규칙: 핀 채움 = 상태(완료), 테두리 = 작성자. */
    private static final String[] AUTHOR_COLORS = {
            "#2477F3", "#12A9A5", "#BE9446", "#7A5BD6", "#E34D59", "#1551A6", "#C87973", "#078A88"};
    private static final Map<String, String> GROUP_BY_LABELS = Map.of(
            "adminDong", "행정동", "year", "연도", "author", "작성자", "category", "분류");

    public static final int MAP_WIDTH = 960, MAP_HEIGHT = 560;

    private final Path uploadBase;
    private final StaticMapService staticMaps;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public ReportHtmlRenderer(FieldworkProperties properties, StaticMapService staticMaps) {
        this.uploadBase = ProjectPaths.resolve(properties.getUpload().getBaseDir()).toAbsolutePath().normalize();
        this.staticMaps = staticMaps;
    }

    /** 보고서 전체 위치도(카드 번호 = 핀 번호). HWPX 에도 쓴다. 좌표가 없거나 타일 실패면 null. */
    public StaticMapService.MapImage overviewMap(Map<String, Object> json) {
        List<StaticMapService.Marker> markers = new ArrayList<>();
        Map<String, String> colors = new LinkedHashMap<>();
        int number = 0;
        for (Object rawSection : list(json.get("sections"))) {
            for (Object raw : list(map(rawSection).get("items"))) {
                Map<String, Object> item = map(raw);
                number++;
                String color = authorColor(colors, map(item.get("author")));
                if (item.get("lat") instanceof Number lat && item.get("lng") instanceof Number lng) {
                    markers.add(new StaticMapService.Marker(number, lat.doubleValue(), lng.doubleValue(), color));
                }
            }
        }
        return staticMaps.render(markers, MAP_WIDTH, MAP_HEIGHT);
    }

    /** 건별 위치도(핀 1개). */
    public StaticMapService.MapImage singleMap(Object lat, Object lng) {
        if (!(lat instanceof Number la) || !(lng instanceof Number lo)) return null;
        return staticMaps.render(List.of(new StaticMapService.Marker(1, la.doubleValue(), lo.doubleValue(), AUTHOR_COLORS[0])), MAP_WIDTH, MAP_HEIGHT);
    }

    @SuppressWarnings("unchecked")
    public String render(Map<String, Object> json) {
        Map<String, Object> report = map(json.get("report"));
        Map<String, Object> project = map(json.get("project"));
        Map<String, Object> summary = map(json.get("summary"));
        Map<String, Object> period = map(summary.get("period"));
        boolean compiled=report.get("reportId")!=null;
        List<Map<String, Object>> sections = (List<Map<String, Object>>) (List<?>) list(json.get("sections"));
        Map<String, String> photoCache = new HashMap<>();
        Map<String, String> authorColors = new LinkedHashMap<>();

        StringBuilder html = new StringBuilder(64 * 1024);
        html.append("<!DOCTYPE html>\n<html lang=\"ko\">\n<head>\n<meta charset=\"UTF-8\">\n")
                .append("<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n")
                .append("<title>").append(esc(report.get("title"))).append("</title>\n")
                .append("<style>").append(CSS).append("</style>\n</head>\n<body>\n<main class=\"rp\">\n");

        // title block + one-line overview
        String groupBy = Objects.toString(report.get("groupBy"), "adminDong");
        List<Object> authors = list(summary.get("authors"));
        html.append("<header class=\"rp-head\">")
                .append("<div class=\"rp-kicker\">").append(esc(project.get("groupName"))).append(" · ")
                .append(esc(project.get("name"))).append("</div>")
                .append("<h1>").append(esc(report.get("title"))).append("</h1>")
                .append("<div class=\"rp-sub\">");
        if ("DRAFT".equals(report.get("status"))) html.append("<span class=\"rp-badge\">초안</span> ");
        else if (report.get("status") != null) html.append("<span class=\"rp-badge rp-final\">확정 v").append(esc(report.get("version"))).append("</span> ");
        html.append("작성날짜 ").append(esc(Objects.toString(report.get("createdAt"), Objects.toString(report.get("updatedAt"), "-")).split("T")[0]))
                .append(" · 총 ").append(esc(summary.get("totalCount"))).append("건")
                .append(" · 작성자 ").append(esc(authors.isEmpty() ? "-" : String.join(", ", authors.stream().map(String::valueOf).toList())))
                .append("</div>");
        if(compiled) html.append("<div class=\"rp-sub\">보고 대상 기간: ").append(esc(periodText(period))).append("</div>");
        html.append("</header>\n");

        // map (pins numbered like cards) + location table fallback
        List<Map<String, Object>> markers = new ArrayList<>();
        StringBuilder locationRows = new StringBuilder();
        List<Map<String,Object>> locations=new ArrayList<>();
        int number = 0;
        for (Map<String, Object> section : sections) {
            for (Object raw : list(section.get("items"))) {
                Map<String, Object> item = map(raw);
                number++;
                String color = authorColor(authorColors, map(item.get("author")));
                locations.add(Map.of("n",number,"item",item,"label",Objects.toString(section.get("label"),"")));
                if (item.get("lat") instanceof Number lat && item.get("lng") instanceof Number lng) {
                    Map<String, Object> marker = new LinkedHashMap<>();
                    marker.put("n", number);
                    marker.put("lat", lat.doubleValue());
                    marker.put("lng", lng.doubleValue());
                    marker.put("color", color);
                    marker.put("title", Objects.toString(item.get("title"), ""));
                    markers.add(marker);
                }
            }
        }
        locations.sort(java.util.Comparator.comparing(row -> Objects.toString(map(row.get("item")).get("completedAt"),"9999")));
        for(var row:locations) {
            var item=map(row.get("item"));
            locationRows.append("<tr data-n=\"").append(row.get("n")).append("\" title=\"눌러서 이 항목으로 이동\"><td class=\"rp-num\">").append(row.get("n")).append("</td><td>")
                    .append(esc(orDash(item.get("address")))).append("</td><td>").append(esc(row.get("label")))
                    .append("</td><td>").append(esc(date(item.get("completedAt")))).append("</td></tr>");
        }
        html.append("<section class=\"rp-sec rp-mapbox\">");
        StaticMapService.MapImage mapImage = overviewMap(json);
        if (mapImage != null) {
            html.append("<div class=\"rp-static\" id=\"report-static-map\"><img alt=\"위치도\" src=\"data:image/jpeg;base64,")
                    .append(Base64.getEncoder().encodeToString(mapImage.jpeg())).append("\">");
            for (StaticMapService.PinSpot spot : mapImage.pins()) {
                html.append("<a class=\"rp-hot\" href=\"#item-").append(spot.n()).append("\" data-n=\"").append(spot.n())
                        .append("\" title=\"").append(spot.n()).append("번 항목으로 이동\" style=\"left:")
                        .append(pct(spot.x())).append("%;top:").append(pct(spot.y())).append("%\"></a>");
            }
            html.append("</div>");
        }
        html.append("<div id=\"report-map\" class=\"rp-map\"></div>")
                .append("<script type=\"application/json\" id=\"report-markers\">").append(scriptJson(markers)).append("</script>");
        if (!authorColors.isEmpty()) {
            html.append("<div class=\"rp-legend\">");
            authorColors.forEach((name, color) -> html.append("<span><i style=\"border-color:").append(color).append("\"></i>")
                    .append(esc(name)).append("</span>"));
            html.append("</div>");
        }
        html.append("<div id=\"report-fallback\"><table class=\"rp-table\"><thead><tr><th class=\"rp-num\">번호</th><th>위치</th><th>")
                .append(esc(GROUP_BY_LABELS.getOrDefault(groupBy, "섹션"))).append("</th><th>완료일</th></tr></thead><tbody>");
        if (number == 0) locationRows.append("<tr><td colspan=\"4\" class=\"rp-empty\">담긴 항목이 없습니다.</td></tr>");
        html.append(locationRows).append("</tbody></table></div></section>\n");

        // sections -> cards
        number = 0;
        for (int s = 0; s < sections.size(); s++) {
            Map<String, Object> section = sections.get(s);
            String color = SECTION_COLORS[s % SECTION_COLORS.length];
            List<Object> rows = list(section.get("items"));
            html.append("<section class=\"rp-group\"><h2 style=\"border-left-color:").append(color).append("\">")
                    .append(esc(section.get("label"))).append(" <small>").append(rows.size()).append("건</small></h2>");
            for (Object raw : rows) {
                number++;
                Map<String, Object> item = map(raw);
                appendCard(html, item, number, authorColor(authorColors, map(item.get("author"))), photoCache,compiled);
            }
            html.append("</section>\n");
        }

        html.append("<footer class=\"rp-foot\">생성 ")
                .append(esc(LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"))))
                .append(report.get("reportId") == null ? "" : " · 보고서 #" + esc(report.get("reportId"))).append("</footer>\n</main>\n")
                .append("<div class=\"rp-lightbox\" id=\"rp-lightbox\" hidden><button type=\"button\" class=\"rp-lb-close\" aria-label=\"닫기\">×</button>")
                .append("<button type=\"button\" class=\"rp-lb-prev\" aria-label=\"이전 사진\">‹</button><figure><img alt=\"\"><figcaption></figcaption></figure>")
                .append("<button type=\"button\" class=\"rp-lb-next\" aria-label=\"다음 사진\">›</button></div>\n")
                .append("<script>").append(MAP_SCRIPT).append(PAGE_SCRIPT).append("</script>\n</body>\n</html>\n");
        return html.toString();
    }

    private void appendCard(StringBuilder html, Map<String, Object> item, int number, String color, Map<String, String> photoCache,boolean compiled) {
        Map<String, Object> author = map(item.get("author"));
        String title = Objects.toString(item.get("title"), "").trim();
        html.append("<article class=\"rp-card\" id=\"item-").append(number).append("\"><div class=\"rp-card-head\">")
                .append("<span class=\"rp-no\" style=\"border-color:").append(color).append("\">").append(number).append("</span><div>")
                .append("<h3>").append(esc(title.isEmpty() ? orDash(item.get("address")) : title)).append("</h3>")
                .append("<div class=\"rp-meta\">").append(esc(orDash(item.get("address"))))
                .append(" · ").append(esc(date(item.get("completedAt"))))
                .append(" · ").append(esc(author.get("name")));
        if (item.get("category") != null) html.append(" · ").append(esc(item.get("category")));
        html.append("</div></div></div>");
        if(compiled) {
            appendCompiledGrid(html,item,photoCache);
            String comment=Objects.toString(item.get("comment"),"").trim();
            html.append("<div class=\"rp-label\">본문</div><p class=\"rp-text\">").append(comment.isEmpty()?"-":multiline(comment)).append("</p></article>\n");
            return;
        }
        StringBuilder photos = new StringBuilder();
        for (Object raw : list(item.get("photos"))) {
            Map<String, Object> photo = map(raw);
            String src = embed(Objects.toString(photo.get("url"), null), photoCache);
            if (src == null) continue;
            String slot = Objects.toString(photo.get("slot"), "");
            String slotLabel=ReportStageDates.label(map(item.get("stageDates")),slotClass(slot));
            String caption = Objects.toString(photo.get("comment"), "").trim();
            photos.append("<figure><div class=\"rp-img\"><img src=\"").append(src).append("\" alt=\"")
                    .append(esc((slot + " " + caption).trim())).append("\">");
            if (!slot.isEmpty()) photos.append("<span class=\"rp-slot rp-slot-").append(slotClass(slot)).append("\">").append(esc(slotLabel)).append("</span>");
            photos.append("</div>");
            if (!caption.isEmpty()) photos.append("<figcaption>").append(multiline(caption)).append("</figcaption>");
            photos.append("</figure>");
        }
        if (!photos.isEmpty()) html.append("<div class=\"rp-photos\">").append(photos).append("</div>");
        // 위치도(왼쪽) + 본문(오른쪽). 좁은 화면에서는 위아래로 (D35)
        StaticMapService.MapImage map = item.get("lat") instanceof Number lat && item.get("lng") instanceof Number lng
                ? staticMaps.render(List.of(new StaticMapService.Marker(number, lat.doubleValue(), lng.doubleValue(), color)), 640, 400)
                : null;
        html.append("<div class=\"rp-detail").append(map == null ? " rp-nomap" : "").append("\">");
        if (map != null) {
            html.append("<figure class=\"rp-locmap\"><img src=\"data:image/jpeg;base64,")
                    .append(Base64.getEncoder().encodeToString(map.jpeg())).append("\" alt=\"위치도 ")
                    .append(esc(orDash(item.get("address")))).append("\"><figcaption>위치도 · ")
                    .append(esc(orDash(item.get("address")))).append("</figcaption></figure>");
        }
        html.append("<div class=\"rp-detail-text\">");
        String comment = Objects.toString(item.get("comment"), "").trim();
        html.append("<div class=\"rp-label\">본문</div><p class=\"rp-text\">")
                .append(comment.isEmpty() ? "-" : multiline(comment)).append("</p>");
        html.append("</div></div></article>\n");
    }

    private static String periodText(Map<String,Object> period) {
        String from=Objects.toString(period.get("from"),""),to=Objects.toString(period.get("to"),"");
        return from.isBlank()&&to.isBlank()?"완료일 미기록":from.equals(to)?from:(from.isBlank()?"미기록":from)+" ~ "+(to.isBlank()?"미기록":to);
    }
    private void appendCompiledGrid(StringBuilder html,Map<String,Object> item,Map<String,String> cache) {
        String mapSource=embed(Objects.toString(item.get("locationMapImage"),null),cache);
        if(mapSource==null) {
            var image=singleMap(item.get("lat"),item.get("lng"));
            if(image!=null) mapSource="data:image/jpeg;base64,"+Base64.getEncoder().encodeToString(image.jpeg());
        }
        html.append("<div class=\"rp-compiled-grid\"><figure class=\"rp-compiled-map\">");
        if(mapSource!=null) html.append("<img alt=\"위치도\" src=\"").append(mapSource).append("\">");
        else html.append("<div class=\"rp-missing\">위치도 미등록</div>");
        html.append("<figcaption>위치도</figcaption></figure>");
        for(int i=0;i<3;i++) {
            String label=ReportStageDates.LABELS.get(i),type=ReportStageDates.TYPES.get(i); boolean found=false;
            html.append("<figure class=\"rp-compiled-stage\">");
            for(Object raw:list(item.get("photos"))) {
                var photo=map(raw); if(!label.equals(photo.get("slot"))) continue;
                String src=embed(Objects.toString(photo.get("url"),null),cache); if(src==null) continue;
                found=true; html.append("<img src=\"").append(src).append("\" alt=\"").append(esc(label)).append("\">");
                if(photo.get("comment")!=null) html.append("<p>").append(multiline(photo.get("comment").toString())).append("</p>");
            }
            if(!found) html.append("<div class=\"rp-missing\">사진 미등록</div>");
            html.append("<figcaption>").append(esc(ReportStageDates.label(map(item.get("stageDates")),type))).append("</figcaption></figure>");
        }
        html.append("</div>");
        for(Object raw:list(item.get("photos"))) {
            var photo=map(raw); if(ReportStageDates.LABELS.contains(Objects.toString(photo.get("slot"),""))) continue;
            String src=embed(Objects.toString(photo.get("url"),null),cache); if(src==null) continue;
            html.append("<figure class=\"rp-extra\"><img style=\"max-width:100%\" src=\"").append(src).append("\" alt=\"추가 현장사진\"><figcaption>")
                    .append(multiline(Objects.toString(photo.get("comment"),""))).append("</figcaption></figure>");
        }
    }

    private static String authorColor(Map<String, String> colors, Map<String, Object> author) {
        String name = Objects.toString(author.get("name"), "-");
        return colors.computeIfAbsent(name, key -> AUTHOR_COLORS[colors.size() % AUTHOR_COLORS.length]);
    }

    private static String slotClass(String slot) {
        return switch (slot) {
            case "작업 전" -> "before";
            case "작업 중" -> "during";
            case "작업 후" -> "after";
            default -> "etc";
        };
    }

    /** /api/files/{taskId}/{name} -> downscaled JPEG data URI, or null on any failure. */
    String embed(String url, Map<String, String> cache) {
        if (url == null) return null;
        if (cache.containsKey(url)) return cache.get(url);
        String result = null;
        try {
            Path file = resolveFile(url);
            BufferedImage source = file == null ? null : readDownscaled(file);
            if (source != null) try {
                result = "data:image/jpeg;base64," + Base64.getEncoder().encodeToString(toJpeg(source));
            } finally { source.flush(); }
        } catch (Exception | OutOfMemoryError ignored) {
            result = null;
        }
        cache.put(url, result);
        return result;
    }

    /** Maps a public /api/files/{taskId}/{name} URL to the stored file (same rules as FileController), or null. */
    public Path resolveFile(String url) {
        if (url == null) return null;
        try {
            Matcher m = FILE_URL.matcher(url);
            if (!m.matches() || m.group(2).equals("..") || m.group(2).equals(".")) return null;
            Path dir = uploadBase.resolve(m.group(1)).normalize();
            Path file = dir.resolve(m.group(2)).normalize();
            if (!file.startsWith(dir) || !Files.isRegularFile(file)) return null;
            Path realDir = dir.toRealPath();
            if (!realDir.startsWith(uploadBase.toRealPath()) || !file.toRealPath().startsWith(realDir)) return null;
            return file;
        } catch (Exception ex) {
            return null;
        }
    }

    /** Reads the header first; skips huge files/images and subsamples while decoding. */
    private static BufferedImage readDownscaled(Path file) throws java.io.IOException {
        if (Files.size(file) > MAX_FILE_BYTES) return null;
        try (ImageInputStream in = ImageIO.createImageInputStream(file.toFile())) {
            if (in == null) return null;
            Iterator<ImageReader> readers = ImageIO.getImageReaders(in);
            if (!readers.hasNext()) return null;
            ImageReader reader = readers.next();
            try {
                reader.setInput(in, true, true);
                int w = reader.getWidth(0), h = reader.getHeight(0);
                if (w <= 0 || h <= 0 || (long) w * h > MAX_PIXELS) return null;
                ImageReadParam param = reader.getDefaultReadParam();
                int step = Math.max(1, Math.max(w, h) / MAX_PHOTO_PX);
                if (step > 1) param.setSourceSubsampling(step, step, 0, 0);
                return reader.read(0, param);
            } finally {
                reader.dispose();
            }
        }
    }

    private static byte[] toJpeg(BufferedImage source) throws java.io.IOException {
        int w = source.getWidth(), h = source.getHeight();
        double scale = Math.min(1.0, (double) MAX_PHOTO_PX / Math.max(w, h));
        int tw = Math.max(1, (int) Math.round(w * scale)), th = Math.max(1, (int) Math.round(h * scale));
        BufferedImage target = new BufferedImage(tw, th, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = target.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, tw, th);
            g.drawImage(source, 0, 0, tw, th, null);
        } finally {
            g.dispose();
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        var writer = ImageIO.getImageWritersByFormatName("jpg").next();
        try (var stream = new javax.imageio.stream.MemoryCacheImageOutputStream(out)) {
            writer.setOutput(stream);
            var param = writer.getDefaultWriteParam();
            param.setCompressionMode(javax.imageio.ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(0.7f);
            writer.write(null, new javax.imageio.IIOImage(target, null, null), param);
        } finally { writer.dispose(); target.flush(); }
        return out.toByteArray();
    }

    // ---------- small helpers ----------

    public static String esc(Object value) {
        if (value == null) return "";
        String text = value.toString();
        StringBuilder out = new StringBuilder(text.length() + 16);
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            switch (c) {
                case '&' -> out.append("&amp;");
                case '<' -> out.append("&lt;");
                case '>' -> out.append("&gt;");
                case '"' -> out.append("&quot;");
                case '\'' -> out.append("&#39;");
                default -> out.append(c);
            }
        }
        return out.toString();
    }

    private static String multiline(String text) {
        return esc(text).replace("\r\n", "\n").replace("\n", "<br>");
    }

    private String scriptJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value)
                    .replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026");
        } catch (Exception ex) {
            return "[]";
        }
    }

    private static String pct(double ratio) {
        return String.format(java.util.Locale.ROOT, "%.2f", Math.max(0, Math.min(1, ratio)) * 100);
    }

    private static String date(Object value) {
        String text = Objects.toString(value, "");
        if (text.isEmpty()) return "-";
        return text.length() >= 10 ? text.substring(0, 10) : text;
    }

    private static Object orDash(Object value) {
        return value == null || value.toString().isBlank() ? "-" : value;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object value) {
        return value instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    @SuppressWarnings("unchecked")
    private static List<Object> list(Object value) {
        return value instanceof List<?> l ? (List<Object>) l : List.of();
    }

    private static final String CSS = """
            *{box-sizing:border-box}
            body{margin:0;background:#F4F8FF;color:#10285B;font-family:'Pretendard','Apple SD Gothic Neo','Malgun Gothic','Noto Sans KR',sans-serif;font-size:14px;line-height:1.6;-webkit-text-size-adjust:100%}
            .rp{max-width:920px;margin:0 auto;padding:24px 16px 40px}
            .rp-head{background:#FFFFFF;border:1px solid #DCE7F5;border-radius:16px;padding:22px 20px;margin-bottom:16px;border-top:5px solid #2477F3}
            .rp-kicker{color:#607195;font-size:13px}
            .rp-head h1{margin:4px 0 6px;font-size:24px;line-height:1.3;word-break:keep-all}
            .rp-sub{color:#607195;font-size:13px}
            .rp-badge{display:inline-block;padding:1px 9px;border-radius:999px;background:#F8F2E7;color:#866320;font-size:12px;font-weight:600}
            .rp-badge.rp-final{background:#ECF5F2;color:#326F64}
            .rp-sec{background:#FFFFFF;border:1px solid #DCE7F5;border-radius:16px;padding:16px;margin-bottom:16px}
            .rp-map{display:none;width:100%;height:420px;border-radius:12px;border:1px solid #DCE7F5;overflow:hidden}
            .rp-static{position:relative;border-radius:12px;border:1px solid #DCE7F5;overflow:hidden;line-height:0}
            .rp-static img{display:block;width:100%;height:auto}
            .rp-hot{position:absolute;width:36px;height:36px;transform:translate(-50%,-50%);border-radius:50%}
            .rp-hot:hover,.rp-hot:focus,.rp-hot.rp-on{outline:3px solid #7A5BD6;outline-offset:-3px}
            .rp-table tbody tr[data-n]{cursor:pointer}
            .rp-table tbody tr[data-n]:hover td{background:#F4F8FF}
            .rp-img img{cursor:zoom-in}
            .rp-lightbox{position:fixed;inset:0;z-index:50;background:rgba(10,20,40,.88);display:flex;align-items:center;justify-content:center;padding:48px 56px}
            .rp-lightbox[hidden]{display:none}
            .rp-lightbox figure{margin:0;max-width:100%;max-height:100%;display:flex;flex-direction:column;align-items:center}
            .rp-lightbox img{max-width:100%;max-height:calc(100vh - 140px);object-fit:contain;border-radius:8px;background:#FFFFFF}
            .rp-lightbox figcaption{color:#FFFFFF;font-size:14px;margin-top:10px;text-align:center;max-width:720px;word-break:break-all}
            .rp-lightbox button{position:absolute;border:0;background:rgba(255,255,255,.15);color:#FFFFFF;font-size:30px;line-height:1;width:44px;height:44px;border-radius:50%;cursor:pointer}
            .rp-lb-close{top:12px;right:12px}.rp-lb-prev{left:8px;top:50%;margin-top:-22px}.rp-lb-next{right:8px;top:50%;margin-top:-22px}
            .rp-legend{display:flex;flex-wrap:wrap;gap:6px 14px;margin:10px 2px 0;font-size:12px;color:#607195}
            .rp-legend i{display:inline-block;width:12px;height:12px;border-radius:50%;background:#4F9588;border:3px solid #94A3B8;margin-right:5px;vertical-align:-1px}
            .rp-table{width:100%;border-collapse:collapse;margin-top:12px;font-size:13px}
            .rp-table th,.rp-table td{border:1px solid #DCE7F5;padding:7px 9px;text-align:left;vertical-align:top;word-break:break-all}
            .rp-table thead th{background:#E8F2FF;color:#1551A6;font-weight:600}
            .rp-num{text-align:center !important;width:56px;white-space:nowrap}
            .rp-empty{text-align:center !important;color:#93A1BA}
            .rp-pin{position:relative;width:30px;height:38px;cursor:pointer;filter:drop-shadow(0 2px 3px rgba(0,0,0,.3))}
            .rp-pin-body{position:absolute;left:1px;top:1px;width:28px;height:28px;border-radius:50% 50% 50% 0;border:4px solid #94A3B8;background:#4F9588;transform:rotate(-45deg);box-shadow:0 0 0 1px rgba(255,255,255,.95)}
            .rp-pin-n{position:absolute;left:0;top:7px;width:30px;text-align:center;color:#FFFFFF;font-size:11px;font-weight:800;line-height:14px}
            .rp-group h2{margin:22px 0 10px;padding:8px 12px;font-size:17px;background:#FFFFFF;border:1px solid #DCE7F5;border-left:6px solid #2477F3;border-radius:10px}
            .rp-group h2 small{color:#607195;font-weight:500;font-size:13px}
            .rp-card{background:#FFFFFF;border:1px solid #DCE7F5;border-radius:16px;padding:16px;margin-bottom:12px;break-inside:avoid;page-break-inside:avoid;scroll-margin-top:12px;transition:box-shadow .3s}
            .rp-card.rp-hit{box-shadow:0 0 0 3px #7A5BD6}
            .rp-card-head{display:flex;align-items:flex-start;gap:10px;margin-bottom:12px}
            .rp-card-head h3{margin:0;font-size:17px;line-height:1.35;word-break:keep-all}
            .rp-no{flex:none;width:30px;height:30px;border-radius:50%;background:#4F9588;border:3px solid #94A3B8;color:#FFFFFF;font-size:12px;font-weight:800;display:inline-flex;align-items:center;justify-content:center}
            .rp-meta{color:#607195;font-size:12px;margin-top:2px}
            .rp-photos{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
            .rp-compiled-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid #CBD5E1;border-left:1px solid #CBD5E1;margin:12px 0}
            .rp-compiled-grid figure{margin:0;min-width:0;border-right:1px solid #CBD5E1;border-bottom:1px solid #CBD5E1;text-align:center}
            .rp-compiled-map{grid-column:1/-1}.rp-compiled-map img{width:100%;aspect-ratio:2.5;object-fit:contain;display:block}
            .rp-compiled-stage img{width:100%;aspect-ratio:1;object-fit:contain;display:block}.rp-compiled-grid figcaption{padding:9px 4px;font-size:12px;overflow-wrap:anywhere}
            .rp-compiled-grid p{font-size:12px;white-space:normal;padding:0 6px}.rp-missing{min-height:110px;display:grid;place-items:center;color:#64748B;font-size:12px}
            .rp-photos figure{margin:0}
            .rp-img{position:relative;border-radius:10px;overflow:hidden;background:#D5E0EC;aspect-ratio:4/3}
            .rp-img img{display:block;width:100%;height:100%;object-fit:cover}
            .rp-slot{position:absolute;left:8px;top:8px;padding:1px 8px;border-radius:6px;color:#FFFFFF;font-size:11px;font-weight:700;background:#607195}
            .rp-slot-before{background:#E34D59}.rp-slot-during{background:#BE9446}.rp-slot-after{background:#4F9588}
            .rp-photos figcaption{font-size:13px;color:#10285B;padding:6px 2px 0;word-break:break-all}
            .rp-label{font-size:12px;font-weight:700;color:#1551A6;margin-top:12px}
            .rp-detail{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:14px;align-items:start;margin-top:12px}
            .rp-detail.rp-nomap{display:block;margin-top:0}
            .rp-detail-text>.rp-label:first-child{margin-top:0}
            .rp-nomap .rp-detail-text>.rp-label:first-child{margin-top:12px}
            .rp-locmap{margin:0;border:1px solid #DCE7F5;border-radius:10px;overflow:hidden;background:#E8EEF5}
            .rp-locmap img{display:block;width:100%;height:auto;cursor:zoom-in}
            .rp-locmap figcaption{font-size:12px;color:#607195;padding:5px 8px;background:#FFFFFF;border-top:1px solid #DCE7F5;word-break:break-all}
            .rp-text{margin:2px 0 4px;word-break:break-all}
            .rp-foot{text-align:center;color:#93A1BA;font-size:12px;margin-top:8px}
            @media (max-width:640px){.rp-detail{grid-template-columns:1fr}.rp-locmap img{height:200px;object-fit:cover}}
            @media (max-width:520px){.rp-head h1{font-size:20px}.rp-map{height:300px}.rp-photos{grid-template-columns:repeat(2,1fr)}}
            @page{size:A4;margin:14mm}
            @media print{body{background:#FFFFFF;font-size:12px}.rp{max-width:none;padding:0}.rp-head,.rp-sec{border:none;border-radius:0;padding:0;margin-bottom:14px}.rp-head{border-top:4px solid #2477F3;padding-top:8px}.rp-map,.rp-lightbox{display:none !important}#report-static-map{display:block !important}#report-fallback{display:block !important}.rp-group h2{break-after:avoid;page-break-after:avoid}.rp-table thead{display:table-header-group}.rp-table tr{break-inside:avoid;page-break-inside:avoid}.rp-card{border:1px solid #DCE7F5}.rp-foot{display:none}}
            """;

    /** 표 행·정적 지도 핀 → 카드 이동, 사진 눌러 크게 보기(좌우 넘김, Esc 닫기). */
    private static final String PAGE_SCRIPT = """
            (function(){function go(n){var card=document.getElementById('item-'+n);if(!card)return;
            card.scrollIntoView({behavior:'smooth',block:'start'});card.classList.add('rp-hit');
            setTimeout(function(){card.classList.remove('rp-hit');},1600);}
            document.querySelectorAll('.rp-table tbody tr[data-n]').forEach(function(tr){tr.addEventListener('click',function(){
            var n=tr.getAttribute('data-n');document.querySelectorAll('.rp-hot').forEach(function(h){h.classList.toggle('rp-on',h.getAttribute('data-n')===n);});go(n);});});
            document.querySelectorAll('.rp-hot').forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();go(a.getAttribute('data-n'));});});
            var box=document.getElementById('rp-lightbox');if(!box)return;var img=box.querySelector('img'),cap=box.querySelector('figcaption');
            var all=[].slice.call(document.querySelectorAll('.rp-photos img,.rp-locmap img')),at=-1;
            function show(i){if(!all.length)return;at=(i+all.length)%all.length;var src=all[at];img.src=src.src;img.alt=src.alt;
            var fig=src.closest('figure'),fc=fig&&fig.querySelector('figcaption');cap.textContent=(fc?fc.textContent:src.alt)||'';
            box.hidden=false;document.body.style.overflow='hidden';}
            function hide(){box.hidden=true;at=-1;document.body.style.overflow='';}
            all.forEach(function(el,i){el.addEventListener('click',function(){show(i);});});
            box.querySelector('.rp-lb-close').onclick=hide;box.querySelector('.rp-lb-prev').onclick=function(e){e.stopPropagation();show(at-1);};
            box.querySelector('.rp-lb-next').onclick=function(e){e.stopPropagation();show(at+1);};
            box.addEventListener('click',function(e){if(e.target===box)hide();});
            document.addEventListener('keydown',function(e){if(box.hidden)return;if(e.key==='Escape')hide();else if(e.key==='ArrowLeft')show(at-1);else if(e.key==='ArrowRight')show(at+1);});})();
            """;

    private static String markerLayoutScript() {
        try (var stream = ReportHtmlRenderer.class.getResourceAsStream("/report-marker-layout.js")) {
            if (stream == null) throw new IllegalStateException("Missing report marker layout script");
            return new String(stream.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8)
                    .replace("export function ", "function ");
        } catch (java.io.IOException ex) {
            throw new IllegalStateException("Cannot load report marker layout script", ex);
        }
    }

    private static final String MAP_SCRIPT = markerLayoutScript() + """
            (function(){var el=document.getElementById('report-map');if(!el)return;var data=[];
            try{data=JSON.parse(document.getElementById('report-markers').textContent||'[]');}catch(e){data=[];}
            var key=window.REPORT_KAKAO_KEY;if(!key||!data.length)return;
            var still=document.getElementById('report-static-map');
            function fail(){el.style.display='none';if(still)still.style.display='';}
            el.style.display='block';var s=document.createElement('script');
            s.src='https://dapi.kakao.com/v2/maps/sdk.js?appkey='+encodeURIComponent(key)+'&autoload=false';
            s.onerror=fail;
            s.onload=function(){if(!window.kakao||!kakao.maps){fail();return;}kakao.maps.load(function(){
            if(still)still.style.display='none';
            var map=new kakao.maps.Map(el,{center:new kakao.maps.LatLng(data[0].lat,data[0].lng),level:5});
            map.addControl(new kakao.maps.ZoomControl(),kakao.maps.ControlPosition.RIGHT);
            var bounds=new kakao.maps.LatLngBounds();
            data.forEach(function(m){bounds.extend(new kakao.maps.LatLng(m.lat,m.lng));});
            function pick(n){var card=document.getElementById('item-'+n);if(!card)return;
            card.scrollIntoView({behavior:'smooth',block:'start'});card.classList.add('rp-hit');
            setTimeout(function(){card.classList.remove('rp-hit');},1600);}
            function makePin(m,active,onPick){
            var pin=document.createElement('div');pin.className='rp-pin';pin.title=m.n+'. '+m.title;
            var body=document.createElement('div');body.className='rp-pin-body';body.style.borderColor=m.color;
            var n=document.createElement('span');n.className='rp-pin-n';n.textContent=String(m.n);
            pin.appendChild(body);pin.appendChild(n);
            pin.onclick=function(){onPick(m.n);};return pin;}
            if(data.length>1)map.setBounds(bounds,72,64,72,64);
            createReportMarkerLayer(map,kakao,el,data,makePin,pick);});};
            document.head.appendChild(s);})();
            """;
}
