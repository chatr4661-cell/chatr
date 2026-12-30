import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import React, { useEffect, Suspense } from "react";
import { HelmetProvider } from 'react-helmet-async';
import ProtectedRoute from "./components/ProtectedRoute";
import { NativeAppProvider } from "./components/NativeAppProvider";
import { LocationProvider } from "./contexts/LocationContext";
import { registerServiceWorker } from "./utils/serviceWorkerRegistration";
import { setupNativeCallUI } from "./utils/nativeCallUI";
import { CrashlyticsErrorBoundary } from "./utils/crashlyticsErrorBoundary";
import { GlobalErrorBoundary } from "./components/GlobalErrorBoundary";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { GlobalCallListener } from "./components/calling/GlobalCallListener";
import { GlobalNotificationListener } from "./components/GlobalNotificationListener";
import { FeatureEngagementTracker } from "./components/FeatureEngagementTracker";
import { CallProvider } from "./contexts/CallContext";
import { PageLoader } from "./components/PageLoader";
import { VoicePlayerProvider } from "./voice/VoicePlayerContext";
import { MiniPlayer } from "./components/voice/MiniPlayer";
import { VoiceAutoReadListener } from "./components/voice/VoiceAutoReadListener";
import { useUISpeedBudget } from "./hooks/useUISpeedBudget";

// ============================================
// CRITICAL PAGES - Eagerly loaded for instant navigation
// ============================================
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import OAuthConsent from "./pages/OAuthConsent";

// Heavy authenticated pages lazy-loaded to keep entry bundle lean.
// preloadCriticalRoutes() warms them during idle time after initial render.
const Home = React.lazy(() => import("./pages/Home"));
const Chat = React.lazy(() => import("./pages/Chat"));
const Calls = React.lazy(() => import("./pages/Calls"));
const Profile = React.lazy(() => import("./pages/Profile"));

// ============================================
// ALL OTHER PAGES - Lazy loaded for performance
// ============================================
import * as LazyPages from "./routes/lazyPages";
import { preloadCriticalRoutes } from "./routes/lazyPages";

// Layout components (small, keep eager)
import { AdminLayout } from "./components/AdminLayout";
import DesktopLayout from "./layouts/DesktopLayout";
import { ModuleRouteGuard } from "./components/ModuleRouteGuard";
import { CommercialGatewayManager } from "./commercial/CommercialGatewayManager";
const CommercialGatewayPage = React.lazy(() => import("./commercial/CommercialGatewayPage"));
const InstantCallRoom = React.lazy(() => import("./growth/InstantCallRoom"));
const BioChatLink = React.lazy(() => import("./growth/BioChatLink"));
const DecidePage = React.lazy(() => import("./decide/DecidePage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 10, // 10 minutes - reduce refetches
      gcTime: 1000 * 60 * 30, // 30 minutes - keep cache longer
      retry: 1, // Fewer retries = faster failure recovery
      refetchOnWindowFocus: false,
      refetchOnMount: false, // Use cached data on mount
      refetchOnReconnect: true,
      refetchInterval: false,
    },
    mutations: {
      retry: 1,
    },
  },
});

// Check if on web subdomain (web.chatr.chat)
const isWebSubdomain = () => {
  const hostname = window.location.hostname;
  return hostname === 'web.chatr.chat' || 
         hostname.startsWith('web.') || 
         new URLSearchParams(window.location.search).get('subdomain') === 'web';
};

// Check if on seller subdomain (seller.chatr.chat)
const isSellerSubdomain = () => {
  const hostname = window.location.hostname;
  return hostname === 'seller.chatr.chat' || 
         hostname.startsWith('seller.') || 
         new URLSearchParams(window.location.search).get('subdomain') === 'seller';
};

// Check if on app subdomain (app.chatr.chat)
const isAppSubdomain = () => {
  const hostname = window.location.hostname;
  return hostname === 'app.chatr.chat' || 
         hostname.startsWith('app.') || 
         new URLSearchParams(window.location.search).get('subdomain') === 'app';
};

// Component to handle subdomain routing & public/private separation
const SubdomainRedirect = () => {
  const hasStoredSession = React.useMemo(() => {
    try {
      return Object.keys(localStorage).some((k) => k.startsWith('sb-') && k.endsWith('-auth-token'));
    } catch {
      return false;
    }
  }, []);
  const [session, setSession] = React.useState<'in' | 'out'>(
    hasStoredSession ? 'in' : 'out',
  );

  React.useEffect(() => {
    let active = true;
    import('@/integrations/supabase/client').then(({ supabase }) => {
      supabase.auth.getSession().then(({ data }) => {
        if (active) setSession(data.session ? 'in' : 'out');
      });
      const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
        if (active) setSession(s ? 'in' : 'out');
      });
      return () => sub.subscription.unsubscribe();
    });
    return () => {
      active = false;
    };
  }, []);

  // 1. Seller Subdomain: seller.chatr.chat
  if (isSellerSubdomain()) {
    if (session === 'in') {
      return <Navigate to="/seller/portal" replace />;
    }
    return (
      <Suspense fallback={<PageLoader />}>
        <LazyPages.SellerHome />
      </Suspense>
    );
  }

  // 2. Web Subdomain: web.chatr.chat
  if (isWebSubdomain()) {
    if (session === 'in') {
      return <Navigate to="/desktop/chat" replace />;
    }
    return (
      <Suspense fallback={<PageLoader />}>
        <LazyPages.ChatrWeb />
      </Suspense>
    );
  }

  // 3. App Subdomain: app.chatr.chat
  if (isAppSubdomain()) {
    if (session === 'in') {
      return <Index />;
    }
    return (
      <Suspense fallback={<PageLoader />}>
        <LazyPages.AppHome />
      </Suspense>
    );
  }

  // 4. Primary Consumer Domain: chatr.chat
  if (session === 'in') return <Index />;

  return (
    <Suspense fallback={<PageLoader />}>
      <LazyPages.PublicHome />
    </Suspense>
  );
};

// Component to ensure /home and /chatr-home always open chatr.chat
const HomeRedirect = () => {
  React.useEffect(() => {
    const hostname = window.location.hostname;
    // If on a subdomain in production (e.g. app.chatr.chat, seller.chatr.chat, web.chatr.chat), open chatr.chat:
    if (
      hostname &&
      !['localhost', '127.0.0.1'].includes(hostname) &&
      hostname.endsWith('chatr.chat') &&
      hostname !== 'chatr.chat' &&
      hostname !== 'www.chatr.chat'
    ) {
      window.location.replace('https://chatr.chat/');
    }
  }, []);

  const hostname = window.location.hostname;
  if (
    hostname &&
    !['localhost', '127.0.0.1'].includes(hostname) &&
    hostname.endsWith('chatr.chat') &&
    hostname !== 'chatr.chat' &&
    hostname !== 'www.chatr.chat'
  ) {
    return <PageLoader />;
  }

  return <Navigate to="/" replace />;
};

// Wrapper for lazy routes with Suspense
const LazyRoute = ({ component: Component, ...props }: { component: React.ComponentType<any>, [key: string]: any }) => (
  <Suspense fallback={<PageLoader />}>
    <Component {...props} />
  </Suspense>
);

// Protected lazy route wrapper
const ProtectedLazyRoute = ({ component: Component }: { component: React.ComponentType<any> }) => (
  <ProtectedRoute>
    <Suspense fallback={<PageLoader />}>
      <Component />
    </Suspense>
  </ProtectedRoute>
);

const App = () => {
  // UI Speed Budget — warn when interactions exceed 100ms (Nielsen "instant" threshold)
  useUISpeedBudget({ budgetMs: 100 });

  // Register service worker once on mount
  useEffect(() => {
    const initServiceWorker = async () => {
      const registration = await registerServiceWorker();
      if (registration) {
        console.log('✅ Service Worker initialized for push notifications');
      }
    };
    
    initServiceWorker();
    
    // PERFORMANCE: Preload critical routes after initial render
    preloadCriticalRoutes();
  }, []);

  // Initialize native call UI (CallKit/ConnectionService)
  useEffect(() => {
    setupNativeCallUI().catch(err => {
      console.log('Native call UI not available:', err);
    });
  }, []);

  return (
    <CrashlyticsErrorBoundary>
    <GlobalErrorBoundary>
    <HelmetProvider>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="light" forcedTheme="light" enableSystem={false}>
        <LocationProvider>
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <NativeAppProvider>
            <CallProvider>
            <VoicePlayerProvider>
            <OfflineIndicator />
            <GlobalCallListener />
            <GlobalNotificationListener />
            <VoiceAutoReadListener />
            <MiniPlayer />
            <FeatureEngagementTracker />
            <CommercialGatewayManager />
            <Routes>
            {/* Public Routes */}
            <Route path="/" element={<SubdomainRedirect />} />
            <Route path="/gateway" element={<LazyRoute component={CommercialGatewayPage} />} />
            <Route path="/commercial" element={<LazyRoute component={CommercialGatewayPage} />} />
            
            <Route path="/launcher" element={<ProtectedLazyRoute component={LazyPages.Launcher} />} />
            <Route path="/auth" element={<Auth />} />
            {/* Zero-Cost Viral Acquisition Loops */}
            <Route path="/call/:roomId" element={<LazyRoute component={InstantCallRoom} />} />
            <Route path="/meet/:roomId" element={<LazyRoute component={InstantCallRoom} />} />
            <Route path="/call" element={<LazyRoute component={InstantCallRoom} />} />
            {/* CHATR DECIDE — Social Decision-Making & Community Opinions */}
            <Route path="/decide" element={<LazyRoute component={DecidePage} />} />
            <Route path="/decide/:postId" element={<LazyRoute component={DecidePage} />} />
            <Route path="/@:username" element={<LazyRoute component={BioChatLink} />} />
            <Route path="/m/:username" element={<LazyRoute component={BioChatLink} />} />
            <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
            <Route path="/download" element={<LazyRoute component={LazyPages.Download} />} />
            <Route path="/install" element={<LazyRoute component={LazyPages.Install} />} />
            <Route path="/onboarding" element={<LazyRoute component={LazyPages.Onboarding} />} />
            <Route path="/about" element={<LazyRoute component={LazyPages.About} />} />
            <Route path="/shield-sync" element={<LazyRoute component={LazyPages.ShieldSync} />} />
            <Route path="/shield/sync" element={<LazyRoute component={LazyPages.ShieldSync} />} />
            <Route path="/chatr/whatsapp-candidate-screening" element={<LazyRoute component={LazyPages.WhatsAppCandidateScreening} />} />
            <Route path="/chatr/universal-inbox-ai" element={<LazyRoute component={LazyPages.UniversalInboxAi} />} />
            <Route path="/chatr/ai-messaging-assistant" element={<LazyRoute component={LazyPages.AiMessagingAssistant} />} />
            <Route path="/chatr/ai-agents" element={<LazyRoute component={LazyPages.SeoAiAgents} />} />
            <Route path="/chatr/business-messaging" element={<LazyRoute component={LazyPages.BusinessMessaging} />} />
            <Route path="/chatr/live-call-translation" element={<LazyRoute component={LazyPages.LiveCallTranslation} />} />
            <Route path="/chatr/ai-call-answering" element={<LazyRoute component={LazyPages.AiCallAnswering} />} />
            <Route path="/chatr/spam-call-protection" element={<LazyRoute component={LazyPages.SpamCallProtection} />} />
            <Route path="/chatr/calls-on-slow-networks" element={<LazyRoute component={LazyPages.CallsOnSlowNetworks} />} />
            {/* Legacy GSC Soft 404 Redirects */}
            <Route path="/chatr/ai-messaging-for-business" element={<Navigate to="/chatr/business-messaging" replace />} />
            <Route path="/lookup" element={<Navigate to="/chatr/spam-call-protection" replace />} />
            <Route path="/direct-chat" element={<Navigate to="/chat" replace />} />
            {/* Programmatic SEO families — order matters: hubs before params */}
            {/* Competitor Comparisons & Alternatives */}
            <Route path="/alternatives" element={<LazyRoute component={LazyPages.AlternativesHub} />} />
            <Route path="/alternatives/:competitorSlug" element={<LazyRoute component={LazyPages.CompetitorComparison} />} />
            <Route path="/compare" element={<LazyRoute component={LazyPages.AlternativesHub} />} />
            <Route path="/compare/:competitorSlug" element={<LazyRoute component={LazyPages.CompetitorComparison} />} />
            {/* Direct Clean Translation Routes */}
            <Route path="/translate" element={<LazyRoute component={LazyPages.SeoTranslateDirectory} />} />
            <Route path="/translate/:pair" element={<LazyRoute component={LazyPages.SeoLanguagePair} />} />
            <Route path="/chatr/locations" element={<LazyRoute component={LazyPages.SeoLocationsDirectory} />} />
            <Route path="/chatr/translate" element={<LazyRoute component={LazyPages.SeoTranslateDirectory} />} />
            <Route path="/chatr/translate/:pair" element={<LazyRoute component={LazyPages.SeoLanguagePair} />} />
            <Route path="/chatr/translate/:pair/:city" element={<LazyRoute component={LazyPages.SeoLanguageCity} />} />
            <Route path="/chatr/:useCase/:city" element={<LazyRoute component={LazyPages.SeoCityUseCase} />} />
            <Route path="/admin/seo" element={<LazyRoute component={LazyPages.SeoControlTower} />} />
            <Route path="/help" element={<LazyRoute component={LazyPages.Help} />} />
            <Route path="/contact" element={<LazyRoute component={LazyPages.Contact} />} />
            <Route path="/privacy" element={<LazyRoute component={LazyPages.PrivacyPolicy} />} />
            <Route path="/terms" element={<LazyRoute component={LazyPages.Terms} />} />
            <Route path="/refund" element={<LazyRoute component={LazyPages.Refund} />} />
            <Route path="/disclaimer" element={<LazyRoute component={LazyPages.Disclaimer} />} />
            <Route path="/join" element={<LazyRoute component={LazyPages.JoinInvite} />} />
            <Route path="/web" element={<LazyRoute component={LazyPages.ChatrWeb} />} />
            <Route path="/app" element={<LazyRoute component={LazyPages.AppHome} />} />
            <Route path="/seller" element={<LazyRoute component={LazyPages.SellerHome} />} />
            
            {/* Desktop Layout Routes (web.chatr.chat) */}
            <Route path="/desktop" element={<DesktopLayout />}>
              <Route index element={<Navigate to="/desktop/chat" replace />} />
              <Route path="chat" element={<LazyRoute component={LazyPages.DesktopChat} />} />
              <Route path="contacts" element={<LazyRoute component={LazyPages.DesktopContacts} />} />
              <Route path="calls" element={<LazyRoute component={LazyPages.DesktopCalls} />} />
              <Route path="notifications" element={<LazyRoute component={LazyPages.Notifications} />} />
              <Route path="settings" element={<LazyRoute component={LazyPages.Settings} />} />
            </Route>
            
            {/* Consolidated Hub Routes */}
            <Route path="/health" element={<LazyRoute component={LazyPages.HealthHub} />} />
            <Route path="/care" element={<LazyRoute component={LazyPages.CareAccess} />} />
            <Route path="/community" element={<LazyRoute component={LazyPages.CommunitySpace} />} />
            
            {/* New Feature Routes */}
            <Route path="/symptom-checker" element={<LazyRoute component={LazyPages.SymptomCheckerPage} />} />
            <Route path="/health-wallet" element={<LazyRoute component={LazyPages.HealthWalletPage} />} />
            <Route path="/teleconsultation" element={<LazyRoute component={LazyPages.TeleconsultationPage} />} />
            <Route path="/medication-interactions" element={<LazyRoute component={LazyPages.MedicationInteractionsPage} />} />
            <Route path="/health-streaks" element={<LazyRoute component={LazyPages.HealthStreaksPage} />} />
            <Route path="/chronic-vitals" element={<LazyRoute component={LazyPages.ChronicVitalsPage} />} />
            
            {/* Main App Routes - Code split with preloadCriticalRoutes warming */}
            <Route path="/chat" element={<LazyRoute component={Chat} />} />
            <Route path="/voice-assistant" element={<LazyRoute component={LazyPages.VoiceAssistant} />} />
            <Route path="/chat/:conversationId" element={<LazyRoute component={Chat} />} />
            <Route path="/starred-messages" element={<LazyRoute component={LazyPages.StarredMessages} />} />
            <Route path="/chat/:conversationId/media" 
              element={<Suspense fallback={<PageLoader />}>{React.createElement(React.lazy(() => import('@/components/chat/MediaViewer').then(m => ({ default: m.MediaViewer }))))}</Suspense>}
            />
            <Route path="/profile" element={<LazyRoute component={Profile} />} />
            <Route path="/contacts" element={<LazyRoute component={LazyPages.Contacts} />} />
            <Route path="/global-contacts" element={<LazyRoute component={LazyPages.GlobalContacts} />} />
            <Route path="/call-history" element={<LazyRoute component={LazyPages.CallHistory} />} />
            <Route path="/calls" element={<LazyRoute component={Calls} />} />
            <Route path="/smart-inbox" element={<LazyRoute component={LazyPages.SmartInbox} />} />
            <Route path="/stories" element={<LazyRoute component={LazyPages.Stories} />} />
            <Route path="/communities" element={<LazyRoute component={LazyPages.Communities} />} />
            <Route path="/create-community" element={<LazyRoute component={LazyPages.CreateCommunity} />} />
            
            {/* Health & Wellness Routes */}
            <Route path="/wellness" element={<LazyRoute component={LazyPages.WellnessTracking} />} />
            <Route path="/health-passport" element={<LazyRoute component={LazyPages.HealthPassport} />} />
            <Route path="/lab-reports" element={<LazyRoute component={LazyPages.LabReports} />} />
            <Route path="/medicine-reminders" element={<LazyRoute component={LazyPages.MedicineReminders} />} />
            <Route path="/bmi-calculator" element={<LazyRoute component={LazyPages.BMICalculator} />} />
            <Route path="/nutrition-tracker" element={<LazyRoute component={LazyPages.NutritionTracker} />} />
            <Route path="/mental-health" element={<LazyRoute component={LazyPages.MentalHealth} />} />
            <Route path="/health-reminders" element={<LazyRoute component={LazyPages.HealthReminders} />} />
            <Route path="/health-risks" element={<LazyRoute component={LazyPages.HealthRiskPredictions} />} />
            <Route path="/emergency" element={<ModuleRouteGuard moduleId="emergency" component={LazyPages.EmergencyButton} />} />
            <Route path="/emergency-services" element={<LazyRoute component={LazyPages.EmergencyServices} />} />
            
            {/* Care Path Routes */}
            <Route path="/care/path/:pathId" element={<LazyRoute component={LazyPages.CarePathDetail} />} />
            <Route path="/care/doctor/:doctorId" element={<LazyRoute component={LazyPages.DoctorDetail} />} />
            <Route path="/care/family/add" element={<LazyRoute component={LazyPages.AddFamilyMember} />} />
            <Route path="/care/appointments" element={<LazyRoute component={LazyPages.MyAppointments} />} />
            
            {/* Medicine Subscription Routes */}
            <Route path="/care/medicines" element={<LazyRoute component={LazyPages.MedicineHubPage} />} />
            <Route path="/care/medicines/subscribe" element={<LazyRoute component={LazyPages.MedicineSubscribePage} />} />
            <Route path="/care/medicines/subscriptions" element={<LazyRoute component={LazyPages.MedicineSubscriptionsPage} />} />
            <Route path="/care/medicines/family" element={<LazyRoute component={LazyPages.MedicineFamilyPage} />} />
            <Route path="/care/medicines/vitals" element={<LazyRoute component={LazyPages.MedicineVitalsPage} />} />
            <Route path="/care/medicines/prescriptions" element={<LazyRoute component={LazyPages.MedicinePrescriptionsPage} />} />
            <Route path="/care/medicines/reminders" element={<LazyRoute component={LazyPages.MedicineRemindersPage} />} />
            <Route path="/care/medicines/rewards" element={<LazyRoute component={LazyPages.MedicineRewardsPage} />} />
            
            {/* Provider & Booking Routes */}
            <Route path="/booking" element={<LazyRoute component={LazyPages.BookingPage} />} />
            <Route path="/provider-portal" element={<LazyRoute component={LazyPages.ProviderPortal} />} />
            <Route path="/provider-register" element={<LazyRoute component={LazyPages.ProviderRegister} />} />
            <Route path="/allied-healthcare" element={<LazyRoute component={LazyPages.AlliedHealthcare} />} />
            
            {/* Marketplace & Engagement */}
            <Route path="/connectors" element={<ProtectedLazyRoute component={LazyPages.Connectors} />} />
            <Route path="/connectors/diagnostics" element={<ProtectedLazyRoute component={LazyPages.ConnectorDiagnostics} />} />
            <Route path="/marketplace" element={<LazyRoute component={LazyPages.Marketplace} />} />
            <Route path="/marketplace/checkout" element={<LazyRoute component={LazyPages.MarketplaceCheckout} />} />
            <Route path="/marketplace/order-success" element={<LazyRoute component={LazyPages.OrderSuccessPage} />} />
            <Route path="/service/:categoryId" element={<LazyRoute component={LazyPages.ServiceListing} />} />
            <Route path="/provider/:providerId" element={<LazyRoute component={LazyPages.ProviderDetails} />} />
            <Route path="/booking/track/:bookingId" element={<LazyRoute component={LazyPages.BookingTracking} />} />
            <Route path="/provider/dashboard" element={<LazyRoute component={LazyPages.ProviderDashboard} />} />
            <Route path="/youth-engagement" element={<LazyRoute component={LazyPages.YouthEngagement} />} />
            <Route path="/youth-feed" element={<LazyRoute component={LazyPages.YouthFeed} />} />
            <Route path="/app-statistics" element={<LazyRoute component={LazyPages.AppStatistics} />} />
            <Route path="/developer-portal" element={<LazyRoute component={LazyPages.DeveloperPortal} />} />
            <Route path="/mcp-console" element={<ProtectedLazyRoute component={LazyPages.McpDeveloperDashboard} />} />
            <Route path="/official-accounts" element={<LazyRoute component={LazyPages.OfficialAccounts} />} />
            <Route path="/chatr-studio" element={<ModuleRouteGuard moduleId="studio" component={LazyPages.ChatrStudio} />} />
            <Route path="/studio" element={<Navigate to="/chatr-studio" replace />} />
            <Route path="/studio/design/:id" element={<LazyRoute component={LazyPages.StudioDesignView} />} />
            <Route path="/food-ordering" element={<ModuleRouteGuard moduleId="food-ordering" component={LazyPages.FoodOrdering} />} />
            <Route path="/restaurant/:id" element={<LazyRoute component={LazyPages.RestaurantDetail} />} />
            <Route path="/food-checkout/:id" element={<LazyRoute component={LazyPages.FoodCheckout} />} />
            <Route path="/order-tracking/:orderId" element={<LazyRoute component={LazyPages.OrderTracking} />} />
            <Route path="/order-history" element={<LazyRoute component={LazyPages.OrderHistory} />} />
            <Route path="/local-deals" element={<LazyRoute component={LazyPages.LocalDeals} />} />
            <Route path="/home-solutions" element={<LazyRoute component={LazyPages.NexgennHomeSolutions} />} />
            <Route path="/admin/home-solutions" element={<LazyRoute component={LazyPages.HomeSolutionsAdmin} />} />
            
            {/* Earning / Micro-Tasks Routes */}
            <Route path="/earn" element={<ProtectedLazyRoute component={LazyPages.Earn} />} />
            <Route path="/earn/history" element={<ProtectedLazyRoute component={LazyPages.EarnHistory} />} />
            
            {/* Business / Dhandha Routes */}
            <Route path="/dhandha" element={<ModuleRouteGuard moduleId="dhandha" component={LazyPages.Dhandha} />} />
            
            {/* Points & Payment Routes */}
            <Route path="/chatr-points" element={<LazyRoute component={LazyPages.ChatrPoints} />} />
            <Route path="/reward-shop" element={<LazyRoute component={LazyPages.RewardShop} />} />
            <Route path="/stealth-mode" element={<ProtectedLazyRoute component={LazyPages.StealthMode} />} />
            <Route path="/growth" element={<LazyRoute component={LazyPages.ChatrGrowth} />} />
            <Route path="/chatr-growth" element={<LazyRoute component={LazyPages.ChatrGrowth} />} />
            <Route path="/chatr-wallet" element={<ModuleRouteGuard moduleId="chatrpay" component={LazyPages.ChatrWallet} />} />
            <Route path="/wallet" element={<Navigate to="/chatr-wallet" replace />} />
            <Route path="/chatrpay" element={<Navigate to="/chatr-wallet" replace />} />
            <Route path="/chatr-plus-subscribe" element={<LazyRoute component={LazyPages.ChatrPlusSubscribe} />} />
            <Route path="/ambassador-program" element={<LazyRoute component={LazyPages.AmbassadorProgram} />} />
            <Route path="/doctor-onboarding" element={<LazyRoute component={LazyPages.DoctorOnboarding} />} />
            <Route path="/doctor-portal" element={<ProtectedLazyRoute component={LazyPages.DoctorPortal} />} />
            <Route path="/qr-payment" element={<LazyRoute component={LazyPages.QRPayment} />} />
            <Route path="/qr-login" element={<LazyRoute component={LazyPages.QRLogin} />} />
            <Route path="/kyc-verification" element={<ProtectedLazyRoute component={LazyPages.KYCVerificationPage} />} />
            
            {/* AI & Settings Routes */}
            <Route path="/chatr-world" element={<ModuleRouteGuard moduleId="chatr-world" component={LazyPages.ChatrWorld} />} />
            <Route path="/chatr-games" element={<ModuleRouteGuard moduleId="chatr-games" component={LazyPages.ChatrGames} />} />
            <Route path="/native-apps" element={<ModuleRouteGuard moduleId="native-apps" component={LazyPages.MiniApps} />} />
            <Route path="/store/app/:id" element={<LazyRoute component={LazyPages.StoreAppDetail} />} />
            <Route path="/store/my-apps" element={<LazyRoute component={LazyPages.StoreMyApps} />} />
            <Route path="/store/updates" element={<LazyRoute component={LazyPages.StoreUpdates} />} />
            <Route path="/store/explore" element={<LazyRoute component={LazyPages.StoreExplore} />} />
            <Route path="/store/developer" element={<LazyRoute component={LazyPages.StoreDeveloperDashboard} />} />
            <Route path="/chatr-os" element={<LazyRoute component={LazyPages.ChatrOS} />} />
            <Route path="/os-detection" element={<LazyRoute component={LazyPages.OSDetection} />} />
            <Route path="/ai-agents" element={<ModuleRouteGuard moduleId="ai-agents" component={LazyPages.AIAgentsHub} />} />
            <Route path="/ai-agents/create" element={<LazyRoute component={LazyPages.AIAgentCreate} />} />
            <Route path="/ai-agents/chat/:agentId" element={<LazyRoute component={LazyPages.AIAgentChatNew} />} />
            <Route path="/ai-agents/settings/:agentId" element={<LazyRoute component={LazyPages.AIAgents} />} />
            <Route path="/ai-assistant" element={<ModuleRouteGuard moduleId="ai-assistant" component={LazyPages.AIAssistant} />} />
            <Route path="/jobs" element={<LazyRoute component={LazyPages.TalentxcelJobs} />} />
            <Route path="/jobs/:jobId" element={<LazyRoute component={LazyPages.TalentxcelJobs} />} />
            <Route path="/local-jobs" element={<Navigate to="/jobs" replace />} />
            <Route path="/local-healthcare" element={<LazyRoute component={LazyPages.LocalHealthcare} />} />
            <Route path="/geofences" element={<LazyRoute component={LazyPages.Geofences} />} />
            <Route path="/geofence-history" element={<LazyRoute component={LazyPages.GeofenceHistory} />} />
            
            {/* Public browser - no auth required */}
            <Route path="/home" element={<HomeRedirect />} />
            <Route path="/geo" element={<LazyRoute component={LazyPages.GeoDiscovery} />} />
            <Route path="/search" element={<LazyRoute component={LazyPages.UniversalSearch} />} />
            <Route path="/universal-search" element={<LazyRoute component={LazyPages.UniversalSearch} />} />
            <Route path="/chatr-home" element={<HomeRedirect />} />
            <Route path="/chatr-results" element={<LazyRoute component={LazyPages.ChatrResults} />} />
            <Route path="/ai-browser-home" element={<LazyRoute component={LazyPages.AIBrowserHome} />} />
            <Route path="/ai-search" element={<LazyRoute component={LazyPages.AIBrowserHome} />} />
            <Route path="/ai-browser" element={<LazyRoute component={LazyPages.AIBrowserView} />} />
            <Route path="/chat-ai" element={<ModuleRouteGuard moduleId="chat-ai" component={LazyPages.AIChat} />} />
            <Route path="/chatr-intelligence" element={<Navigate to="/chat-ai" replace />} />
            <Route path="/capture" element={<LazyRoute component={LazyPages.Capture} />} />
            <Route path="/account" element={<LazyRoute component={LazyPages.Account} />} />
            <Route path="/prechu-ai" element={<ProtectedLazyRoute component={LazyPages.PrechuAI} />} />
            <Route path="/job/:id" element={<Navigate to="/jobs" replace />} />
            <Route path="/notifications" element={<LazyRoute component={LazyPages.Notifications} />} />
            <Route path="/notification-settings" element={<ProtectedLazyRoute component={LazyPages.NotificationSettings} />} />
            <Route path="/notifications/settings" element={<ProtectedLazyRoute component={LazyPages.NotificationSettings} />} />
            <Route path="/notifications/digest-settings" element={<ProtectedLazyRoute component={LazyPages.DigestNotificationSettings} />} />
            <Route path="/notifications/health" element={<LazyRoute component={LazyPages.NotificationHealth} />} />
            <Route path="/notifications/smart" element={<ProtectedLazyRoute component={LazyPages.SmartPushPreferences} />} />
            <Route path="/notifications/templates" element={<Navigate to="/notifications" replace />} />
            <Route path="/settings" element={<ProtectedLazyRoute component={LazyPages.Settings} />} />
            <Route path="/settings/voice" element={<ProtectedLazyRoute component={LazyPages.VoiceSettings} />} />
            <Route path="/privacy-settings" element={<ProtectedLazyRoute component={LazyPages.Privacy} />} />
            <Route path="/device-management" element={<ProtectedLazyRoute component={LazyPages.DeviceManagement} />} />

            <Route path="/bluetooth-test" element={<LazyRoute component={LazyPages.BluetoothTest} />} />
            
            {/* AI Command Center (CEO portal) */}
            <Route path="/command-center" element={<LazyRoute component={LazyPages.CommandCenter} />} />

            {/* Admin Routes */}
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<LazyRoute component={LazyPages.AdminDashboard} />} />
              <Route path="modules" element={<LazyRoute component={LazyPages.ModuleControlCenter} />} />
              <Route path="feature-builder" element={<LazyRoute component={LazyPages.FeatureBuilder} />} />
              <Route path="schema-manager" element={<LazyRoute component={LazyPages.SchemaManager} />} />
              <Route path="users" element={<LazyRoute component={LazyPages.AdminUsers} />} />
              <Route path="providers" element={<LazyRoute component={LazyPages.AdminProviders} />} />
              <Route path="analytics" element={<LazyRoute component={LazyPages.AdminAnalytics} />} />
              <Route path="payments" element={<LazyRoute component={LazyPages.AdminPayments} />} />
              <Route path="points" element={<LazyRoute component={LazyPages.AdminPoints} />} />
              <Route path="settings" element={<LazyRoute component={LazyPages.AdminSettings} />} />
              <Route path="announcements" element={<LazyRoute component={LazyPages.AdminAnnouncements} />} />
              <Route path="documents" element={<LazyRoute component={LazyPages.AdminDocuments} />} />
              <Route path="doctor-applications" element={<LazyRoute component={LazyPages.AdminDoctorApplications} />} />
              <Route path="official-accounts" element={<LazyRoute component={LazyPages.OfficialAccountsManager} />} />
              <Route path="broadcast" element={<LazyRoute component={LazyPages.BroadcastManager} />} />
              <Route path="brand-partnerships" element={<LazyRoute component={LazyPages.BrandPartnerships} />} />
              <Route path="app-approvals" element={<LazyRoute component={LazyPages.AppApprovals} />} />
              <Route path="kyc-approvals" element={<LazyRoute component={LazyPages.KYCApprovals} />} />
              <Route path="chatr-world" element={<LazyRoute component={LazyPages.ChatrWorldAdmin} />} />
              <Route path="payment-verification" element={<LazyRoute component={LazyPages.PaymentVerification} />} />
              <Route path="micro-tasks" element={<LazyRoute component={LazyPages.AdminMicroTasks} />} />
              <Route path="job-health" element={<LazyRoute component={LazyPages.AdminJobHealth} />} />
              <Route path="token-health" element={<LazyRoute component={LazyPages.AdminTokenHealth} />} />
            </Route>
            
            <Route path="/chatr-tutors" element={<LazyRoute component={LazyPages.ChatrTutors} />} />
            <Route path="/tutors" element={<LazyRoute component={LazyPages.ChatrTutors} />} />
            <Route path="/home-services" element={<LazyRoute component={LazyPages.HomeServices} />} />
            <Route path="/wellness-circles" element={<LazyRoute component={LazyPages.WellnessCircles} />} />
            <Route path="/wellness-circles/:circleId" element={<LazyRoute component={LazyPages.WellnessCircles} />} />
            <Route path="/expert-sessions" element={<LazyRoute component={LazyPages.ExpertSessions} />} />
            <Route path="/community" element={<LazyRoute component={LazyPages.Community} />} />
            
            {/* Chatr+ Routes */}
            <Route path="/chatr-plus" element={<LazyRoute component={LazyPages.ChatrPlus} />} />
            <Route path="/chatr-plus/search" element={<LazyRoute component={LazyPages.ChatrPlusSearch} />} />
            <Route path="/chatr-plus/subscribe" element={<LazyRoute component={LazyPages.ChatrPlusSubscribe} />} />
            <Route path="/subscription" element={<LazyRoute component={LazyPages.UserSubscription} />} />
            <Route path="/wallet" element={<LazyRoute component={LazyPages.ChatrWallet} />} />
            <Route path="/chatr-plus/service/:id" element={<LazyRoute component={LazyPages.ChatrPlusServiceDetail} />} />
            <Route path="/chatr-plus/seller-registration" element={<LazyRoute component={LazyPages.ChatrPlusSellerRegistration} />} />
            <Route path="/chatr-plus/seller/dashboard" element={<LazyRoute component={LazyPages.ChatrPlusSellerDashboard} />} />
            <Route path="/chatr-plus/category/:slug" element={<LazyRoute component={LazyPages.ChatrPlusCategoryPage} />} />
            <Route path="/chatr-plus/wallet" element={<LazyRoute component={LazyPages.ChatrPlusWallet} />} />
            <Route path="/seller" element={<LazyRoute component={LazyPages.SellerPortal} />} />
            <Route path="/seller/portal" element={<LazyRoute component={LazyPages.SellerPortal} />} />
            <Route path="/seller/bookings" element={<LazyRoute component={LazyPages.SellerBookings} />} />
            <Route path="/seller/services" element={<LazyRoute component={LazyPages.SellerServices} />} />
            <Route path="/seller/analytics" element={<LazyRoute component={LazyPages.SellerAnalytics} />} />
            <Route path="/seller/messages" element={<LazyRoute component={LazyPages.SellerMessages} />} />
            <Route path="/seller/settings" element={<LazyRoute component={LazyPages.SellerSettings} />} />
            <Route path="/seller/reviews" element={<LazyRoute component={LazyPages.SellerReviews} />} />
            <Route path="/seller/payouts" element={<LazyRoute component={LazyPages.SellerPayouts} />} />
            <Route path="/seller/subscription" element={<LazyRoute component={LazyPages.SellerSubscription} />} />
            <Route path="/seller/settlements" element={<LazyRoute component={LazyPages.SellerSettlements} />} />
            <Route path="/chatr-plus/seller/bookings" element={<LazyRoute component={LazyPages.SellerBookings} />} />
            <Route path="/chatr-plus/seller/services" element={<LazyRoute component={LazyPages.SellerServices} />} />
            <Route path="/chatr-plus/seller/analytics" element={<LazyRoute component={LazyPages.SellerAnalytics} />} />
            <Route path="/chatr-plus/seller/messages" element={<LazyRoute component={LazyPages.SellerMessages} />} />
            <Route path="/chatr-plus/seller/settings" element={<LazyRoute component={LazyPages.SellerSettings} />} />
            
            {/* Provider Dashboard Routes */}
            <Route path="/provider/appointments" element={<LazyRoute component={LazyPages.ProviderAppointments} />} />
            <Route path="/provider/services" element={<LazyRoute component={LazyPages.ProviderServices} />} />
            <Route path="/provider/payments" element={<LazyRoute component={LazyPages.ProviderPayments} />} />
            
            {/* Business Routes */}
            <Route path="/business" element={<LazyRoute component={LazyPages.BusinessDashboard} />} />
            <Route path="/business/onboard" element={<LazyRoute component={LazyPages.BusinessOnboarding} />} />
            <Route path="/business/inbox" element={<LazyRoute component={LazyPages.BusinessInbox} />} />
            <Route path="/business/crm" element={<LazyRoute component={LazyPages.CRMPage} />} />
            <Route path="/business/analytics" element={<LazyRoute component={LazyPages.BusinessAnalytics} />} />
            <Route path="/business/team" element={<LazyRoute component={LazyPages.BusinessTeam} />} />
            <Route path="/business/settings" element={<LazyRoute component={LazyPages.BusinessSettings} />} />
            <Route path="/business/catalog" element={<LazyRoute component={LazyPages.BusinessCatalog} />} />
            <Route path="/business/broadcasts" element={<LazyRoute component={LazyPages.BusinessBroadcasts} />} />
            <Route path="/business/groups" element={<LazyRoute component={LazyPages.BusinessGroups} />} />
            
            {/* Vendor Portal Routes */}
            <Route path="/vendor/login" element={<LazyRoute component={LazyPages.VendorLogin} />} />
            <Route path="/vendor/register" element={<LazyRoute component={LazyPages.VendorRegister} />} />
            <Route path="/vendor/dashboard" element={<ProtectedLazyRoute component={LazyPages.VendorDashboard} />} />
            <Route path="/vendor/menu" element={<ProtectedLazyRoute component={LazyPages.RestaurantMenu} />} />
            <Route path="/vendor/orders" element={<ProtectedLazyRoute component={LazyPages.RestaurantOrders} />} />
            <Route path="/vendor/deals" element={<ProtectedLazyRoute component={LazyPages.DealsManagement} />} />
            <Route path="/vendor/deals/new" element={<ProtectedLazyRoute component={LazyPages.DealsManagement} />} />
            <Route path="/vendor/settings" element={<ProtectedLazyRoute component={LazyPages.VendorSettings} />} />
            <Route path="/vendor/appointments" element={<ProtectedLazyRoute component={LazyPages.DoctorAppointments} />} />
            <Route path="/vendor/patients" element={<ProtectedLazyRoute component={LazyPages.DoctorPatients} />} />
            <Route path="/vendor/analytics" element={<ProtectedLazyRoute component={LazyPages.DoctorAnalytics} />} />
            <Route path="/vendor/availability" element={<ProtectedLazyRoute component={LazyPages.DoctorAvailability} />} />
            
            {/* Ecosystem Routes */}
            <Route path="/referrals" element={<ProtectedLazyRoute component={LazyPages.Referrals} />} />
            
            {/* Growth System Routes */}
            <Route path="/leaderboard" element={<LazyRoute component={LazyPages.ChatrPoints} />} />
            
            {/* FameCam Routes */}
            <Route path="/fame-cam" element={<ProtectedLazyRoute component={LazyPages.FameCam} />} />
            <Route path="/fame-leaderboard" element={<ProtectedLazyRoute component={LazyPages.FameLeaderboard} />} />
            <Route path="/champions" element={<ProtectedLazyRoute component={LazyPages.Champions} />} />
            <Route path="/apply" element={<ProtectedLazyRoute component={LazyPages.Apply} />} />
            <Route path="/apply/manage/:jobId" element={<ProtectedLazyRoute component={LazyPages.ApplyManage} />} />
            <Route path="/ecosystem" element={<ProtectedLazyRoute component={LazyPages.EcosystemHub} />} />
            <Route path="/services" element={<ProtectedLazyRoute component={LazyPages.EcosystemHub} />} />
            <Route path="/community/:id" element={<ProtectedLazyRoute component={LazyPages.CommunityDetail} />} />
            
            {/* Mini Apps */}
            <Route path="/mini-apps" element={<LazyRoute component={LazyPages.MiniAppsStore} />} />
            
            {/* CHATR++ Identity System */}
            <Route path="/identity" element={<ProtectedLazyRoute component={LazyPages.Identity} />} />
            <Route path="/discover" element={<LazyRoute component={LazyPages.Discover} />} />
            <Route path="/u/:handle" element={<LazyRoute component={LazyPages.PublicProfile} />} />
            <Route path="/ai-clone-settings" element={<ProtectedLazyRoute component={LazyPages.AICloneSettings} />} />
            <Route path="/caller-id" element={<ProtectedLazyRoute component={LazyPages.CallerIdHub} />} />
            
            {/* Public profile shortlink: /handle (must be last before 404) */}
            <Route path="/:handle" element={<LazyRoute component={LazyPages.PublicProfile} />} />
            
            {/* 404 Route */}
            <Route path="*" element={<LazyRoute component={LazyPages.NotFound} />} />
          </Routes>
          {/* Toasters removed for clean WhatsApp-style UX */}
          </VoicePlayerProvider>
          </CallProvider>
          </NativeAppProvider>
        </BrowserRouter>
        </LocationProvider>
      </ThemeProvider>
    </QueryClientProvider>
    </HelmetProvider>
    </GlobalErrorBoundary>
    </CrashlyticsErrorBoundary>
  );
};

export default App;
