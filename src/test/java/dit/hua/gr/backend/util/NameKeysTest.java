package dit.hua.gr.backend.util;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class NameKeysTest {

    @ParameterizedTest
    @CsvSource({
        // case, accents and final sigma
        "Ελένη Μάρκου, ΕΛΕΝΗ ΜΑΡΚΟΥ",
        "Ελένη Μάρκου, ελενη μαρκου",
        "Ηλίας Μάνος, ΗΛΊΑΣ ΜΆΝΟΣ",
        "Κώστας, Κώστασ",
        "Ὀδυσσεύς, ΟΔΥΣΣΕΥΣ",
        "admin, Admin",
        "straße, STRASSE",
        // a letter of another script in place of one that looks the same
        "admin, аdmin",
        "Μαρία, Μαρiα",
        "ΕΛΕΝΗ, EΛENH",
        "ΚΩΣΤΑΣ, KΩΣTAΣ",
        // whole words in another script that look the same in capitals
        "ΑΝΝΑ ΚΟΚΚΙΝΟΥ, ANNA KOKKINOY",
        "Άννα, anna",
        // letters that look alike in the same script
        "michael, rnichael",
        "Ivan, lvan",
        // compatibility forms, invisible characters and spacing
        "ﬁona, fiona",
        "Νίκος​ Γεωργίου, '  Νίκος   Γεωργίου '",
    })
    void namesThatReadTheSameShareAKey(String a, String b) {
        assertThat(NameKeys.of(a)).isEqualTo(NameKeys.of(b));
    }

    @ParameterizedTest
    @CsvSource({
        "Νίκος, Nikos",
        "Κατερίνα, Καττερίνα",
        "Γιώργος, Γεώργιος",
        "Μαρία Κ., Μαρία Λ.",
        "admin, admin_",
        "anna, hanna",
    })
    void differentNamesKeepDifferentKeys(String a, String b) {
        assertThat(NameKeys.of(a)).isNotEqualTo(NameKeys.of(b));
    }

    @ParameterizedTest
    @ValueSource(strings = {"Μαρiα", "аdmin", "ΚΩΣTAΣ Παπάς", "Νίκος Pаpas"})
    void aWordThatMixesAlphabetsIsCaught(String name) {
        assertThat(NameKeys.mixesScripts(name)).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"Γιώργος Smith", "Ivan Петров", "Μαρία-Elena", "user_42", "O'Brien", "Ελένη2", "田中さん", ""})
    void wordsInOneAlphabetEachPass(String name) {
        assertThat(NameKeys.mixesScripts(name)).isFalse();
        assertThat(NameKeys.mixesScripts(null)).isFalse();
    }

    @Test
    void noNameHasAnEmptyKey() {
        assertThat(NameKeys.of(null)).isEmpty();
        assertThat(NameKeys.of(" ​ ")).isEmpty();
    }

    @Test
    void theLongestNameFitsTheColumn() {
        // U+FDFA grows the most under NFKC and the skeleton; names have at most 80 characters.
        String worst = "ﷺ".repeat(80);
        assertThat(NameKeys.of(worst).codePointCount(0, NameKeys.of(worst).length()))
                .isLessThanOrEqualTo(NameKeys.MAX_LENGTH);
    }

    @Test
    void canonicalFormKeepsWhatPeopleTyped() {
        assertThat(NameKeys.canonical("  Άννα⁠  Κ. ")).isEqualTo("Άννα Κ.");
        assertThat(NameKeys.canonical(null)).isEmpty();
    }
}
