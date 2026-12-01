/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback, Suspense, lazy } from 'react';
import { ToastProvider, useToast } from './context/ToastContext';
import { UniversityProvider, useUniversity } from './context/UniversityContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';
import { MobileNav } from './components/layout/MobileNav';
import { HomeDashboard } from './components/home/HomeDashboard';
import { BrowseMarketplaceView } from './components/marketplace/BrowseMarketplaceView';
import { AuthModal, AuthMode } from './components/auth/AuthModal';
import { NotificationDrawer } from './components/notifications/NotificationDrawer';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { Product } from './types';
import { productsApi, notificationApi, chatApi } from './services/api';
import { parseCurrentRoute, buildRouteUrl, isProtectedRoute } from './utils/routing';

const ProfileSettingsView = lazy(() =>
  import('./components/profile/ProfileSettingsView').then((m) => ({ default: m.ProfileSettingsView }))
);
const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const MyListingsView = lazy(() =>
  import('./components/marketplace/MyListingsView').then((m) => ({ default: m.MyListingsView }))
);
const SavedItemsView = lazy(() =>
  import('./components/marketplace/SavedItemsView').then((m) => ({ default: m.SavedItemsView }))
);
const MessagesChatView = lazy(() =>
  import('./components/chat/MessagesChatView').then((m) => ({ default: m.MessagesChatView }))
);
const ServicesView = lazy(() =>
  import('./components/services/ServicesView').then((m) => ({ default: m.ServicesView }))
);
const GraduatingSaleView = lazy(() =>
  import('./components/graduating/GraduatingSaleView').then((m) => ({ default: m.GraduatingSaleView }))
);
const HelpSupportView = lazy(() =>
  import('./components/support/HelpSupportView').then((m) => ({ default: m.HelpSupportView }))
);
const GuidesView = lazy(() =>
  import('./components/guides/GuidesView').then((m) => ({ default: m.GuidesView }))
);
const ProductDetailsModal = lazy(() =>
  import('./components/marketplace/ProductDetailsModal').then((m) => ({ default: m.ProductDetailsModal }))
);
const MakeOfferModal = lazy(() =>
  import('./components/marketplace/MakeOfferModal').then((m) => ({ default: m.MakeOfferModal }))
);
const CreateListingModal = lazy(() =>
  import('./components/marketplace/CreateListingModal').then((m) => ({ default: m.CreateListingModal }))
);
const ReportProblemModal = lazy(() =>
  import('./components/support/ReportProblemModal').then((m) => ({ default: m.ReportProblemModal }))
);

function MainLayout() {
  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const { setSelectedUniversityId } = useUniversity();
  const { showToast } = useToast();
  const lastSyncedUserIdRef = useRef<string | null>(null);

  // Sync active campus interface to the logged-in user's university on sign-in or session restore
  useEffect(() => {
    if (!user) {
      lastSyncedUserIdRef.current = null;
      return;
    }
    if (user.id !== lastSyncedUserIdRef.current) {
      lastSyncedUserIdRef.current = user.id;
      if (user.universityId) {
        setSelectedUniversityId(user.universityId);
      }
    }
  }, [user, setSelectedUniversityId]);

  const initialRoute = parseCurrentRoute();
  const [currentView, setCurrentView] = useState<string>(initialRoute.view);
  const [searchQuery, setSearchQuery] = useState<string>(initialRoute.search || '');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<AuthMode>('login');
  const [isNotificationsOpen, setIsNotificationsOpen] = useState<boolean>(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState<number>(0);

  // Sync unread notifications and chat messages count from backend
  const syncUnreadCounts = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const [notifRes, chatRes] = await Promise.all([
        notificationApi.getAll().catch(() => null),
        chatApi.getConversations().catch(() => null),
      ]);
      if (notifRes?.success && notifRes.data) {
        setUnreadCount(notifRes.data.filter((n) => !n.isRead).length);
      }
      if (chatRes?.success && chatRes.data) {
        const totalUnread = chatRes.data.reduce((sum, conv) => sum + (conv.unreadCount || 0), 0);
        setUnreadMessagesCount(totalUnread);
      }
    } catch {
      // Ignore background polling errors
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setUnreadCount(0);
      setUnreadMessagesCount(0);
      setIsNotificationsOpen(false);
      return;
    }

    syncUnreadCounts();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncUnreadCounts();
      }
    }, 25000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncUnreadCounts();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isAuthenticated, user?.id, syncUnreadCounts]);

  // Marketplace Interactive State
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [productForOffer, setProductForOffer] = useState<Product | null>(null);
  const [productForReport, setProductForReport] = useState<Product | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState<boolean>(false);
  const [isCreateListingOpen, setIsCreateListingOpen] = useState<boolean>(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState<string>(initialRoute.category || 'all');
  const [activeChatConversationId, setActiveChatConversationId] = useState<string | null>(null);
  const [listingsRefreshKey, setListingsRefreshKey] = useState<number>(0);

  const mainContentRef = React.useRef<HTMLElement>(null);

  // Update dynamic document title and meta description per active view/product
  useEffect(() => {
    const viewTitles: Record<string, string> = {
      home: 'UniMart - University Community Marketplace',
      browse: 'Browse Campus Listings | UniMart',
      'my-listings': 'My Listings | UniMart',
      messages: 'Messages | UniMart',
      saved: 'Saved Items | UniMart',
      services: 'Campus Services | UniMart',
      'graduating-sale': 'Graduating Senior Clearance | UniMart',
      guides: 'Campus Guides & Safety | UniMart',
      help: 'Help & Support | UniMart',
      settings: 'Profile & Settings | UniMart',
      admin: 'Admin Control Panel | UniMart',
    };

    const nextTitle = selectedProduct
      ? `${selectedProduct.title} (৳ ${selectedProduct.price.toLocaleString()}) | UniMart`
      : viewTitles[currentView] || 'UniMart - University Community Marketplace';
    document.title = nextTitle;

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        'content',
        selectedProduct
          ? `${selectedProduct.title} - ${selectedProduct.condition} at ${selectedProduct.location || 'Campus'} on UniMart.`
          : 'A trusted multi-university marketplace for students and teachers to buy, sell, and access campus services safely.'
      );
    }
  }, [currentView, selectedProduct]);

  // Load product if direct URL access has productId
  useEffect(() => {
    if (initialRoute.productId) {
      productsApi
        .getById(initialRoute.productId)
        .then((res) => {
          if (res.data) {
            setSelectedProduct(res.data);
          }
        })
        .catch(() => {
          showToast('That listing is no longer available.', 'error');
          window.history.replaceState({ view: 'browse' }, '', '/browse');
        });
    }
  }, []);

  const handleOpenAuth = (mode: AuthMode = 'login') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  };

  // Sync state when logout or 401 unauthorized event is dispatched
  useEffect(() => {
    const handleLogoutSync = () => {
      setCurrentView('home');
      window.history.replaceState({ view: 'home' }, '', '/');
      setIsNotificationsOpen(false);
      setUnreadCount(0);
      setUnreadMessagesCount(0);
      setActiveChatConversationId(null);
      setSelectedProduct(null);
      setProductForOffer(null);
      setIsCreateListingOpen(false);
      setEditingProduct(null);
    };

    window.addEventListener('unimart:logout', handleLogoutSync);
    window.addEventListener('unimart:unauthorized', handleLogoutSync);
    return () => {
      window.removeEventListener('unimart:logout', handleLogoutSync);
      window.removeEventListener('unimart:unauthorized', handleLogoutSync);
    };
  }, []);

  // Listen for browser popstate (back / forward navigation)
  useEffect(() => {
    const handlePopState = () => {
      const route = parseCurrentRoute();

      // Guard protected routes on back/forward
      if (!isAuthLoading && isProtectedRoute(route.view) && !isAuthenticated) {
        setCurrentView('home');
        window.history.replaceState({ view: 'home' }, '', '/');
        handleOpenAuth('login');
        return;
      }

      if (!isAuthLoading && route.view === 'admin' && user?.role !== 'admin') {
        setCurrentView('home');
        window.history.replaceState({ view: 'home' }, '', '/');
        return;
      }

      setCurrentView(route.view);
      if (route.category) {
        setActiveCategoryFilter(route.category);
      }
      setSearchQuery(route.search || '');
      if (route.productId) {
        productsApi
          .getById(route.productId)
          .then((res) => {
            if (res.data) setSelectedProduct(res.data);
          })
          .catch(() => {});
      } else {
        setSelectedProduct(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isAuthLoading, isAuthenticated, user?.role]);

  // Guard protected route on initial load or auth state transition
  useEffect(() => {
    if (!isAuthLoading) {
      if (isProtectedRoute(currentView) && !isAuthenticated) {
        setCurrentView('home');
        window.history.replaceState({ view: 'home' }, '', '/');
        handleOpenAuth('login');
      } else if (currentView === 'admin' && user?.role !== 'admin') {
        setCurrentView('home');
        window.history.replaceState({ view: 'home' }, '', '/');
      }
    }
  }, [isAuthLoading, currentView, isAuthenticated, user?.role]);

  const handleNavigate = (view: string, category?: string, search?: string) => {
    const normalizedInput = view.replace(/^\/+/, '');
    const productLinkMatch = normalizedInput.match(/^(?:browse\/)?product\/([^/?#]+)$/);
    if (productLinkMatch) {
      const targetId = decodeURIComponent(productLinkMatch[1]);
      productsApi
        .getById(targetId)
        .then((res) => {
          if (res.data) {
            setCurrentView('browse');
            handleSelectProduct(res.data);
          }
        })
        .catch((err: any) => {
          showToast(err?.message || 'Listing is no longer available.', 'error');
        });
      return;
    }

    let nextView = normalizedInput === 'profile' ? 'settings' : normalizedInput;
    if (nextView === 'browse' && category?.toLowerCase() === 'services') {
      nextView = 'services';
      category = undefined;
    }

    // Intercept navigation to protected routes for unauthenticated users
    if (isProtectedRoute(nextView) && !isAuthenticated) {
      handleOpenAuth('login');
      return;
    }

    if (nextView === 'admin' && !isAuthLoading && user?.role !== 'admin') {
      setCurrentView('home');
      window.history.pushState({ view: 'home' }, '', '/');
      return;
    }

    const cat =
      category !== undefined
        ? category
        : search !== undefined
          ? 'all'
          : nextView === 'browse'
            ? activeCategoryFilter
            : undefined;
    if (category !== undefined) {
      setActiveCategoryFilter(category);
    } else if (search !== undefined) {
      setActiveCategoryFilter('all');
    }
    const s = search !== undefined ? search : nextView === 'browse' ? searchQuery : undefined;
    if (search !== undefined) {
      setSearchQuery(search);
    }
    setCurrentView(nextView);
    setSelectedProduct(null);

    const newUrl = buildRouteUrl(nextView, cat, undefined, s);
    if (window.location.pathname + window.location.search !== newUrl) {
      window.history.pushState({ view: nextView, category: cat, search: s }, '', newUrl);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (mainContentRef.current) {
      mainContentRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSelectProduct = (product: Product | null) => {
    setSelectedProduct(product);
    if (product) {
      const newUrl = buildRouteUrl('browse', undefined, product.id);
      window.history.pushState({ view: 'browse', productId: product.id }, '', newUrl);
    } else {
      const newUrl = buildRouteUrl(currentView, activeCategoryFilter, undefined, searchQuery);
      window.history.pushState(
        { view: currentView, category: activeCategoryFilter, search: searchQuery },
        '',
        newUrl
      );
    }
  };

  const handleOpenCreateListing = () => {
    if (!isAuthenticated) {
      handleOpenAuth('login');
      return;
    }
    setEditingProduct(null);
    setIsCreateListingOpen(true);
  };

  const handleEditProduct = (prod: Product) => {
    if (!isAuthenticated) {
      handleOpenAuth('login');
      return;
    }
    setEditingProduct(prod);
    setIsCreateListingOpen(true);
  };

  const handleStartChatWithSeller = async (product: Product) => {
    if (!isAuthenticated) {
      handleOpenAuth('login');
      return;
    }
    if (user?.id === product.sellerId) {
      showToast('This is your own listing.', 'info');
      return;
    }
    try {
      const res = await chatApi.startConversation(product.id);
      if (res.success && res.data) {
        setActiveChatConversationId(res.data.id);
      }
      handleNavigate('messages');
    } catch (err: any) {
      showToast(err.message || 'Could not start conversation with seller.', 'error');
    }
  };

  const handleToggleWishlist = async (productId: string) => {
    if (!isAuthenticated) {
      handleOpenAuth('login');
      return;
    }
    try {
      const res = await productsApi.toggleWishlist(productId);
      const isSaved = res.data?.isSaved ?? res.isSaved;
      const saves = res.data?.saves ?? res.saves;
      if (isSaved === undefined) return;
      showToast(isSaved ? 'Item saved to your Wishlist!' : 'Item removed from Wishlist.', 'info');
      window.dispatchEvent(
        new CustomEvent('unimart:wishlist-updated', {
          detail: { productId, isSaved, saves },
        })
      );
      if (selectedProduct && selectedProduct.id === productId) {
        setSelectedProduct({
          ...selectedProduct,
          isSaved,
          saves: saves ?? selectedProduct.saves,
        });
      }
    } catch (err: any) {
      showToast(err.message || 'Please log in to save items.', 'error');
    }
  };

  const handleContactServiceProvider = async (providerName: string, serviceTitle: string, serviceId?: string) => {
    if (!isAuthenticated) {
      handleOpenAuth('login');
      return;
    }
    try {
      if (serviceId) {
        const res = await chatApi.startServiceConversation(
          serviceId,
          `Hi ${providerName}, I would like to inquire about "${serviceTitle}".`
        );
        if (res.success && res.data) {
          setActiveChatConversationId(res.data.id);
        }
      }
      showToast(`Opening campus direct chat with ${providerName}...`, 'info');
      handleNavigate('messages');
    } catch (err: any) {
      showToast(err.message || 'Could not start chat with service provider.', 'error');
    }
  };

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-slate-50 flex flex-col font-sans text-slate-900 antialiased selection:bg-emerald-100 selection:text-emerald-900 overflow-x-clip w-full">
      {/* Top Header */}
      <Header
        currentView={currentView}
        onNavigate={handleNavigate}
        onOpenNotifications={() => setIsNotificationsOpen((prev) => !prev)}
        unreadNotificationsCount={unreadCount}
        onOpenAuth={handleOpenAuth}
        onOpenCreateListing={handleOpenCreateListing}
        onSelectProduct={handleSelectProduct}
        searchQuery={searchQuery}
        onSearchChange={(q) => setSearchQuery(q)}
      />

      <div className="flex-1 flex max-w-7xl w-full mx-auto min-w-0 lg:overflow-hidden">
        {/* Left Sidebar */}
        <Sidebar
          currentView={currentView}
          onNavigate={handleNavigate}
          unreadMessagesCount={unreadMessagesCount}
        />

        {/* Main Content View */}
        <main ref={mainContentRef} className="flex-1 lg:h-full lg:overflow-y-auto p-3 sm:p-5 lg:p-8 min-w-0 pb-24 lg:pb-8 overscroll-contain">
          <Suspense
            fallback={
              <div className="py-16 flex items-center justify-center">
                <div className="w-8 h-8 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
              </div>
            }
          >
          {currentView === 'home' && (
            <HomeDashboard
              onNavigate={handleNavigate}
              onOpenAuth={handleOpenAuth}
              onSelectProduct={handleSelectProduct}
              onToggleWishlist={handleToggleWishlist}
            />
          )}

          {currentView === 'browse' && (
            <BrowseMarketplaceView
              selectedCategoryProp={activeCategoryFilter}
              onCategoryChange={(cat) => setActiveCategoryFilter(cat)}
              searchQueryProp={searchQuery}
              onSearchChange={(q) => setSearchQuery(q)}
              onSelectProduct={handleSelectProduct}
              onPostNewListing={handleOpenCreateListing}
            />
          )}

          {currentView === 'my-listings' && (
            <ProtectedRoute
              isAuthenticated={isAuthenticated}
              isLoading={isAuthLoading}
              onRedirectLogin={() => handleOpenAuth('login')}
            >
              <MyListingsView
                refreshKey={listingsRefreshKey}
                onOpenCreateListing={handleOpenCreateListing}
                onSelectProduct={handleSelectProduct}
                onEditProduct={handleEditProduct}
              />
            </ProtectedRoute>
          )}

          {currentView === 'messages' && (
            <ProtectedRoute
              isAuthenticated={isAuthenticated}
              isLoading={isAuthLoading}
              onRedirectLogin={() => handleOpenAuth('login')}
            >
              <MessagesChatView
                initialConversationId={activeChatConversationId}
                onViewProduct={(pid) => {
                  productsApi
                    .getById(pid)
                    .then((res) => {
                      if (res.data) handleSelectProduct(res.data);
                    })
                    .catch((err: any) => {
                      showToast(err?.message || 'Unable to load listing details.', 'error');
                    });
                }}
                onOpenMakeOffer={(p) => setProductForOffer(p)}
                onUnreadMessagesChange={setUnreadMessagesCount}
              />
            </ProtectedRoute>
          )}

          {currentView === 'saved' && (
            <ProtectedRoute
              isAuthenticated={isAuthenticated}
              isLoading={isAuthLoading}
              onRedirectLogin={() => handleOpenAuth('login')}
            >
              <SavedItemsView
                onSelectProduct={handleSelectProduct}
                onExploreMarketplace={() => handleNavigate('browse')}
              />
            </ProtectedRoute>
          )}

          {currentView === 'services' && (
            <ServicesView
              onContactProvider={handleContactServiceProvider}
              onOpenAuthModal={() => handleOpenAuth('login')}
            />
          )}

          {currentView === 'graduating-sale' && (
            <GraduatingSaleView
              onSelectProduct={handleSelectProduct}
              onOpenAuthModal={() => handleOpenAuth('login')}
            />
          )}

          {currentView === 'help' && (
            <HelpSupportView
              onOpenReportModal={() => {
                setProductForReport(null);
                setIsReportModalOpen(true);
              }}
            />
          )}

          {currentView === 'guides' && <GuidesView />}

          {currentView === 'settings' && (
            <ProtectedRoute
              isAuthenticated={isAuthenticated}
              isLoading={isAuthLoading}
              onRedirectLogin={() => handleOpenAuth('login')}
            >
              <ProfileSettingsView />
            </ProtectedRoute>
          )}

          {currentView === 'admin' && (
            <ProtectedRoute
              isAuthenticated={isAuthenticated && user?.role === 'admin'}
              isLoading={isAuthLoading}
              requiredRole="admin"
              userRole={user?.role}
              onRedirectLogin={() => handleOpenAuth('login')}
            >
              <AdminDashboard />
            </ProtectedRoute>
          )}
          </Suspense>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileNav
        currentView={currentView}
        onNavigate={handleNavigate}
        onOpenAuth={handleOpenAuth}
        onOpenCreateListing={handleOpenCreateListing}
        unreadMessagesCount={unreadMessagesCount}
      />

      {/* Modals wrapped in Suspense */}
      <Suspense fallback={null}>
        {selectedProduct && (
          <ProductDetailsModal
            product={selectedProduct}
            onClose={() => handleSelectProduct(null)}
            onMakeOffer={(p) => {
              handleSelectProduct(null);
              setProductForOffer(p);
            }}
            onStartChat={handleStartChatWithSeller}
            onToggleWishlist={handleToggleWishlist}
            onOpenReport={(p) => {
              setProductForReport(p);
              setIsReportModalOpen(true);
            }}
          />
        )}

        {productForOffer && (
          <MakeOfferModal
            product={productForOffer}
            onClose={() => setProductForOffer(null)}
            onOfferSubmitted={(conversationId) => {
              if (conversationId) {
                setActiveChatConversationId(conversationId);
              }
              handleNavigate('messages');
            }}
          />
        )}

        {isCreateListingOpen && (
          <CreateListingModal
            editingProduct={editingProduct}
            onClose={() => {
              setIsCreateListingOpen(false);
              setEditingProduct(null);
            }}
            onSuccess={() => {
              setListingsRefreshKey((k) => k + 1);
              handleNavigate('my-listings');
            }}
          />
        )}

        {isReportModalOpen && (
          <ReportProblemModal
            targetProduct={productForReport}
            onClose={() => {
              setIsReportModalOpen(false);
              setProductForReport(null);
            }}
          />
        )}
      </Suspense>

      {/* Auth Modal (Login / Register / Reset Password) */}
      <AuthModal
        isOpen={isAuthModalOpen}
        initialMode={authModalMode}
        onClose={() => {
          setIsAuthModalOpen(false);
          if (isProtectedRoute(currentView) && !isAuthenticated) {
            handleNavigate('home');
          }
        }}
      />

      {/* Notification Center Drawer */}
      <NotificationDrawer
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        onNotificationRead={(delta = -1) => setUnreadCount((c) => Math.max(0, c + delta))}
        onUpdateUnreadCount={(count) => setUnreadCount(count)}
        onNavigate={handleNavigate}
      />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <UniversityProvider>
        <AuthProvider>
          <MainLayout />
        </AuthProvider>
      </UniversityProvider>
    </ToastProvider>
  );
}
