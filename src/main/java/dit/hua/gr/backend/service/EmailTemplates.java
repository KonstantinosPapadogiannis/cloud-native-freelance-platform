package dit.hua.gr.backend.service;

import static dit.hua.gr.backend.util.GreekNames.vocative;

/** Greek texts of the account emails. */
final class EmailTemplates {

    record Email(String subject, String body) {}

    private EmailTemplates() {}

    static Email verification(String username, String loginUrl) {
        return new Email("Ο λογαριασμός σου στο ErgoHub εγκρίθηκε", """
                Γεια σου, %s!

                Ο διαχειριστής ενέκρινε τον λογαριασμό σου στο ErgoHub. Μπορείς πλέον να συνδεθείς από εδώ:

                %s

                Η ομάδα του ErgoHub""".formatted(vocative(username), loginUrl));
    }

    static Email revocation(String username, String reason, String contactEmail) {
        return new Email("Η έγκριση του λογαριασμού σου στο ErgoHub ανακλήθηκε", """
                Γεια σου, %s!

                Ο διαχειριστής ανακάλεσε την έγκριση του λογαριασμού σου στο ErgoHub, οπότε δεν μπορείς πλέον να συνδεθείς.

                Λόγος: %s

                Αν διαφωνείς, μπορείς να υποβάλεις ένσταση μέσα σε 14 ημέρες από την ενημέρωση αυτή, με email στη διεύθυνση %s

                Η ομάδα του ErgoHub""".formatted(
                        vocative(username), reason, contactEmail));
    }

    static Email providerAdded(String username, String provider, String securityUrl, String resetUrl) {
        return new Email(
                "Νέος τρόπος σύνδεσης στο ErgoHub", """
                Γεια σου, %s!

                Από σήμερα μπορείς να συνδέεσαι στον λογαριασμό σου στο ErgoHub και με %s. Τους τρόπους σύνδεσης τους βλέπεις εδώ:

                %s

                Αν δεν το έκανες εσύ, αφαίρεσε αμέσως αυτόν τον τρόπο σύνδεσης και άλλαξε τον κωδικό σου από εδώ:

                %s

                Η ομάδα του ErgoHub""".formatted(vocative(username), provider, securityUrl, resetUrl));
    }

    static Email providersRemoved(String username, String providers, String securityUrl, String resetUrl) {
        return new Email("Αφαιρέθηκε τρόπος σύνδεσης στο ErgoHub", """
                Γεια σου, %s!

                Η σύνδεση με %s αφαιρέθηκε από τον λογαριασμό σου στο ErgoHub. Τους τρόπους σύνδεσης τους βλέπεις εδώ:

                %s

                Αν δεν το έκανες εσύ, άλλαξε αμέσως τον κωδικό σου από εδώ:

                %s

                Η ομάδα του ErgoHub""".formatted(
                        vocative(username), providers, securityUrl, resetUrl));
    }

    static Email passkeyAdded(String username, String name, String securityUrl, String resetUrl) {
        return new Email(
                "Νέο passkey στο ErgoHub", """
                Γεια σου, %s!

                Προστέθηκε το passkey «%s» στον λογαριασμό σου στο ErgoHub. Τους τρόπους σύνδεσης τους βλέπεις εδώ:

                %s

                Αν δεν το έκανες εσύ, αφαίρεσε αμέσως το passkey και άλλαξε τον κωδικό σου από εδώ:

                %s

                Η ομάδα του ErgoHub""".formatted(vocative(username), oneLine(name), securityUrl, resetUrl));
    }

    static Email passkeyRemoved(String username, String name, String securityUrl, String resetUrl) {
        return new Email("Αφαιρέθηκε passkey στο ErgoHub", """
                Γεια σου, %s!

                Το passkey «%s» αφαιρέθηκε από τον λογαριασμό σου στο ErgoHub. Τους τρόπους σύνδεσης τους βλέπεις εδώ:

                %s

                Αν δεν το έκανες εσύ, άλλαξε αμέσως τον κωδικό σου από εδώ:

                %s

                Η ομάδα του ErgoHub""".formatted(
                        vocative(username), oneLine(name), securityUrl, resetUrl));
    }

    /** Text someone typed must not add lines, such as a forged link, to a message we send. */
    private static String oneLine(String text) {
        return text.replaceAll("(?U)[\\s\\p{Cc}]+", " ").strip();
    }

    static Email unreadMessage(String username, String senderName, String projectTitle, String url) {
        // The subject names nobody and no project: the admin mail history shows it.
        return new Email("Έχεις αδιάβαστο μήνυμα στο ErgoHub", """
                Γεια σου, %s!

                Έχεις αδιάβαστο μήνυμα στο ErgoHub.

                Από: %s
                Project: %s

                Διάβασέ το εδώ:

                %s

                Αν δεν θέλεις αυτά τα email, κλείσε τα από το προφίλ σου.

                Η ομάδα του ErgoHub""".formatted(
                        vocative(username), oneLine(senderName), oneLine(projectTitle), url));
    }

    static Email passwordReset(String username, String resetUrl) {
        return new Email("Επαναφορά κωδικού στο ErgoHub", """
                Γεια σου, %s!

                Λάβαμε αίτημα επαναφοράς του κωδικού σου στο ErgoHub. Για να ορίσεις νέο κωδικό, άνοιξε τον παρακάτω σύνδεσμο:

                %s

                Ο σύνδεσμος ισχύει για 30 λεπτά. Αν δεν έκανες εσύ το αίτημα, αγνόησε αυτό το μήνυμα. Ο κωδικός σου δεν αλλάζει.

                Η ομάδα του ErgoHub""".formatted(vocative(username), resetUrl));
    }
}
