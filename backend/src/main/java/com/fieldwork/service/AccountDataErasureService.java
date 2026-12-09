package com.fieldwork.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fieldwork.config.FieldworkProperties;
import com.fieldwork.util.ProjectPaths;
import java.nio.file.*;
import java.time.LocalDateTime;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.transaction.support.*;
import org.springframework.transaction.PlatformTransactionManager;

/** Invoked only by authenticated, explicitly confirmed account withdrawal. */
@Service
public class AccountDataErasureService {
    private static final Logger log = LoggerFactory.getLogger(AccountDataErasureService.class);
    private final NamedParameterJdbcTemplate sql;
    private final ObjectMapper json;
    private final Path uploads, output;
    private final TransactionTemplate filesTransaction;
    public AccountDataErasureService(JdbcTemplate jdbc, ObjectMapper json, FieldworkProperties properties,
                                    PlatformTransactionManager manager) {
        this.sql = new NamedParameterJdbcTemplate(jdbc); this.json = json;
        uploads = ProjectPaths.resolve(properties.getUpload().getBaseDir()).toAbsolutePath().normalize();
        output = ProjectPaths.resolve(properties.getAi().getOutputDir()).toAbsolutePath().normalize();
        filesTransaction = new TransactionTemplate(manager);
        filesTransaction.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void eraseAuthoredWork(Long userId) {
        Map<String,Object> p = new HashMap<>(); p.put("user", userId);
        sql.update("delete from play_receipts where user_id=:user",p);
        sql.update("delete from trial_usage where user_id=:user",p);
        sql.update("delete from subscription_access_grants where user_id=:user",p);
        List<Long> tasks = ids("select task_id from task where created_by_user_id=:user", p);
        p.put("tasks", nonempty(tasks));
        List<Long> progress = ids("select progress_id from task_progress where performed_by_user_id=:user or task_id in (:tasks)", p);
        p.put("progress", nonempty(progress));
        List<Long> reports = ids("select report_id from compiled_reports where created_by_user_id=:user", p);
        p.put("reports", nonempty(reports));
        Set<String> files = new LinkedHashSet<>();
        sql.query("select report_file_path,location_map_image,field_photos from task_progress where progress_id in (:progress)", p, rs -> {
            collectPaths(rs.getString(1), files); collectPaths(rs.getString(2), files);
            String photos = rs.getString(3);
            if (photos != null) collectPaths(parse(photos), files);
        });
        // Final reports contain copies of rows and URLs; deleting source rows alone is insufficient.
        Set<Long> taskIds = new HashSet<>(tasks), progressIds = new HashSet<>(progress);
        Set<Long> projects = new HashSet<>(ids("select project_id from projects where created_by_user_id=:user", p));
        Map<Long,Set<Long>> contributed = new HashMap<>();
        sql.query("select report_id,progress_id from compiled_report_items where added_by_user_id=:user",p,rs -> {
            contributed.computeIfAbsent(rs.getLong(1), ignored -> new HashSet<>()).add(rs.getLong(2));
        });
        for (Map<String,Object> row : sql.queryForList("select report_id,snapshot_json from compiled_reports where snapshot_json is not null for update", p)) {
            Object raw = row.get("snapshot_json");
            String value = raw instanceof byte[] bytes ? new String(bytes, java.nio.charset.StandardCharsets.UTF_8) : Objects.toString(raw, null);
            if (value == null) continue;
            Map<String,Object> snapshot = asMap(parse(value));
            Long reportId = ((Number)row.get("report_id")).longValue();
            // An authored compilation may include other members' photos: do not unlink those originals.
            if (reports.contains(reportId)) continue;
            boolean changed = redactSnapshot(snapshot, userId, taskIds, progressIds, files);
            Set<Long> copied = contributed.getOrDefault(reportId, Set.of());
            if (!copied.isEmpty()) changed |= redactSnapshot(snapshot, userId, Set.of(), copied, new HashSet<>());
            Map<String,Object> project = asMap(snapshot.get("project"));
            if (projects.contains(number(project.get("projectId")))) { project.put("name","공유 프로젝트"); changed=true; }
            if (changed) {
                sql.update("update compiled_reports set snapshot_json=cast(:snapshot as jsonb),updated_at=:updated where report_id=:id",
                    Map.of("snapshot", stringify(snapshot), "updated", LocalDateTime.now(), "id", row.get("report_id")));
            }
        }
        sql.update("delete from compiled_report_items where report_id in (:reports) or progress_id in (:progress) or added_by_user_id=:user", p);
        sql.update("delete from compiled_reports where report_id in (:reports)", p);
        sql.update("update compiled_reports set finalized_by_user_id=null where finalized_by_user_id=:user",p);
        sql.update("delete from task_transfer_items where task_id in (:tasks) or request_id in (select id from task_transfer_requests where sender_user_id=:user or recipient_user_id=:user)", p);
        sql.update("delete from task_transfer_requests where sender_user_id=:user or recipient_user_id=:user", p);
        sql.update("delete from project_tasks where task_id in (:tasks)", p);
        sql.update("delete from task_assignments where task_id in (:tasks) or assignee_id=:user or assigned_by=:user", p);
        sql.update("delete from navigation_handoffs where user_id=:user or task_id in (:tasks)", p);
        sql.update("delete from task_progress where progress_id in (:progress)", p);
        sql.update("delete from task where task_id in (:tasks)", p);
        sql.update("update task set current_assignee_user_id=null where current_assignee_user_id=:user", p);
        sql.update("update task set project_place_id=null where project_place_id in (select place_id from project_places where created_by_user_id=:user)", p);
        sql.update("delete from project_places where created_by_user_id=:user", p);
        // Keep other members' work attached to its shared container, but erase the departed creator's metadata.
        sql.update("update projects set name='공유 프로젝트',created_by_user_id=null where created_by_user_id=:user", p);
        sql.update("delete from group_invite_links where creator_user_id=:user", p);
        sql.update("delete from email_challenges where user_id=:user", p);
        sql.update("delete from notification_preferences where user_id=:user", p);
        sql.update("delete from push_tokens where user_id=:user", p);
        sql.update("delete from auth_sessions where user_id=:user", p);
        sql.update("delete from group_invitations where inviter_id=:user or invitee_id=:user", p);
        for (String key : sql.queryForList("select a.storage_key from support_attachments a join support_inquiries i on i.id=a.inquiry_id where i.user_id=:user", p, String.class)) files.add(uploads.resolve("support").resolve(key).toString());
        sql.update("delete from support_attachments where inquiry_id in (select id from support_inquiries where user_id=:user)",p);
        sql.update("delete from support_inquiries where user_id=:user",p);
        sql.query("select photo_key,screenshot_key from facility_applications where user_id=:user",p,rs -> {
            for (int column=1;column<=2;column++) if(rs.getString(column)!=null) files.add(uploads.resolve("facility-evidence").resolve(rs.getString(column)).toString());
        });
        sql.update("delete from registered_facilities where application_id in (select id from facility_applications where user_id=:user)",p);
        sql.update("delete from facility_applications where user_id=:user",p);
        // Include originals that were uploaded but never attached to a saved report.
        collectOwnedFiles(userId, taskIds, files);
        for (String file : files) queueFile(file);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { drainFiles(); }
            });
        }
    }

    static boolean redactSnapshot(Map<String,Object> snapshot, Long user, Set<Long> tasks, Set<Long> progress, Set<String> removedFiles) {
        boolean changed = false;
        Object sectionsValue = snapshot.get("sections");
        if (!(sectionsValue instanceof List<?> sections)) return false;
        Set<String> authors = new LinkedHashSet<>(); int total = 0;
        List<Map<String,Object>> counts = new ArrayList<>();
        for (Object sectionValue : sections) {
            Map<String,Object> section = asMap(sectionValue);
            if (!(section.get("items") instanceof List<?> items)) continue;
            List<Object> retained = new ArrayList<>();
            for (Object item : items) {
                Map<String,Object> row = asMap(item), author = asMap(row.get("author"));
                boolean remove = Objects.equals(number(author.get("userId")), user)
                    || tasks.contains(number(row.get("taskId"))) || progress.contains(number(row.get("progressId")));
                if (remove) { collectPaths(row, removedFiles); changed = true; }
                else { retained.add(item); if (author.get("name") instanceof String name) authors.add(name); }
            }
            section.put("items", retained); section.put("count", retained.size()); total += retained.size();
            Map<String,Object> count = new LinkedHashMap<>();
            count.put("key", section.get("key")); count.put("label", section.get("label")); count.put("count", retained.size()); counts.add(count);
        }
        if (changed) {
            Map<String,Object> summary = asMap(snapshot.get("summary"));
            summary.put("totalCount", total); summary.put("authors", new ArrayList<>(authors)); summary.put("bySection", counts);
            snapshot.put("summary", summary);
        }
        return changed;
    }
    private void collectOwnedFiles(Long user, Set<Long> tasks, Set<String> files) {
        if (!Files.isDirectory(uploads) || Files.isSymbolicLink(uploads)) return;
        try (var stream = Files.walk(uploads, 3)) {
            stream.filter(p -> Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS)).forEach(p -> {
                Path relative = uploads.relativize(p);
                boolean evidence = relative.getNameCount()==3 && Set.of("support","facility-evidence").contains(relative.getName(0).toString()) && relative.getName(1).toString().equals(user.toString());
                if (evidence || p.getFileName().toString().contains("_u"+user+"_") || relative.getNameCount()==2 && tasks.stream().anyMatch(id -> relative.getName(0).toString().equals(id.toString()))) files.add(p.toString());
            });
        } catch (java.io.IOException e) { throw new IllegalStateException("계정 첨부파일 목록을 확인하지 못했습니다.", e); }
    }
    private void queueFile(String value) {
        Path path = safePath(value); if (path == null) return;
        Map<String,Object> p = Map.of("path", path.toString());
        if (sql.queryForObject("select count(*) from account_erasure_files where path=:path", p, Long.class)==0)
            sql.update("insert into account_erasure_files(path) values (:path)", p);
    }
    @Scheduled(fixedDelay=3600000, initialDelay=120000)
    public void drainFiles() {
        try {
            filesTransaction.executeWithoutResult(status -> {
                for (String value : sql.queryForList("select path from account_erasure_files order by created_at limit 200", Map.of(), String.class)) {
                    Path path = safePath(value); if (path == null) continue;
                    try { Files.deleteIfExists(path); sql.update("delete from account_erasure_files where path=:path", Map.of("path",value)); }
                    catch (java.io.IOException ignored) { log.warn("Account attachment erasure will be retried"); }
                }
            });
        } catch (RuntimeException ignored) { log.warn("Account attachment erasure queue will be retried"); }
    }
    private Path safePath(String value) {
        try {
            Path path;
            if (value.startsWith("/api/files/")) path=uploads.resolve(value.substring("/api/files/".length()));
            else path=Path.of(value);
            path=path.toAbsolutePath().normalize();
            Path root=path.startsWith(uploads)?uploads:path.startsWith(output)?output:null;
            if (root==null || path.equals(root)) return null;
            for (Path parent=path; parent!=null && parent.startsWith(root); parent=parent.getParent()) if (Files.isSymbolicLink(parent)) return null;
            return path;
        } catch (RuntimeException ignored) { return null; }
    }
    static void collectPaths(Object value, Set<String> paths) {
        if (value instanceof Map<?,?> map) map.forEach((key,v) -> {
            // Never interpret arbitrary user comments/titles as filesystem paths.
            if (v instanceof Map<?,?> || v instanceof Iterable<?> || Set.of("path","uri","url","photoUrl","locationMapImage","reportFilePath","mapImage").contains(key)) collectPaths(v,paths);
        });
        else if (value instanceof Iterable<?> list) list.forEach(v -> collectPaths(v,paths));
        else if (value instanceof String s && (s.startsWith("/api/files/") || s.matches(".*[/\\\\].*\\.(jpg|jpeg|png|hwpx|pdf)$"))) paths.add(s);
    }
    private Object parse(String value) {
        try {
            Object parsed=json.readValue(value,Object.class);
            return parsed instanceof String encoded?json.readValue(encoded,Object.class):parsed;
        }
        catch (Exception e) { throw new IllegalStateException("보관된 보고서 형식을 확인하지 못했습니다.",e); }
    }
    private String stringify(Object value) {
        try { return json.writeValueAsString(value); }
        catch (Exception e) { throw new IllegalStateException("보고서 삭제 상태를 저장하지 못했습니다.",e); }
    }
    private List<Long> ids(String query, Map<String,?> params) { return sql.queryForList(query,params,Long.class); }
    private static List<Long> nonempty(List<Long> values) { return values.isEmpty()?List.of(-1L):values; }
    private static Long number(Object value) { return value instanceof Number n?n.longValue():null; }
    @SuppressWarnings("unchecked") private static Map<String,Object> asMap(Object value) { return value instanceof Map<?,?>?(Map<String,Object>)value:new LinkedHashMap<>(); }
}
