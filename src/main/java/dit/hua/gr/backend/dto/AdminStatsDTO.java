package dit.hua.gr.backend.dto;

import java.util.Map;

public record AdminStatsDTO(long totalUsers, long clients, long freelancers, long admins, long pendingUsers,
                            long totalProjects, Map<String, Long> projectsByStatus,
                            Map<String, Long> reportsByStatus, long openReports,
                            long reviews) {
}
