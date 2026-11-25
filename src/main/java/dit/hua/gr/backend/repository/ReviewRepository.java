package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.Project;
import dit.hua.gr.backend.model.Review;
import dit.hua.gr.backend.model.User;
import java.util.Collection;
import java.util.List;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ReviewRepository extends JpaRepository<Review, Integer> {

    boolean existsByProjectAndAuthor(Project project, User author);

    List<Review> findByProjectOrderByCreatedAtAsc(Project project);

    List<Review> findByTargetOrderByCreatedAtDesc(User target, Pageable pageable);

    /** Rows of {userId, average rating, review count} for the given targets. */
    @Query("select r.target.id, avg(r.rating), count(r) from Review r where r.target in :targets group by r.target.id")
    List<Object[]> statsFor(@Param("targets") Collection<User> targets);

    @Query("select avg(r.rating) from Review r where r.target.role = dit.hua.gr.backend.model.Role.FREELANCER")
    Double averageFreelancerRating();

    @Query("select count(r) from Review r where r.target.role = dit.hua.gr.backend.model.Role.FREELANCER")
    long countFreelancerReviews();

    @Query("select avg(r.rating) from Review r where r.target = :target")
    Double averageFor(@Param("target") User target);

    long countByTarget(User target);
}
