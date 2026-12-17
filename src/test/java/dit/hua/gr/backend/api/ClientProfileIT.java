package dit.hua.gr.backend.api;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import dit.hua.gr.backend.model.FreelancerProfile;
import dit.hua.gr.backend.model.Role;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.repository.FreelancerProfileRepository;
import dit.hua.gr.backend.support.ApiTestBase;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;

class ClientProfileIT extends ApiTestBase {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0};

    @Autowired
    FreelancerProfileRepository profiles;

    User client, freelancer;

    @BeforeEach
    void setUp() {
        client = createUser("client", Role.CLIENT, true);
        freelancer = createUser("freelancer", Role.FREELANCER, true);
    }

    private String auth(User u) {
        return bearer(tokenFor(u));
    }

    @Test
    void profileStartsWithoutAvatar() throws Exception {
        mvc.perform(get("/api/me/client-profile").header("Authorization", auth(client)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value(client.getUsername()))
                .andExpect(jsonPath("$.email").value(client.getEmail()))
                .andExpect(jsonPath("$.avatarUrl").value(nullValue()));
    }

    @Test
    void uploadReadAndRemoveAvatar() throws Exception {
        MockMultipartFile png = new MockMultipartFile("image", "me.png", "image/png", PNG);
        String url = json.readTree(mvc.perform(multipart("/api/me/client-profile/avatar")
                                .file(png)
                                .header("Authorization", auth(client)))
                        .andExpect(status().isOk())
                        .andExpect(jsonPath("$.avatarUrl", startsWith("/api/public/media/img-")))
                        .andReturn()
                        .getResponse()
                        .getContentAsString())
                .get("avatarUrl")
                .asText();
        mvc.perform(get(url)).andExpect(status().isOk()).andExpect(content().contentType("image/png"));

        mvc.perform(get("/api/me/client-profile").header("Authorization", auth(client)))
                .andExpect(jsonPath("$.avatarUrl").value(url));

        mvc.perform(delete("/api/me/client-profile/avatar").header("Authorization", auth(client)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.avatarUrl").value(nullValue()));
        mvc.perform(get("/api/me/client-profile").header("Authorization", auth(client)))
                .andExpect(jsonPath("$.avatarUrl").value(nullValue()));
    }

    @Test
    void nonImageIsRejected() throws Exception {
        MockMultipartFile fake = new MockMultipartFile("image", "evil.png", "image/png", "<script>".getBytes());
        mvc.perform(multipart("/api/me/client-profile/avatar").file(fake).header("Authorization", auth(client)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_IMAGE"));
    }

    @Test
    void freelancerAndAnonymousAreRejected() throws Exception {
        MockMultipartFile png = new MockMultipartFile("image", "me.png", "image/png", PNG);
        mvc.perform(get("/api/me/client-profile").header("Authorization", auth(freelancer)))
                .andExpect(status().isForbidden());
        mvc.perform(multipart("/api/me/client-profile/avatar").file(png).header("Authorization", auth(freelancer)))
                .andExpect(status().isForbidden());
        mvc.perform(delete("/api/me/client-profile/avatar").header("Authorization", auth(freelancer)))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/me/client-profile")).andExpect(status().isUnauthorized());
    }

    @Test
    void aWordThatMixesAlphabetsIsRefused() throws Exception {
        // A Latin i inside a Greek name.
        rename(client, "Μαρiα Κ. " + client.getId())
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("NAME_MIXED_SCRIPTS"));
        rename(client, "Γιώργος Smith " + client.getId()).andExpect(status().isOk());

        // A name from before the rule can be sent again unchanged.
        client.setDisplayName("Ελένh Β. " + client.getId());
        users.save(client);
        rename(client, client.getDisplayName()).andExpect(status().isOk());
    }

    private org.springframework.test.web.servlet.ResultActions rename(User u, String name) throws Exception {
        return mvc.perform(put("/api/me/client-profile")
                .header("Authorization", auth(u))
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(java.util.Map.of("displayName", name))));
    }

    @Test
    void displayNameCannotPassForAnotherAccount() throws Exception {
        FreelancerProfile profile = new FreelancerProfile();
        profile.setUser(freelancer);
        profile.setDisplayName("Μαρία Παππά");
        profiles.save(profile);
        User other = createUser("other", Role.CLIENT, true);
        rename(other, "Γιώργος Νικολάου").andExpect(status().isOk());

        rename(client, freelancer.getUsername().toUpperCase())
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));
        rename(client, "  μαρία παππά ")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));
        rename(client, "Γιώργος Νικολάου")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));

        rename(client, client.getUsername()).andExpect(status().isOk());
        rename(client, "Ελένη Κ.")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Ελένη Κ."));
    }

    @Test
    void aNameThatAlreadyClashesMayBeSentAgainUnchanged() throws Exception {
        User other = createUser("other", Role.CLIENT, true);
        other.setDisplayName("Σοφία Βλάχου");
        users.save(other);
        client.setDisplayName("Σοφια Βλαχου");
        users.save(client);

        rename(client, "Σοφια Βλαχου")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Σοφια Βλαχου"));
        rename(client, "Θάνος Αντωνίου").andExpect(status().isOk());
        rename(client, "Σοφία Βλάχου")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));
    }

    @Test
    void accentsAndLookalikeLettersDoNotGetPastTheCheck() throws Exception {
        User other = createUser("other", Role.CLIENT, true);
        rename(other, "Ελένη Βλάχου").andExpect(status().isOk());
        User third = createUser("third", Role.CLIENT, true);
        rename(third, "ΑΝΝΑ ΚΟΚΚΙΝΟΥ").andExpect(status().isOk());

        for (String taken : new String[] {
            // without accents, in capitals without accents
            "Ελενη Βλαχου",
            "ΕΛΕΝΗ ΒΛΑΧΟΥ",
            // the same capitals in Latin script
            "ANNA KOKKINOY",
            // Cyrillic е in place of the Latin e of a username
            freelancer.getUsername().replace('e', 'е')
        }) {
            rename(client, taken)
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));
        }
    }

    @Test
    void aSmallIAndASmallLAreDifferentLetters() throws Exception {
        User other = createUser("other", Role.CLIENT, true);
        rename(other, "Kalia Vrettou").andExpect(status().isOk());
        User third = createUser("third", Role.CLIENT, true);
        rename(third, "Ivo Sarris").andExpect(status().isOk());

        // A capital I, also a small l among capitals, and the digit 1 still pass for the other letter.
        for (String taken : new String[] {"KALIA VRETTOU", "KALlA VRETTOU", "lvo Sarris", "1vo Sarris"}) {
            rename(client, taken)
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));
        }
        rename(client, "Kalla Vrettou").andExpect(status().isOk());
    }

    @Test
    void hiddenCharactersAndSpacingDoNotGetPastTheCheck() throws Exception {
        User other = createUser("other", Role.CLIENT, true);
        rename(other, "Νίκος Γεωργίου").andExpect(status().isOk());

        rename(client, "Νίκος\u200B Γεωργίου")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));
        rename(client, "Νίκος \u00A0  Γεωργίου")
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DISPLAY_NAME_TAKEN"));

        rename(client, "Άννα\u2060  Κ.")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Άννα Κ."));
    }
}
