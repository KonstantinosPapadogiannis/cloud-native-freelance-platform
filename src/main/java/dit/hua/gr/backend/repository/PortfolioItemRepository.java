package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.FreelancerProfile;
import dit.hua.gr.backend.model.PortfolioItem;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PortfolioItemRepository extends JpaRepository<PortfolioItem, Integer> {

    List<PortfolioItem> findByProfileOrderByCreatedAtDesc(FreelancerProfile profile);

    @Query(
            "select i from PortfolioItem i where i.profile in :profiles and i.imageKey is not null order by i.createdAt desc, i.id desc")
    List<PortfolioItem> findWithImageByProfiles(@Param("profiles") java.util.Collection<FreelancerProfile> profiles);

    @Query("select i from PortfolioItem i where i.profile.user.isVerified = true order by i.createdAt desc")
    List<PortfolioItem> findRecentPublic(Pageable pageable);
}
