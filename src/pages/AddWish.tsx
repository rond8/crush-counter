import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { supabase } from '../supabaseClient';
import { convertLink, getGameLink, GAME_LIST, formatGameName } from '../utils/affiliate';

export default function AddWish({ navigation }: any) {
  const [type, setType] = useState<'shopee' | 'game'>('shopee');
  const [shopeeLink, setShopeeLink] = useState('');
  const [selectedGame, setSelectedGame] = useState<string>(GAME_LIST[0]);
  const [amount, setAmount] = useState('');
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [previewLink, setPreviewLink] = useState('');
  const [posterId, setPosterId] = useState<string>('');
  const [posterUsername, setPosterUsername] = useState<string>('');

  useEffect(() => {
    async function loadUser() {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setPosterId(user.id);
        const { data: profile } = await supabase
          .from('profiles')
          .select('username')
          .eq('id', user.id)
          .single();
        if (profile?.username) {
          setPosterUsername(profile.username);
        }
      } else {
        const guestId = `guest_${Math.random().toString(36).substring(2, 9)}`;
        setPosterId(guestId);
      }
    }
    loadUser();
  }, []);

  useEffect(() => {
    if (!posterId) return;
    try {
      if (type === 'shopee') {
        if (shopeeLink.trim().toLowerCase().includes('shopee.ph')) {
          const converted = convertLink(shopeeLink, posterId);
          setPreviewLink(converted);
        } else {
          setPreviewLink('');
        }
      } else {
        const converted = getGameLink(selectedGame, posterId);
        setPreviewLink(converted);
      }
    } catch {
      setPreviewLink('');
    }
  }, [type, shopeeLink, selectedGame, posterId]);

  async function handlePostWish() {
    const { data: { user } } = await supabase.auth.getUser();
    const currentPosterId = user?.id || posterId;

    if (!currentPosterId) {
      Alert.alert('Error', 'User identification unavailable');
      return;
    }

    let finalTitle = title.trim();
    let originalLink = '';
    let affiliateLink = '';
    let gameName = '';

    if (type === 'shopee') {
      if (!shopeeLink.trim().toLowerCase().includes('shopee.ph')) {
        Alert.alert('Invalid Link', 'Please paste a valid shopee.ph link.');
        return;
      }
      try {
        affiliateLink = convertLink(shopeeLink, currentPosterId);
        originalLink = shopeeLink.trim();
        if (!finalTitle) {
          finalTitle = 'Shopee Wish Item';
        }
      } catch (e: any) {
        Alert.alert('Error', e.message || 'Invalid link formatting');
        return;
      }
    } else {
      gameName = formatGameName(selectedGame);
      originalLink = `https://www.codashop.com/en-ph/${selectedGame}`;
      affiliateLink = getGameLink(selectedGame, currentPosterId);
      if (!finalTitle) {
        finalTitle = amount.trim() ? `${gameName} (${amount.trim()})` : `${gameName} Top-up`;
      }
    }

    setLoading(true);
    try {
      const { error } = await supabase.from('wishlists').insert({
        poster_id: currentPosterId,
        poster_username: posterUsername || null,
        original_link: originalLink,
        affiliate_link: affiliateLink,
        type: type,
        game_name: type === 'game' ? gameName : null,
        title: finalTitle,
        click_count: 0,
        status: 'active',
      });

      if (error) throw error;

      Alert.alert('Success!', 'Your wish has been posted!');
      if (navigation?.goBack) {
        navigation.goBack();
      }
    } catch (err: any) {
      Alert.alert('Post Failed', err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.header}>✨ Make a Wish</Text>
      <Text style={styles.subHeader}>Post items or game top-ups for your admirers to buy</Text>

      {/* Wishlist Type Picker */}
      <Text style={styles.label}>Wishlist Type</Text>
      <View style={styles.pickerWrapper}>
        <Picker
          selectedValue={type}
          onValueChange={(itemValue) => setType(itemValue)}
          style={styles.picker}
        >
          <Picker.Item label="Shopee Product" value="shopee" />
          <Picker.Item label="Game Top-up" value="game" />
        </Picker>
      </View>

      {/* Wish Title Input */}
      <Text style={styles.label}>Wish Title / Item Name</Text>
      <TextInput
        style={styles.input}
        placeholder="e.g. Cute Plushie, MLBB 100 Diamonds"
        placeholderTextColor="#9CA3AF"
        value={title}
        onChangeText={setTitle}
      />

      {/* Conditional Inputs */}
      {type === 'shopee' ? (
        <View style={styles.section}>
          <Text style={styles.label}>Shopee Link</Text>
          <TextInput
            style={styles.input}
            placeholder="Paste shopee.ph link"
            placeholderTextColor="#9CA3AF"
            value={shopeeLink}
            onChangeText={setShopeeLink}
            autoCapitalize="none"
          />
        </View>
      ) : (
        <View style={styles.section}>
          <Text style={styles.label}>Select Game</Text>
          <View style={styles.pickerWrapper}>
            <Picker
              selectedValue={selectedGame}
              onValueChange={(itemValue) => setSelectedGame(itemValue)}
              style={styles.picker}
            >
              {GAME_LIST.map((slug) => (
                <Picker.Item key={slug} label={formatGameName(slug)} value={slug} />
              ))}
            </Picker>
          </View>

          <Text style={styles.label}>Amount / Item (e.g. 100 dias)</Text>
          <TextInput
            style={styles.input}
            placeholder="e.g. 100 dias, Genesis Crystals"
            placeholderTextColor="#9CA3AF"
            value={amount}
            onChangeText={setAmount}
          />
        </View>
      )}

      {/* Affiliate Link Preview */}
      {previewLink ? (
        <View style={styles.previewBox}>
          <Text style={styles.previewTitle}>🔗 Affiliate Link Preview:</Text>
          <Text style={styles.previewText} numberOfLines={2}>
            {previewLink}
          </Text>
        </View>
      ) : null}

      {/* Post Button */}
      <TouchableOpacity
        style={styles.button}
        onPress={handlePostWish}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#FFF" />
        ) : (
          <Text style={styles.buttonText}>Post Wish</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    backgroundColor: '#0F172A',
    flexGrow: 1,
  },
  header: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#EC4899',
    textAlign: 'center',
    marginTop: 10,
  },
  subHeader: {
    fontSize: 14,
    color: '#94A3B8',
    textAlign: 'center',
    marginBottom: 20,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#E2E8F0',
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#1E293B',
    color: '#FFF',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  pickerWrapper: {
    backgroundColor: '#1E293B',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    overflow: 'hidden',
  },
  picker: {
    color: '#FFF',
    backgroundColor: 'transparent',
  },
  section: {
    marginTop: 8,
  },
  previewBox: {
    marginTop: 16,
    padding: 12,
    backgroundColor: '#1E1B4B',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#6366F1',
  },
  previewTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#A5B4FC',
    marginBottom: 4,
  },
  previewText: {
    fontSize: 11,
    color: '#CBD5E1',
  },
  button: {
    backgroundColor: '#EC4899',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 24,
  },
  buttonText: {
    color: '#FFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
});
