package dit.hua.gr.backend.controller;

import dit.hua.gr.backend.dto.CategoryDTO;
import dit.hua.gr.backend.dto.FeaturedReviewDTO;
import dit.hua.gr.backend.dto.FreelancerCardDTO;
import dit.hua.gr.backend.dto.FreelancerDetailDTO;
import dit.hua.gr.backend.dto.PageDTO;
import dit.hua.gr.backend.dto.PortfolioItemDTO;
import dit.hua.gr.backend.dto.PublicProjectDTO;
import dit.hua.gr.backend.dto.PublicStatsDTO;
import dit.hua.gr.backend.exception.ApiException;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.service.MinioService;
import dit.hua.gr.backend.service.PublicDirectoryService;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/** Anonymous, read-only endpoints for the landing, talent and profile pages. */
@RestController
@RequestMapping("/api/public")
public class PublicController {

    private final PublicDirectoryService directory;
    private final MinioService minio;

    public PublicController(PublicDirectoryService directory, MinioService minio) {
        this.directory = directory;
        this.minio = minio;
    }

    @GetMapping("/freelancers")
    public PageDTO<FreelancerCardDTO> freelancers(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String city,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "12") int size) {
        return directory.search(q, category, city, page, size);
    }

    @GetMapping("/freelancers/{username}")
    public FreelancerDetailDTO freelancer(@PathVariable String username) {
        return directory.detail(username);
    }

    @GetMapping("/projects")
    public PageDTO<PublicProjectDTO> projects(@RequestParam(defaultValue = "0") int page,
                                              @RequestParam(defaultValue = "12") int size) {
        return directory.openProjects(page, size);
    }

    @GetMapping("/portfolio/recent")
    public List<PortfolioItemDTO> recentPortfolio(@RequestParam(defaultValue = "8") int size) {
        return directory.recentPortfolio(size);
    }

    @GetMapping("/reviews/recent")
    public List<FeaturedReviewDTO> recentReviews(@RequestParam(defaultValue = "8") int size) {
        return directory.featuredReviews(size);
    }

    @GetMapping("/categories")
    public List<CategoryDTO> categories() {
        return directory.categories();
    }

    @GetMapping("/stats")
    public PublicStatsDTO stats() {
        return directory.stats();
    }

    /** Serves only keys that {@link MinioService#uploadPublicImage} could have produced. */
    @GetMapping("/media/{name:img-[0-9a-f-]{36}\\.(?:jpg|png|webp)}")
    public ResponseEntity<InputStreamResource> media(@PathVariable String name) throws IOException {
        String key = "public/" + name;
        if (!MinioService.isPublicImageKey(key)) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Image not found");
        }
        InputStream in;
        try {
            in = minio.getFile(key);
        } catch (RuntimeException e) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NOT_FOUND, "Image not found");
        }
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(MinioService.contentTypeOfKey(key)))
                .cacheControl(CacheControl.maxAge(1, TimeUnit.DAYS).cachePublic())
                .header("X-Content-Type-Options", "nosniff")
                .body(new InputStreamResource(in));
    }
}
