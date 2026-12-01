package dit.hua.gr.backend.util;

import static org.junit.jupiter.api.Assertions.assertEquals;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class GreekNamesTest {

    @ParameterizedTest
    @CsvSource({
        "Αντώνης Δημητριάδης, Αντώνη Δημητριάδη",
        "Παναγιώτης Καρράς, Παναγιώτη Καρρά",
        "Μιχάλης Σωτηρόπουλος, Μιχάλη Σωτηρόπουλε",
        "Νίκος, Νίκο",
        "Γιώργος Αλεξίου, Γιώργο Αλεξίου",
        "Παύλος, Παύλο",
        "Αλέξανδρος, Αλέξανδρε",
        "Δημήτριος, Δημήτριε",
        "Χριστός, Χριστέ",
        "Μαρία Παπαδοπούλου, Μαρία Παπαδοπούλου",
        "Ελένη, Ελένη",
        "Ορίζων Μεταφορική, Ορίζων Μεταφορική",
        "Γραμμή Αρχιτέκτονες, Γραμμή Αρχιτέκτονες",
        "Κίνηση Physio, Κίνηση Physio",
        "michalis_sotiropoulos, michalis_sotiropoulos",
    })
    void declinesOnlyMasculineGreekNames(String name, String expected) {
        assertEquals(expected, GreekNames.vocative(name));
    }
}
