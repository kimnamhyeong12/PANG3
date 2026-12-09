package com.fieldwork.config;

import com.fieldwork.security.CurrentUser;
import com.fieldwork.service.SubscriptionAccessService;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.*;
import org.springframework.web.servlet.HandlerInterceptor;
import jakarta.servlet.http.*;

@Configuration
public class SubscriptionAccessConfig implements WebMvcConfigurer {
    private final SubscriptionAccessService access;
    private final com.fieldwork.repository.WorkGroupRepository groups;
    public SubscriptionAccessConfig(SubscriptionAccessService access, com.fieldwork.repository.WorkGroupRepository groups) {
        this.access=access; this.groups=groups;
    }
    @Override public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override public boolean preHandle(HttpServletRequest request,HttpServletResponse response,Object handler) {
                if(request.getDispatcherType()==jakarta.servlet.DispatcherType.ASYNC) return true;
                if(!access.enforced() || "OPTIONS".equals(request.getMethod())) return true;
                String path=request.getRequestURI().substring(request.getContextPath().length());
                // Account lifecycle, privacy, support and billing stay available after trial expiry.
                if(path.startsWith("/api/auth/") || path.startsWith("/api/billing/") || path.startsWith("/api/support/") || path.startsWith("/api/admin/support")
                        || path.matches("/api/users/[0-9]+/(account(?:/verify)?|login-credentials)")) return true;
                access.requireBusiness(CurrentUser.id());
                // Personal workspace discovery remains available; service guards cover IDs/body/query alternatives.
                if(path.equals("/api/groups") || path.startsWith("/api/groups/invitations") || path.startsWith("/api/group-invite-links/"))
                    access.requireGroup(CurrentUser.id());
                var match=java.util.regex.Pattern.compile("^/api/groups/([0-9]+)(?:/|$)").matcher(path);
                if(match.find()) groups.findById(Long.valueOf(match.group(1))).ifPresent(group -> access.requireWorkspace(CurrentUser.id(),group));
                return true;
            }
        }).addPathPatterns("/api/**");
    }
}
