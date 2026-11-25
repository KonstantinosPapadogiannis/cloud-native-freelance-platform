package dit.hua.gr.backend.filter;

import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.exception.GlobalExceptionHandler;
import dit.hua.gr.backend.service.JwtService;
import dit.hua.gr.backend.service.UserDetailsServiceImp;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpStatus;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final UserDetailsServiceImp userDetailsService;

    private final ObjectMapper objectMapper;

    public JwtAuthenticationFilter(JwtService jwtService, UserDetailsServiceImp userDetailsService,
                                   ObjectMapper objectMapper) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(
            @NonNull HttpServletRequest request,
            @NonNull HttpServletResponse response,
            @NonNull FilterChain filterChain)
            throws ServletException, IOException {
        String authHeader = request.getHeader("Authorization");

        if(authHeader == null || !authHeader.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        try {
            String token = authHeader.substring(7);
            String username = jwtService.extractUsername(token);

            if(username != null && SecurityContextHolder.getContext().getAuthentication() == null){

                UserDetails userDetails = userDetailsService.loadUserByUsername(username);

                if(jwtService.isValid(token, userDetails)) {
                    // The token outlives approval changes, so the account state is checked on every request.
                    if(!userDetails.isEnabled()) {
                        SecurityContextHolder.clearContext();
                        GlobalExceptionHandler.write(response, objectMapper, HttpStatus.FORBIDDEN,
                                ErrorCode.ACCOUNT_PENDING, "Account is not approved");
                        return;
                    }

                    // Αντλήστε τον ρόλο από το JWT
                    String role = jwtService.extractClaim(token, claims -> claims.get("role", String.class));

                    // Εδώ προσθέτουμε τον ρόλο στο context της ασφάλειας
                    UsernamePasswordAuthenticationToken authToken = new UsernamePasswordAuthenticationToken(
                            userDetails,
                            null,
                            userDetails.getAuthorities() // Μπορούμε να προσθέσουμε authorities βασισμένα στον ρόλο
                    );

                    authToken.setDetails(
                            new WebAuthenticationDetailsSource().buildDetails(request)
                    );

                    SecurityContextHolder.getContext().setAuthentication(authToken);
                }
            }
        } catch (JwtException | IllegalArgumentException | UsernameNotFoundException e) {
            // Expired, malformed or orphaned (user deleted) token: stay unauthenticated so the entry point answers 401.
            SecurityContextHolder.clearContext();
        }
        filterChain.doFilter(request, response);
    }
}



//            UsernamePasswordAuthenticationToken(
//                    userDetails,null,userDetails.getAuthorities()
//            )