package dit.hua.gr.backend.service;

import static org.junit.jupiter.api.Assertions.*;

import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;

class PasswordResetTokensTest {

    @Test
    void generateGivesDistinctUrlSafeTokens() {
        Set<String> seen = new HashSet<>();
        for (int i = 0; i < 1000; i++) {
            String token = PasswordResetTokens.generate();
            assertTrue(token.matches("[A-Za-z0-9_-]{43}"), token);
            assertTrue(seen.add(token), "duplicate token");
        }
    }

    @Test
    void hashIsStableSha256Hex() {
        assertEquals(
                "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", PasswordResetTokens.hash("abc"));
        assertNotEquals(PasswordResetTokens.hash("abc"), PasswordResetTokens.hash("abd"));
    }
}
