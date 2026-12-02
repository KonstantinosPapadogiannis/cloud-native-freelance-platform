package dit.hua.gr.backend.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import dit.hua.gr.backend.exception.ErrorCode;
import dit.hua.gr.backend.exception.GlobalExceptionHandler;
import dit.hua.gr.backend.filter.JwtAuthenticationFilter;
import dit.hua.gr.backend.passkey.RelyingParty;
import dit.hua.gr.backend.service.UserDetailsServiceImp;
import java.util.Arrays;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final UserDetailsServiceImp userDetailsServiceImp;
    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final ObjectMapper objectMapper;
    private final RelyingParty relyingParty;

    public SecurityConfig(
            UserDetailsServiceImp userDetailsServiceImp,
            JwtAuthenticationFilter jwtAuthenticationFilter,
            ObjectMapper objectMapper,
            RelyingParty relyingParty) {
        this.userDetailsServiceImp = userDetailsServiceImp;
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
        this.objectMapper = objectMapper;
        this.relyingParty = relyingParty;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        return http.cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .csrf(AbstractHttpConfigurer::disable)
                .authorizeHttpRequests(auth -> auth.requestMatchers(
                                "/api/login", "/api/register", "/api/register/status")
                        .permitAll()
                        .requestMatchers("/api/password/**")
                        .permitAll()
                        // Sign-in with a provider; these endpoints authenticate with their own one-time cookies.
                        .requestMatchers("/api/oauth/**")
                        .permitAll()
                        .requestMatchers("/error")
                        .permitAll()
                        // The socket authenticates with its first frame (a browser cannot send a header).
                        .requestMatchers("/api/ws/**")
                        .permitAll()
                        .requestMatchers("/api/user/**")
                        .hasRole("ADMIN")
                        .requestMatchers("/api/project/allProjects")
                        .hasRole("ADMIN")
                        .requestMatchers("/api/project/post")
                        .hasAnyRole("ADMIN", "CLIENT")
                        .requestMatchers("/api/project/available")
                        .hasRole("FREELANCER")
                        .requestMatchers("/api/freelancer/**")
                        .hasRole("FREELANCER")
                        .requestMatchers("/api/client/**")
                        .hasRole("CLIENT")
                        .requestMatchers("/api/project/client/{username}/my-projects")
                        .hasAnyRole("ADMIN", "CLIENT")
                        .requestMatchers("/api/project/freelancer/{username}/my-projects")
                        .hasAnyRole("ADMIN", "FREELANCER")
                        .requestMatchers("/api/application/{applicationId}/approve")
                        .hasAnyRole("ADMIN", "CLIENT")
                        .requestMatchers("/api/application/{applicationId}/reject")
                        .hasAnyRole("ADMIN", "CLIENT")
                        .requestMatchers("/api/project/{projectId}/complete")
                        .hasAnyRole("ADMIN", "CLIENT", "FREELANCER")
                        .requestMatchers("/api/chat/**")
                        .authenticated()
                        .requestMatchers("/api/assistant/**")
                        .authenticated()
                        .requestMatchers("/api/notifications/**")
                        .hasAnyRole("CLIENT", "FREELANCER", "ADMIN")
                        .requestMatchers("/api/report/**")
                        .hasAnyRole("CLIENT", "FREELANCER", "ADMIN")
                        .requestMatchers("/api/home")
                        .permitAll()
                        .requestMatchers("/api/public/**")
                        .permitAll()
                        .requestMatchers("/api/admin/**")
                        .hasRole("ADMIN")
                        .anyRequest()
                        .authenticated())
                .exceptionHandling(ex -> ex.authenticationEntryPoint((request, response, authException) -> {
                            boolean idle =
                                    request.getAttribute(JwtAuthenticationFilter.REJECTION) == ErrorCode.SESSION_IDLE;
                            GlobalExceptionHandler.write(
                                    response,
                                    objectMapper,
                                    HttpStatus.UNAUTHORIZED,
                                    idle ? ErrorCode.SESSION_IDLE : ErrorCode.UNAUTHENTICATED,
                                    idle ? "Session ended after inactivity" : "Authentication required");
                        })
                        .accessDeniedHandler((request, response, deniedException) -> GlobalExceptionHandler.write(
                                response, objectMapper, HttpStatus.FORBIDDEN, ErrorCode.FORBIDDEN, "Access denied")))
                .userDetailsService(userDetailsServiceImp)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                .build();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();
        // The origin of APP_BASE_URL: the same one passkey ceremonies are accepted from.
        configuration.setAllowedOrigins(List.of(relyingParty.origin()));
        configuration.setAllowedMethods(Arrays.asList("GET", "POST", "PUT", "DELETE", "OPTIONS"));
        configuration.setAllowedHeaders(Arrays.asList("*"));
        configuration.setAllowCredentials(true);

        // The CORS filter would compare the scheme too, which a proxy hides; SameHostOriginInterceptor guards the
        // socket.
        CorsConfiguration chatSocket = new CorsConfiguration();
        chatSocket.setAllowedOriginPatterns(List.of("*"));

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        // First match wins, so this must come before the catch-all.
        source.registerCorsConfiguration("/api/ws/chat", chatSocket);
        source.registerCorsConfiguration("/**", configuration);
        return source;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration configuration) throws Exception {
        return configuration.getAuthenticationManager();
    }
}
