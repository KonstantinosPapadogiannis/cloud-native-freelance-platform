package dit.hua.gr.backend.service;

import dit.hua.gr.backend.dto.MailSummary;
import dit.hua.gr.backend.dto.PageDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.model.Mail;
import dit.hua.gr.backend.model.MailType;
import dit.hua.gr.backend.repository.MailRepository;
import java.util.Arrays;
import java.util.Locale;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The admin's paged view of the mail table. Filters left empty match everything. */
@Service
@Transactional(readOnly = true)
public class MailHistoryService {

    static final int MAX_PAGE_SIZE = 50;

    private static final Sort NEWEST_FIRST =
            Sort.by(Sort.Direction.DESC, "sentAt").and(Sort.by(Sort.Direction.DESC, "id"));

    private final MailRepository mails;

    public MailHistoryService(MailRepository mails) {
        this.mails = mails;
    }

    public PageDTO<MailSummary> search(String status, String recipient, String type, int page, int size) {
        if (page < 0 || size < 1 || size > MAX_PAGE_SIZE) {
            throw invalid("page must be >= 0 and size between 1 and " + MAX_PAGE_SIZE);
        }
        // Only filters that are present become predicates, so no null ever reaches a bind parameter.
        Specification<Mail> filter = Specification.unrestricted();
        String s = norm(status);
        if (!s.isEmpty()) {
            boolean sent = switch (s) {
                case "sent" -> true;
                case "failed" -> false;
                default -> throw invalid("status must be sent or failed");
            };
            filter = filter.and((m, q, cb) -> cb.equal(m.get("sent"), sent));
        }
        String r = norm(recipient);
        if (!r.isEmpty()) {
            String pattern = "%" + likeLiteral(r) + "%";
            filter = filter.and((m, q, cb) -> cb.like(cb.lower(m.get("recipient")), pattern, '\\'));
        }
        String t = norm(type);
        if (!t.isEmpty()) {
            MailType mailType = Arrays.stream(MailType.values())
                    .filter(v -> v.name().equalsIgnoreCase(t))
                    .findFirst()
                    .orElseThrow(() -> invalid("unknown mail type"));
            filter = filter.and((m, q, cb) -> cb.equal(m.get("mailType"), mailType));
        }
        Page<Mail> result = mails.findAll(filter, PageRequest.of(page, size, NEWEST_FIRST));
        return new PageDTO<>(
                result.getContent().stream().map(MailSummary::from).toList(),
                page,
                size,
                result.getTotalElements(),
                result.getTotalPages());
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.VALIDATION_FAILED, message);
    }

    /**
     * Escapes LIKE's wildcards so the text matches only itself. The escape character is stated in the query too:
     * PostgreSQL defaults to a backslash, H2 to none.
     */
    private static String likeLiteral(String s) {
        return s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    private static String norm(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.ROOT);
    }
}
