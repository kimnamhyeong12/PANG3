package designprobe;

import com.fieldwork.config.ProjectReportSchema;
import com.fieldwork.service.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.*;
import org.springframework.context.annotation.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;

/** Disposable PostgreSQL only; this entry point is never packaged in the app. */
public class PostgresVerification {
    @Configuration
    @Import({DesignReproduction.Config.class, ProjectReportSchema.class})
    static class Config {}
    static void check(boolean value, String name) { if (!value) throw new AssertionError(name); }
    static List<Map<String,Object>> schema(DesignReproduction p) {
        return p.db.queryForList("""
            SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname='public'
            UNION ALL
            SELECT t.relname, c.conname, pg_get_constraintdef(c.oid)
            FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid
            JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='public'
            UNION ALL
            SELECT table_name, 'column:' || column_name,
                   concat(data_type,'|',is_nullable,'|',coalesce(column_default,''))
            FROM information_schema.columns WHERE table_schema='public'
            ORDER BY 1,2,3
            """);
    }
    public static void main(String[] args) throws Exception {
        Path root=Path.of(args[0]).toAbsolutePath();
        int port=Integer.parseInt(args[1]);
        if(port<1024||port>65535)throw new IllegalArgumentException("Local test port required");
        List<Map<String,Object>> results=new ArrayList<>();
        List<Map<String,Object>> first=null;
        for(int boot=0;boot<3;boot++) {
            SpringApplication app=new SpringApplication(Config.class);app.setWebApplicationType(WebApplicationType.NONE);
            try(var c=app.run("--spring.config.location="+root.resolve("probe.properties").toUri(),
                "--spring.datasource.url=jdbc:postgresql://127.0.0.1:"+port+"/pang3_design",
                "--spring.datasource.username=postgres","--spring.datasource.password=",
                "--spring.datasource.driver-class-name=org.postgresql.Driver",
                "--spring.jpa.hibernate.ddl-auto=update","--spring.jpa.show-sql=false",
                "--spring.main.banner-mode=off","--spring.cloud.aws.parameterstore.enabled=false",
                "--spring.cloud.aws.region.static=ap-northeast-2","--logging.level.root=WARN",
                "--fieldwork.upload.base-dir="+root.resolve("uploads"),
                "--fieldwork.ai.output-dir="+root.resolve("reports"),"--fieldwork.report-map.enabled=false",
                "--fieldwork.auth.mail-from=","--kakao.rest-api-key=","--KAKAO_REST_API_KEY=")) {
                var p=new DesignReproduction(c,root);
                var current=schema(p);
                if(boot==1){
                    check(first.equals(current),"first/restart schema mismatch");
                    // Simulate an older schema in this disposable database only.
                    p.db.update("ALTER TABLE work_groups DROP COLUMN is_personal CASCADE");
                    continue;
                }
                if(boot==2){check(first.equals(current),"legacy column upgrade schema mismatch");break;}
                first=current;
                check(p.count("select count(*) from pg_indexes where indexname in ('ux_compiled_reports_one_draft','uk_one_personal_workspace')")==2,"partial indexes missing");
                check(p.count("select count(*) from pg_constraint where conrelid in ('compiled_report_items'::regclass,'project_tasks'::regclass) and contype='f' and confdeltype='c'")==4,"cascade FKs missing");
                var f=p.fixture();
                p.db.update("insert into work_groups(name,leader_id,is_personal,created_at) values ('personal',?,true,now())",f.a());
                boolean rejected=false;
                try{p.db.update("insert into work_groups(name,leader_id,is_personal,created_at) values ('duplicate',?,true,now())",f.a());}
                catch(org.springframework.dao.DataIntegrityViolationException expected){rejected=true;}
                check(rejected,"duplicate personal workspace accepted");
                // Ordinary groups may share a leader.
                p.db.update("insert into work_groups(name,leader_id,is_personal,created_at) values ('ordinary',?,false,now())",f.a());
                p.db.update("delete from work_groups where leader_id=? and name in ('personal','ordinary')",f.a());
                long project=DesignReproduction.id(p.bean(ProjectService.class).create(f.group(),f.a(),Map.of("name","Synthetic PG project")),"projectId");
                long report=p.db.queryForObject("insert into compiled_reports(project_id,title,group_by,root_report_id,status,version,created_at) values (?,'draft','adminDong',123456,'DRAFT',1,now()) returning report_id",Long.class,project);
                rejected=false;
                try{p.db.update("insert into compiled_reports(project_id,title,group_by,root_report_id,status,version,created_at) values (?,'duplicate','adminDong',123456,'DRAFT',2,now())",project);}
                catch(org.springframework.dao.DataIntegrityViolationException expected){rejected=true;}
                check(rejected,"second draft accepted");
                p.db.update("insert into compiled_reports(project_id,title,group_by,root_report_id,status,version,created_at) values (?,'final','adminDong',123456,'FINAL',2,now())",project);
                long t=p.task(f);
                var record=p.record(t,f.a());record.put("requestKey",UUID.randomUUID().toString());
                long progress=DesignReproduction.id(p.records.saveFromJson(record),"progressId");
                p.db.update("insert into compiled_report_items(report_id,progress_id,sort_order,added_at) values (?,?,0,now())",report,progress);
                p.db.update("insert into project_tasks(project_id,task_id,linked_at) values (?,?,now())",project,t);
                p.db.update("delete from task_progress where progress_id=?",progress);
                check(p.count("select count(*) from compiled_report_items where progress_id=?",progress)==0,"progress cascade failed");
                p.db.update("delete from task_assignments where task_id=?",t);
                p.db.update("delete from task where task_id=?",t);
                check(p.count("select count(*) from project_tasks where task_id=?",t)==0,"task cascade failed");
                results.add(Map.of("case","fresh_boot_constraints_and_delete_cascade","passed",true));

                // Real service, JPA, JSONB and sanitized disk writes; no paid external API.
                var accounts=new ArrayList<DesignReproduction.Fixture>();for(int i=0;i<8;i++)accounts.add(p.fixture());
                var pool=Executors.newFixedThreadPool(8);var timings=new java.util.concurrent.ConcurrentLinkedQueue<Long>();
                var jobs=new ArrayList<Future<?>>();
                try {
                    for(var a:accounts)jobs.add(pool.submit(()->{
                        try {for(int n=0;n<5;n++) {
                            long start=System.nanoTime();var body=p.location(a);body.put("requestKey",UUID.randomUUID().toString());
                            var created=p.tasks.createFromFrontendBody(body);long task=DesignReproduction.id(created,"taskId");
                            check(task==DesignReproduction.id(p.tasks.createFromFrontendBody(body),"taskId"),"task replay duplicated");
                            byte[] image=Files.readAllBytes(Path.of("web/scripts/fixtures/gps.jpg"));
                            String path=p.bean(FileStorageService.class).saveMultipart(task,"before",new org.springframework.mock.web.MockMultipartFile("photo","gps.jpg","image/jpeg",image));
                            var payload=p.record(task,a.a());payload.put("requestKey",UUID.randomUUID().toString());
                            payload.put("progressStatus","complete");
                            payload.put("fieldPhotos",List.of(Map.of("path",path,"type","before","comment","synthetic")));
                            long pid=DesignReproduction.id(p.records.saveFromJson(payload),"progressId");
                            check(pid==DesignReproduction.id(p.records.saveFromJson(payload),"progressId"),"progress replay duplicated");
                            check(Files.size(Path.of(path))>0,"photo missing");
                            long projectId=DesignReproduction.id(p.bean(ProjectService.class).create(a.group(),a.a(),Map.of("name","Load project")),"projectId");
                            p.bean(ProjectService.class).linkTasks(projectId,a.a(),List.of(task));
                            var reports=p.bean(CompiledReportService.class);
                            long rid=DesignReproduction.id(reports.create(projectId,a.a(),Map.of("title","Load report","groupBy","adminDong")),"reportId");
                            reports.addItems(rid,a.a(),List.of(pid));
                            check(p.count("select count(*) from compiled_report_items where report_id=?",rid)==1,"report item missing");
                            reports.finalizeReport(rid,a.a());
                            check(p.count("select count(*) from compiled_reports where report_id=? and status='FINAL' and snapshot_json is not null",rid)==1,"final snapshot missing");
                            timings.add(TimeUnit.NANOSECONDS.toMillis(System.nanoTime()-start));
                        }}catch(Exception failure){throw new RuntimeException(failure);}
                    }));
                    for(var job:jobs)job.get(120,TimeUnit.SECONDS);
                } finally {pool.shutdownNow();}
                var sorted=new ArrayList<>(timings);Collections.sort(sorted);
                check(sorted.size()==40,"workload incomplete");
                results.add(Map.of("case","postgres_service_photo_final_report_workload","passed",true,"concurrency",8,"workflows",40,"workflowP95Ms",sorted.get(37),"scope","services + PostgreSQL + files; HTTP, AI and Kakao excluded"));
                var quota=p.fixture();for(int i=0;i<9;i++)p.task(quota);
                var go=new CountDownLatch(1);
                var qa=DesignReproduction.async("pg-quota-A",()->{go.await();return p.tasks.createFromFrontendBody(p.location(quota));});
                var qb=DesignReproduction.async("pg-quota-B",()->{go.await();return p.tasks.createFromFrontendBody(p.location(quota));});
                go.countDown();Object ra=DesignReproduction.get(qa),rb=DesignReproduction.get(qb);
                check(DesignReproduction.success(ra)!=DesignReproduction.success(rb),"daily quota race admitted both writers");
                check(p.bean(com.fieldwork.repository.TaskRepository.class).countPlannedForDay(quota.a(),TaskService.today())==10,"daily quota exceeded");
                results.add(Map.of("case","postgres_daily_visit_limit_concurrent_last_slot","passed",true));
                var batchUser=p.fixture();for(int i=0;i<4;i++)p.task(batchUser);
                var batchRows=new ArrayList<com.fieldwork.dto.BulkLocationRequest.Row>();
                for(int i=0;i<7;i++)batchRows.add(new com.fieldwork.dto.BulkLocationRequest.Row(i+1,null,"35.1","129.0","PG test",null,"Visit "+i));
                boolean overflowRejected=false;
                try {p.bean(BulkLocationService.class).importLocations(new com.fieldwork.dto.BulkLocationRequest(batchUser.a(),batchUser.group(),batchRows,"pg-limit-seven"));}
                catch(IllegalArgumentException limit){overflowRejected=true;}
                check(overflowRejected && p.bean(com.fieldwork.repository.TaskRepository.class).countPlannedForDay(batchUser.a(),TaskService.today())==4,"over-limit batch partially saved");
                p.bean(BulkLocationService.class).importLocations(new com.fieldwork.dto.BulkLocationRequest(batchUser.a(),batchUser.group(),batchRows.subList(0,6),"pg-limit-six"));
                check(p.bean(com.fieldwork.repository.TaskRepository.class).countPlannedForDay(batchUser.a(),TaskService.today())==10,"six remaining visits not admitted");
                results.add(Map.of("case","postgres_daily_visit_limit_atomic_bulk","passed",true));
                Files.writeString(root.resolve("schema.json"),new ObjectMapper().writerWithDefaultPrettyPrinter().writeValueAsString(current));
                // Execute the same read-only audit distributed for a reviewed operational run.
                var audit=new ArrayList<Map<String,Object>>();
                String auditSql=Files.readString(Path.of("backend/sql/design_audit_2026_12_01.sql")).replaceAll("(?m)^\\s*--.*$", "");
                try(var connection=p.db.getDataSource().getConnection();var statement=connection.createStatement()) {
                    connection.setAutoCommit(false);connection.setReadOnly(true);statement.setQueryTimeout(20);
                    for(String sql:auditSql.split(";")) {
                        if(sql.isBlank() || sql.strip().equalsIgnoreCase("BEGIN TRANSACTION READ ONLY") || sql.strip().equalsIgnoreCase("ROLLBACK"))continue;
                        if(statement.execute(sql))try(var rows=statement.getResultSet()){
                            int columns=rows.getMetaData().getColumnCount(),count=0;
                            while(rows.next()) {count++;if(columns==1)audit.add(Map.of("metric",rows.getMetaData().getColumnLabel(1),"count",rows.getLong(1)));}
                        }
                    }
                    connection.rollback();
                }
                Files.writeString(root.resolve("audit.json"),new ObjectMapper().writerWithDefaultPrettyPrinter().writeValueAsString(audit));
            }
        }
        results.add(Map.of("case","first_boot_equals_restart","passed",true));
        results.add(Map.of("case","legacy_missing_personal_column_upgrade","passed",true));
        Files.writeString(root.resolve("results.json"),new ObjectMapper().writerWithDefaultPrettyPrinter().writeValueAsString(results));
    }
}
