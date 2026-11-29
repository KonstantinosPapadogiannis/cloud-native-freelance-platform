package dit.hua.gr.backend.service;

/** Greek texts of the account emails. */
final class EmailTemplates {

    record Email(String subject, String body) {}

    private EmailTemplates() {}

    static Email verification(String username, String loginUrl) {
        return new Email("Ο λογαριασμός σου στο ErgoHub εγκρίθηκε", """
                Γεια σου, %s!

                Ο διαχειριστής ενέκρινε τον λογαριασμό σου στο ErgoHub. Μπορείς πλέον να συνδεθείς από εδώ:

                %s

                Η ομάδα του ErgoHub""".formatted(username, loginUrl));
    }

    static Email providerAdded(String username, String provider, String securityUrl, String resetUrl) {
        return new Email("Νέος τρόπος σύνδεσης στο ErgoHub", """
                Γεια σου, %s!

                Από σήμερα μπορείς να συνδέεσαι στον λογαριασμό σου στο ErgoHub και με %s. Τους τρόπους σύνδεσης τους βλέπεις εδώ:

                %s

                Αν δεν το έκανες εσύ, αφαίρεσε αμέσως αυτόν τον τρόπο σύνδεσης και άλλαξε τον κωδικό σου από εδώ:

                %s

                Η ομάδα του ErgoHub""".formatted(username, provider, securityUrl, resetUrl));
    }

    static Email providersRemoved(String username, String providers, String securityUrl, String resetUrl) {
        return new Email("Αφαιρέθηκε τρόπος σύνδεσης στο ErgoHub", """
                Γεια σου, %s!

                Η σύνδεση με %s αφαιρέθηκε από τον λογαριασμό σου στο ErgoHub. Τους τρόπους σύνδεσης τους βλέπεις εδώ:

                %s

                Αν δεν το έκανες εσύ, άλλαξε αμέσως τον κωδικό σου από εδώ:

                %s

                Η ομάδα του ErgoHub""".formatted(username, providers, securityUrl, resetUrl));
    }

    static Email passkeyAdded(String username, String name, String securityUrl, String resetUrl) {
        return new Email("Νέο passkey στο ErgoHub", """
                Γεια σου, %s!

                Προστέθηκε το passkey «%s» στον λογαριασμό σου στο ErgoHub. Τους τρόπους σύνδεσης τους βλέπεις εδώ:

                %s

                Αν δεν το έκανες εσύ, αφαίρεσε αμέσως το passkey και άλλαξε τον κωδικό σου από εδώ:

                %s

                Η ομάδα του ErgoHub""".formatted(username, name, securityUrl, resetUrl));
    }

    static Email passkeyRemoved(String username, String name, String securityUrl, String resetUrl) {
        return new Email("Αφαιρέθηκε passkey στο ErgoHub", """
                Γεια σου, %s!

                Το passkey «%s» αφαιρέθηκε από τον λογαριασμό σου στο ErgoHub. Τους τρόπους σύνδεσης τους βλέπεις εδώ:

                %s

                Αν δεν το έκανες εσύ, άλλαξε αμέσως τον κωδικό σου από εδώ:

                %s

                Η ομάδα του ErgoHub""".formatted(username, name, securityUrl, resetUrl));
    }

    static Email passwordReset(String username, String resetUrl) {
        return new Email("Επαναφορά κωδικού στο ErgoHub", """
                Γεια σου, %s!

                Λάβαμε αίτημα επαναφοράς του κωδικού σου στο ErgoHub. Για να ορίσεις νέο κωδικό, άνοιξε τον παρακάτω σύνδεσμο:

                %s

                Ο σύνδεσμος ισχύει για 30 λεπτά. Αν δεν έκανες εσύ το αίτημα, αγνόησε αυτό το μήνυμα. Ο κωδικός σου δεν αλλάζει.

                Η ομάδα του ErgoHub""".formatted(username, resetUrl));
    }
}
