package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.MailSummary;
import dit.hua.gr.backend.dto.PageDTO;
import dit.hua.gr.backend.service.MailHistoryService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/mail")
public class MailController {

    private final MailHistoryService history;

    public MailController(MailHistoryService history) {
        this.history = history;
    }

    /** Newest first. status is sent or failed, recipient is any part of the address, type a MailType name. */
    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public PageDTO<MailSummary> history(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String recipient,
            @RequestParam(required = false) String type,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return history.search(status, recipient, type, page, size);
    }
}
