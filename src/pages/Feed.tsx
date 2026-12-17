import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import * as Linking from 'expo-linking';
import { supabase } from '../supabaseClient';

// Earnings tracking comments:
// Shopee: Check affiliate.shopee.ph > Conversion > filter sub_id = poster_id
// Codashop: Involve Asia > Reports > sub_id = poster_id
// After conversion, give coins to poster_id user

interface WishItem {
  id: string;
  poster_id: string;
  poster_username?: string;
  original_link: string;
  affiliate_link: string;
  type: string;
  game_name?: string;
  title?: string;
  click_count: number;
  created_at: string;
  status: string;
}

export default function Feed({ navigation }: any) {
  const [wishlists, setWishlists] = useState<WishItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function fetchWishlists() {
    try {
      const { data, error } = await supabase
        .from('wishlists')
        .select('*')
        .eq('status', 'active')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setWishlists(data || []);
    } catch (err: any) {
      console.error('Error fetching wishlists:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    fetchWishlists();
  }, []);

  async function handleBuy(item: WishItem) {
    if (!item.affiliate_link) return;

    // Open link via expo-linking / Linking
    try {
      await Linking.openURL(item.affiliate_link);
    } catch (err) {
      console.error('Cannot open URL:', err);
    }

    // Increment click count on Supabase
    try {
      const newCount = (item.click_count || 0) + 1;
      await supabase
        .from('wishlists')
        .update({ click_count: newCount })
        .eq('id', item.id);

      setWishlists((prev) =>
        prev.map((w) => (w.id === item.id ? { ...w, click_count: newCount } : w))
      );
    } catch (err) {
      console.error('Error updating click count:', err);
    }
  }

  function renderItem({ item }: { item: WishItem }) {
    const isShopee = item.type === 'shopee';
    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <Text style={styles.badge}>{isShopee ? '🛍️ Shopee' : '🎮 Game Top-up'}</Text>
          <Text style={styles.posterText}>
            posted by @{item.poster_username || 'anonymous'}
          </Text>
        </View>

        <Text style={styles.title}>{item.title || 'Wishlist Item'}</Text>

        {item.game_name ? (
          <Text style={styles.gameSubtitle}>Game: {item.game_name}</Text>
        ) : null}

        <View style={styles.footerRow}>
          <Text style={styles.clicksText}>👆 {item.click_count || 0} clicks</Text>

          <TouchableOpacity
            style={styles.buyButton}
            onPress={() => handleBuy(item)}
          >
            <Text style={styles.buyButtonText}>🎁 Buy For Them</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Text style={styles.topBarTitle}>💖 Wishlist Feed</Text>
        {navigation?.navigate ? (
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => navigation.navigate('AddWish')}
          >
            <Text style={styles.addBtnText}>+ New Wish</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#EC4899" />
        </View>
      ) : (
        <FlatList
          data={wishlists}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContainer}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                fetchWishlists();
              }}
              tintColor="#EC4899"
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>No wishes posted yet.</Text>
              <Text style={styles.emptySubtext}>Be the first to post a wishlist item!</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  topBarTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#EC4899',
  },
  addBtn: {
    backgroundColor: '#EC4899',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  addBtnText: {
    color: '#FFF',
    fontWeight: 'bold',
    fontSize: 13,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContainer: {
    padding: 16,
  },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  badge: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#F472B6',
    backgroundColor: '#831843',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    overflow: 'hidden',
  },
  posterText: {
    fontSize: 12,
    color: '#94A3B8',
  },
  title: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#F8FAFC',
    marginBottom: 4,
  },
  gameSubtitle: {
    fontSize: 13,
    color: '#CBD5E1',
    marginBottom: 8,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#334155',
  },
  clicksText: {
    fontSize: 12,
    color: '#94A3B8',
  },
  buyButton: {
    backgroundColor: '#10B981',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  buyButtonText: {
    color: '#FFF',
    fontSize: 13,
    fontWeight: 'bold',
  },
  emptyContainer: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyText: {
    color: '#E2E8F0',
    fontSize: 16,
    fontWeight: 'bold',
  },
  emptySubtext: {
    color: '#64748B',
    fontSize: 13,
    marginTop: 4,
  },
});
