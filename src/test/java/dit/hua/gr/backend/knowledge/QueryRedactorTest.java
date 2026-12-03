package dit.hua.gr.backend.knowledge;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class QueryRedactorTest {

    @Test
    void redactsEmail() {
        assertThat(QueryRedactor.redact("στείλε στο maria.p+work@example.co.gr σήμερα"))
                .isEqualTo("στείλε στο [email] σήμερα");
    }

    @Test
    void redactsGreekMobile() {
        assertThat(QueryRedactor.redact("πάρε με στο 6912345678")).isEqualTo("πάρε με στο [phone]");
        assertThat(QueryRedactor.redact("κινητό 691 234 5678.")).isEqualTo("κινητό [phone].");
        assertThat(QueryRedactor.redact("σταθερό 210-1234567")).isEqualTo("σταθερό [phone]");
    }

    @Test
    void redactsInternationalPhone() {
        assertThat(QueryRedactor.redact("viber +30 691 234 5678")).isEqualTo("viber [phone]");
        assertThat(QueryRedactor.redact("τηλ. 0044 20 7946 0958")).isEqualTo("τηλ. [phone]");
    }

    @Test
    void redactsIban() {
        assertThat(QueryRedactor.redact("IBAN GR16 0110 1250 0000 0001 2300 695 για πληρωμή"))
                .isEqualTo("IBAN [iban] για πληρωμή");
        assertThat(QueryRedactor.redact("gr1601101250000000012300695")).isEqualTo("[iban]");
    }

    @Test
    void keepsClauseIds() {
        String text = "τι λέει ο όρος REV-3.2 για 5 αξιολογήσεις το 2026-12-04 με budget 1500;";

        assertThat(QueryRedactor.redact(text)).isEqualTo(text);
    }
}
