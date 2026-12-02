package dit.hua.gr.backend.repository;

import dit.hua.gr.backend.model.FreelancerProfile;
import dit.hua.gr.backend.model.User;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FreelancerProfileRepository extends JpaRepository<FreelancerProfile, Integer> {

    Optional<FreelancerProfile> findByUser(User user);

    boolean existsByDisplayNameKeyAndUserIdNot(String displayNameKey, Integer userId);

    boolean existsByDisplayNameKey(String displayNameKey);

    Optional<FreelancerProfile> findByUserUsername(String username);

    /**
     * Public listing: approved freelancers only, best rated first (unrated last). Empty strings mean "no filter",
     * so the bind parameters are never null (Postgres cannot infer the type of a null parameter).
     */
    @Query("""
            select p from FreelancerProfile p
            where p.user.isVerified = true
              and (:q = '' or lower(p.displayName) like concat('%', :q, '%')
                   or lower(coalesce(p.title, '')) like concat('%', :q, '%')
                   or lower(coalesce(p.bio, '')) like concat('%', :q, '%')
                   or exists (select s from p.skills s where lower(s) like concat('%', :q, '%')))
              and (:category = '' or exists (select c from p.categories c where c.slug = :category))
              and (:city = '' or lower(coalesce(p.city, '')) = :city)
            order by (select avg(r.rating) from Review r where r.target = p.user) desc nulls last,
                     p.displayName asc
            """)
    Page<FreelancerProfile> search(
            @Param("q") String q, @Param("category") String category, @Param("city") String city, Pageable pageable);

    @Query("select count(p) from FreelancerProfile p where p.user.isVerified = true")
    long countPublic();

    @Query("select count(p) from FreelancerProfile p join p.categories c "
            + "where c.id = :categoryId and p.user.isVerified = true")
    long countPublicInCategory(@Param("categoryId") Integer categoryId);
}
