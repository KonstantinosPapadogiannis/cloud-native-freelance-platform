package dit.hua.gr.backend.dto;

/** The file of a message; its bytes come from the attachment endpoints. */
public record AttachmentDTO(String name, String type, long size) {}
