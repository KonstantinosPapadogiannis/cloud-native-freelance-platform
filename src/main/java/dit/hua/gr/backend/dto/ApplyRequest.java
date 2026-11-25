package dit.hua.gr.backend.dto;

import jakarta.validation.constraints.Size;

public record ApplyRequest(@Size(max = 2000) String coverLetter) {
}
