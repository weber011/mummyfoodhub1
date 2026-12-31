import React, { useEffect } from 'react';
import { ActivityIndicator, BackHandler, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppStateProvider, useAppState } from './src/context/AppStateContext';
import { BottomNav } from './src/components/BottomNav';
import { IncomingOrderModal } from './src/components/IncomingOrderModal';
import { LoginScreen } from './src/screens/LoginScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { OrdersScreen } from './src/screens/OrdersScreen';
import { OrderDetailScreen } from './src/screens/OrderDetailScreen';
import { SubscriptionsScreen } from './src/screens/SubscriptionsScreen';
import { ReportsScreen } from './src/screens/ReportsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { COLORS } from './src/theme/theme';

function MainShell() {
  const {
    isHydrated,
    isAuthenticated,
    activeTab,
    setActiveTab,
    selectedOrderId,
    openOrderDetails,
    closeOrderDetails,
    orderCounts,
    activePopupOrder,
    dismissPopupOrder,
    acceptOrder,
    handleHardwareBack,
  } = useAppState();

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', handleHardwareBack);
    return () => sub.remove();
  }, [handleHardwareBack]);

  if (!isHydrated) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={COLORS.accent} />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  const renderBody = () => {
    if (selectedOrderId) {
      return (
        <OrderDetailScreen orderId={selectedOrderId} onBack={closeOrderDetails} />
      );
    }
    if (activeTab === 'home') return <HomeScreen />;
    if (activeTab === 'orders') return <OrdersScreen />;
    if (activeTab === 'subscriptions') return <SubscriptionsScreen />;
    if (activeTab === 'reports') return <ReportsScreen />;
    return <SettingsScreen />;
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.body}>{renderBody()}</View>
      {!selectedOrderId && (
        <BottomNav
          activeTab={activeTab}
          onSelect={(tab) => {
            closeOrderDetails();
            setActiveTab(tab);
          }}
          newOrdersCount={orderCounts.newCount}
        />
      )}
      <IncomingOrderModal
        order={activePopupOrder}
        onAcceptNow={acceptOrder}
        onOpenOrder={(id) => {
          dismissPopupOrder();
          openOrderDetails(id);
        }}
        onDismiss={dismissPopupOrder}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppStateProvider>
        <MainShell />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.bg },
  body: { flex: 1 },
  loader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
  },
});
