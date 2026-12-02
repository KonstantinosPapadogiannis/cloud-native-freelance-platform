package dit.hua.gr.backend.config;

import static org.junit.jupiter.api.Assertions.*;

import java.io.IOException;
import java.io.InputStream;
import java.util.Properties;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Flyway owns the schema: Hibernate may only check it, never change it. */
class SchemaManagementSettingsTest {

    @ParameterizedTest
    @ValueSource(strings = {"application.properties", "application-dev.properties"})
    void hibernateOnlyValidatesTheSchema(String file) throws IOException {
        var properties = new Properties();
        try (InputStream in = getClass().getClassLoader().getResourceAsStream(file)) {
            assertNotNull(in, file);
            properties.load(in);
        }
        assertEquals("validate", properties.getProperty("spring.jpa.hibernate.ddl-auto"), file);
    }
}
