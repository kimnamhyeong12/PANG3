package com.fieldwork.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.boot.autoconfigure.orm.jpa.EntityManagerFactoryDependsOnPostProcessor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.DependsOn;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.init.ScriptUtils;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;

/**
 * Optional administrator bootstrap for fresh development databases.
 * Production applies reviewed SQL during deployment with the administrator identity;
 * the limited application account never executes schema DDL at startup.
 * Enable fieldwork.schema.bootstrap explicitly only for administrator bootstrap.
 */
@Configuration
@org.springframework.boot.autoconfigure.condition.ConditionalOnProperty(name="fieldwork.schema.bootstrap", havingValue="true")
public class ProjectReportSchema {
    private static final Logger log = LoggerFactory.getLogger(ProjectReportSchema.class);
    private static final String[] BASE_TABLES = {"users", "work_groups", "task", "task_progress"};

    @Bean
    public InitializingBean projectReportSchemaMigration(DataSource dataSource) {
        return () -> apply(dataSource, false);
    }

    /** Fresh databases must receive partial indexes before startup completes too. */
    @Bean
    @DependsOn("entityManagerFactory")
    public InitializingBean projectReportSchemaAfterJpa(DataSource dataSource) {
        return () -> apply(dataSource, true);
    }

    /** JPA(Hibernate) 가 뜨기 전에 위 마이그레이션이 먼저 끝나도록 순서를 건다. */
    @Bean
    public static EntityManagerFactoryDependsOnPostProcessor projectReportSchemaFirst() {
        return new EntityManagerFactoryDependsOnPostProcessor("projectReportSchemaMigration");
    }

    static void apply(DataSource dataSource, boolean afterJpa) throws Exception {
        try (Connection connection = dataSource.getConnection()) {
            if (!"PostgreSQL".equalsIgnoreCase(connection.getMetaData().getDatabaseProductName())) return;
            for (String table : BASE_TABLES) {
                if (!exists(connection, table)) {
                    log.info("프로젝트 보고서 테이블 준비 건너뜀: 기본 테이블 {} 이 아직 없음 (새 DB)", table);
                    return;
                }
            }
            boolean autoCommit = connection.getAutoCommit();
            connection.setAutoCommit(false);
            try {
                ScriptUtils.executeSqlScript(connection, new ClassPathResource("db/project_report_schema.sql"));
                // Hibernate cannot express this conditional uniqueness rule.
                // An older database may not have is_personal until Hibernate adds it.
                if (afterJpa) try (Statement statement = connection.createStatement()) {
                    statement.execute("CREATE UNIQUE INDEX IF NOT EXISTS uk_one_personal_workspace "
                            + "ON work_groups(leader_id) WHERE is_personal = true");
                }
                ensureCascade(connection, "compiled_report_items", "report_id", "compiled_reports", "report_id");
                ensureCascade(connection, "compiled_report_items", "progress_id", "task_progress", "progress_id");
                ensureCascade(connection, "project_tasks", "project_id", "projects", "project_id");
                ensureCascade(connection, "project_tasks", "task_id", "task", "task_id");
                connection.commit();
                log.info("프로젝트 보고서 테이블 준비 완료");
            } catch (Exception ex) {
                connection.rollback();
                throw ex;
            } finally {
                connection.setAutoCommit(autoCommit);
            }
        }
    }

    /** JPA may have created these FKs without the SQL migration's delete action. */
    private static void ensureCascade(Connection connection, String table, String column,
                                      String target, String targetColumn) throws Exception {
        var names = new java.util.ArrayList<String>();
        boolean cascade = false;
        try (var query = connection.prepareStatement("""
                SELECT c.conname, c.confdeltype FROM pg_constraint c
                JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
                WHERE c.conrelid = to_regclass(?) AND c.contype = 'f'
                  AND array_length(c.conkey, 1) = 1 AND a.attname = ?
                """)) {
            query.setString(1, "public." + table);
            query.setString(2, column);
            try (ResultSet rows = query.executeQuery()) {
                while (rows.next()) {
                    if ("c".equals(rows.getString(2))) cascade = true;
                    else names.add(rows.getString(1));
                }
            }
        }
        try (Statement statement = connection.createStatement()) {
            for (String name : names) {
                statement.execute("ALTER TABLE public." + table + " DROP CONSTRAINT \"" + name.replace("\"", "\"\"") + "\"");
            }
            if (!cascade) statement.execute("ALTER TABLE public." + table + " ADD CONSTRAINT fk_"
                    + table + "_" + column + " FOREIGN KEY (" + column + ") REFERENCES public."
                    + target + "(" + targetColumn + ") ON DELETE CASCADE");
        }
    }

    private static boolean exists(Connection connection, String table) throws Exception {
        try (Statement statement = connection.createStatement();
             ResultSet rows = statement.executeQuery("SELECT to_regclass('public." + table + "') IS NOT NULL")) {
            return rows.next() && rows.getBoolean(1);
        }
    }
}
