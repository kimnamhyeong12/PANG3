package com.fieldwork.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fieldwork.config.FieldworkProperties;
import java.nio.file.*;
import java.util.*;
import org.h2.jdbcx.JdbcDataSource;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static org.junit.jupiter.api.Assertions.*;

class AccountDataErasureServiceTest {
    @TempDir Path dir;
    JdbcTemplate db; TransactionTemplate tx; AccountDataErasureService service;
    Path erased, retained, outside;
    @BeforeEach void setup() throws Exception {
        var ds=new JdbcDataSource(); ds.setURL("jdbc:h2:mem:erasure"+UUID.randomUUID()+";MODE=PostgreSQL;DB_CLOSE_DELAY=-1");
        db=new JdbcTemplate(ds); var manager=new DataSourceTransactionManager(ds); tx=new TransactionTemplate(manager);
        for(String ddl:List.of(
            "create table play_receipts(user_id bigint)",
            "create table trial_usage(user_id bigint)",
            "create table subscription_access_grants(user_id bigint)",
            "create table task(task_id bigint primary key,created_by_user_id bigint,current_assignee_user_id bigint,project_place_id bigint)",
            "create table task_progress(progress_id bigint primary key,task_id bigint references task(task_id),performed_by_user_id bigint,report_file_path varchar,location_map_image varchar,field_photos varchar)",
            "create table compiled_reports(report_id bigint primary key,created_by_user_id bigint,finalized_by_user_id bigint,snapshot_json jsonb,updated_at timestamp)",
            "create table compiled_report_items(report_id bigint references compiled_reports(report_id),progress_id bigint references task_progress(progress_id),added_by_user_id bigint)",
            "create table task_transfer_requests(id bigint primary key,sender_user_id bigint,recipient_user_id bigint)",
            "create table task_transfer_items(request_id bigint,task_id bigint)",
            "create table project_tasks(task_id bigint references task(task_id))",
            "create table task_assignments(task_id bigint references task(task_id),assignee_id bigint,assigned_by bigint)",
            "create table navigation_handoffs(user_id bigint,task_id bigint)",
            "create table projects(project_id bigint,name varchar,created_by_user_id bigint)",
            "create table project_places(place_id bigint,created_by_user_id bigint)",
            "create table group_invite_links(creator_user_id bigint)",
            "create table group_invitations(inviter_id bigint,invitee_id bigint)",
            "create table email_challenges(user_id bigint)",
            "create table notification_preferences(user_id bigint)",
            "create table push_tokens(user_id bigint)",
            "create table auth_sessions(user_id bigint)",
            "create table support_inquiries(id bigint primary key,user_id bigint)",
            "create table support_attachments(inquiry_id bigint references support_inquiries(id),storage_key varchar)",
            "create table facility_applications(id bigint primary key,user_id bigint,photo_key varchar,screenshot_key varchar)",
            "create table registered_facilities(application_id bigint references facility_applications(id))",
            "create table account_erasure_files(path varchar(1500) primary key,created_at timestamp default current_timestamp)")) db.execute(ddl);
        var props=new FieldworkProperties(); props.getUpload().setBaseDir(dir.resolve("uploads").toString()); props.getAi().setOutputDir(dir.resolve("output").toString());
        service=new AccountDataErasureService(db,new ObjectMapper(),props,manager);
        Files.createDirectories(dir.resolve("uploads/10")); Files.createDirectories(dir.resolve("uploads/20"));
        erased=dir.resolve("uploads/10/photo_u1_fixture.jpg"); retained=dir.resolve("uploads/20/photo_u2_fixture.jpg"); outside=dir.resolve("outside.jpg");
        Files.writeString(erased,"own photo");Files.writeString(retained,"other photo");Files.writeString(outside,"outside protected root");
        db.update("insert into task values(10,1,2,null),(20,2,1,null)");
        db.update("insert into task_progress values(100,10,1,?,null,null),(200,20,2,?,null,null)",erased.toString(),retained.toString());
        db.update("insert into compiled_reports(report_id,created_by_user_id) values(1000,1),(2000,2)");
        db.update("insert into compiled_report_items values(1000,100,1),(2000,100,2),(2000,200,2)");
        db.update("insert into project_tasks values(10),(20)");
        db.update("insert into task_assignments values(10,2,1),(20,2,2)");
        db.update("insert into projects values(1,'private creator name',1),(2,'other project',2)");
        db.update("insert into project_places values(1,1),(2,2)");
        db.update("insert into push_tokens values(1),(2)");db.update("insert into auth_sessions values(1),(2)");
    }
    @Test void erasesAuthoredWorkAndSnapshotCopiesButPreservesOtherMembers() throws Exception {
        Map<String,Object> snapshot=new LinkedHashMap<>();
        snapshot.put("sections",List.of(new LinkedHashMap<>(Map.of("key","area","label","area","items",List.of(row(100,10,1,erased),row(200,20,2,retained))))));
        snapshot.put("summary",new LinkedHashMap<>(Map.of("totalCount",2,"authors",List.of("user1","user2"))));
        db.update("update compiled_reports set snapshot_json=cast(? as jsonb) where report_id=2000",new ObjectMapper().writeValueAsString(snapshot));
        tx.executeWithoutResult(s -> service.eraseAuthoredWork(1L));
        assertEquals(List.of(20L),db.queryForList("select task_id from task",Long.class));
        assertEquals(List.of(200L),db.queryForList("select progress_id from task_progress",Long.class));
        assertEquals(List.of(2000L),db.queryForList("select report_id from compiled_reports",Long.class));
        String stored=db.queryForObject("select cast(snapshot_json as varchar) from compiled_reports where report_id=2000",String.class);
        assertFalse(stored.contains("user1"));assertTrue(stored.contains("user2"));
        assertEquals(1,db.queryForObject("select count(*) from compiled_report_items",Integer.class));
        assertEquals("other project",db.queryForObject("select name from projects where project_id=2",String.class));
        assertEquals(List.of(2L),db.queryForList("select user_id from auth_sessions",Long.class));
        assertFalse(Files.exists(erased));assertTrue(Files.exists(retained));assertTrue(Files.exists(outside));
        assertEquals(0,db.queryForObject("select count(*) from account_erasure_files",Integer.class));
    }
    @Test void rollbackKeepsFilesAndDatabaseIntact() {
        assertThrows(IllegalStateException.class,()->tx.executeWithoutResult(s->{service.eraseAuthoredWork(1L);throw new IllegalStateException("rollback");}));
        assertTrue(Files.exists(erased));assertEquals(2,db.queryForObject("select count(*) from task",Integer.class));
        assertEquals(0,db.queryForObject("select count(*) from account_erasure_files",Integer.class));
    }
    @Test void deletingOwnCompilationPreservesOtherMembersOriginalPhoto() throws Exception {
        var snapshot=Map.of("sections",List.of(Map.of("items",List.of(row(200,20,2,retained)))));
        db.update("update compiled_reports set snapshot_json=cast(? as jsonb) where report_id=1000",new ObjectMapper().writeValueAsString(snapshot));
        tx.executeWithoutResult(s->service.eraseAuthoredWork(1L));
        assertTrue(Files.exists(retained));
    }
    @Test void erasesContributedSnapshotAndProjectMetadataWithoutDeletingSource() throws Exception {
        var snapshot=Map.of("project",Map.of("projectId",1,"name","private creator name"),"sections",List.of(Map.of("items",List.of(row(200,20,2,retained)))));
        db.update("insert into compiled_report_items values(2000,200,1)");
        db.update("update compiled_reports set snapshot_json=cast(? as jsonb) where report_id=2000",new ObjectMapper().writeValueAsString(snapshot));
        tx.executeWithoutResult(s->service.eraseAuthoredWork(1L));
        String stored=db.queryForObject("select cast(snapshot_json as varchar) from compiled_reports where report_id=2000",String.class);
        assertFalse(stored.contains("private creator name"));assertFalse(stored.contains("user2"));
        assertTrue(Files.exists(retained));assertEquals(1,db.queryForObject("select count(*) from task_progress",Integer.class));
    }
    @Test void absentAccountDoesNotEraseOthersAndDuplicateRequestIsSafe() {
        tx.executeWithoutResult(s->service.eraseAuthoredWork(999L));
        assertEquals(2,db.queryForObject("select count(*) from task",Integer.class));assertTrue(Files.exists(erased));
        tx.executeWithoutResult(s->service.eraseAuthoredWork(1L));tx.executeWithoutResult(s->service.eraseAuthoredWork(1L));
        assertTrue(Files.exists(retained));assertEquals(1,db.queryForObject("select count(*) from task",Integer.class));
    }
    @Test void untrustedFilePathsNeverDeleteOutsideStorage() {
        db.update("update task_progress set report_file_path=? where progress_id=100",outside.toString());
        tx.executeWithoutResult(s->service.eraseAuthoredWork(1L));assertTrue(Files.exists(outside));
    }
    @Test void textThatLooksLikeAnotherMembersFileIsNeverAnErasureCandidate() throws Exception {
        db.update("update task_progress set field_photos=? where progress_id=100", new ObjectMapper().writeValueAsString(List.of(Map.of("comment",retained.toString()))));
        tx.executeWithoutResult(s->service.eraseAuthoredWork(1L));assertTrue(Files.exists(retained));
    }
    private static Map<String,Object> row(long progress,long task,long user,Path photo) {
        return new LinkedHashMap<>(Map.of("progressId",progress,"taskId",task,"author",Map.of("userId",user,"name","user"+user),"photos",List.of(Map.of("path",photo.toString()))));
    }
}
