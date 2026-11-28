package dit.hua.gr.backend.filter;

import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.exception.GlobalExceptionHandler;
import dit.hua.gr.backend.model.User;
import dit.hua.gr.backend.service.AuthSessionService;
import dit.hua.gr.backend.service.AuthSessionService.SessionState;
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
import java.util.Optional;
import java.util.UUID;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    /** Request attribute with the {@link UUID} of the session behind an accepted token. */
    public static final String SESSION_ID = "dit.hua.gr.backend.filter.JwtAuthenticationFilter.SESSION_ID";
    /**
     * Request attribute with the {@link ErrorCode} that explains why a token was turned down. The request goes on
     * unauthenticated, so public endpoints still answer; protected ones get this code from the entry point.
     */
    public static final String REJECTION = "dit.hua.gr.backend.filter.JwtAuthenticationFilter.REJECTION";

    private final JwtService jwtService;
    private final AuthSessionService sessions;
    private final UserDetailsServiceImp userDetailsService;

    private final ObjectMapper objectMapper;

    public JwtAuthenticationFilter(JwtService jwtService, AuthSessionService sessions,
                                   UserDetailsServiceImp userDetailsService, ObjectMapper objectMapper) {
        this.jwtService = jwtService;
        this.sessions = sessions;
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
                    // Checked before the approval state, so a dead session does not reveal it.
                    ErrorCode rejection = checkSession(token, userDetails, request);
                    if (rejection != null) {
                        request.setAttribute(REJECTION, rejection);
                        SecurityContextHolder.clearContext();
                        filterChain.doFilter(request, response);
                        return;
                    }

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

    /** Null when the token's session is live; otherwise the code to answer with. */
    private ErrorCode checkSession(String token, UserDetails userDetails, HttpServletRequest request) {
        Optional<UUID> sid = jwtService.extractSessionId(token);
        if (sid.isEmpty() || !(userDetails instanceof User account)) {
            return ErrorCode.UNAUTHENTICATED;
        }
        SessionState state = sessions.state(sid.get(), account.getId());
        if (state == SessionState.ACTIVE) {
            request.setAttribute(SESSION_ID, sid.get());
            return null;
        }
        return state == SessionState.IDLE ? ErrorCode.SESSION_IDLE : ErrorCode.UNAUTHENTICATED;
    }
}



//            UsernamePasswordAuthenticationToken(
//                    userDetails,null,userDetails.getAuthorities()
//            )