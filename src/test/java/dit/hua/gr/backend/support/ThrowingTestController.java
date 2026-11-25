package dit.hua.gr.backend.support;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Test-only endpoint used to check that unexpected exceptions never leak details. */
@RestController
public class ThrowingTestController {

    @GetMapping("/api/test-support/boom")
    public String boom() {
        throw new RuntimeException("secret");
    }
}
