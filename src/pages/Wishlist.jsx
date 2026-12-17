import { useState, useEffect } from 'react'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { convertLink, getGameLink, GAME_LIST, formatGameName, SHOPEE_ID, CODASHOP_ID } from '../utils/affiliate'

const GAME_RECIPIENT_FIELDS = {
  'mobile-legends': { idLabel: 'MLBB User ID', serverLabel: 'Zone ID', serverRequired: true },
  valorant: { idLabel: 'Riot ID (name#tag)' },
  'genshin-impact': { idLabel: 'Genshin UID', serverLabel: 'Server', serverRequired: true },
  roblox: {
    idLabel: 'Roblox username (for reference)',
    note: 'Roblox gift cards are delivered as codes, not directly to a username. The buyer must share the code with you. Codashop Philippines currently limits these cards to US-region accounts.',
  },
  'free-fire': { idLabel: 'Free Fire Player ID' },
  'honkai-star-rail': { idLabel: 'Honkai: Star Rail UID', serverLabel: 'Server', serverRequired: true },
  'call-of-duty-mobile': {
    idLabel: 'COD Mobile Player ID (for reference)',
    note: 'Codashop Philippines sells CODM Garena Shell voucher codes. The buyer must share and redeem the code; this purchase does not top up the account directly.',
  },
}

const GAME_CODASHOP_SLUGS = {
  roblox: 'roblox-gift-cards',
  'free-fire': 'garena-free-fire-ph',
  'call-of-duty-mobile': 'call-of-duty-mobile-shells-voucher',
}

// Earnings tracking comments:
// Shopee: Check affiliate.shopee.ph > Conversion > filter sub_id = poster_id
// Codashop: Involve Asia > Reports > sub_id = poster_id
// After conversion, give coins to poster_id user

export default function Wishlist() {
  const { user, profile } = useAuth()
  const [wishlists, setWishlists] = useState([])
  const [loading, setLoading] = useState(true)
  const [showAddModal, setShowAddModal] = useState(false)

  // Add wish form state
  const [type, setType] = useState('shopee') // 'shopee' or 'game'
  const [shopeeLink, setShopeeLink] = useState('')
  const [saveGiftDelivery, setSaveGiftDelivery] = useState(false)
  const [recipientName, setRecipientName] = useState('')
  const [recipientPhone, setRecipientPhone] = useState('')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [selectedGame, setSelectedGame] = useState(GAME_LIST[0])
  const [recipientId, setRecipientId] = useState('')
  const [recipientServer, setRecipientServer] = useState('')
  const [amount, setAmount] = useState('')
  const [title, setTitle] = useState('')
  const [posting, setPosting] = useState(false)
  const [previewLink, setPreviewLink] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [giftItem, setGiftItem] = useState(null)
  const [giftDetails, setGiftDetails] = useState(null)
  const [giftLoading, setGiftLoading] = useState(false)
  const [giftError, setGiftError] = useState('')

  const posterId = user?.id || `guest_${Math.random().toString(36).substring(2, 9)}`

  async function fetchWishlists() {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('wishlists')
        .select('*')
        .eq('status', 'active')
        .order('created_at', { ascending: false })

      if (error) throw error
      setWishlists(data || [])
    } catch (err) {
      console.error('Error fetching wishlists:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchWishlists()
  }, [])

  // Live preview conversion update
  useEffect(() => {
    if (!posterId) return
    setErrorMsg('')
    try {
      if (type === 'shopee') {
        if (shopeeLink.trim().toLowerCase().includes('shopee.ph')) {
          setPreviewLink(convertLink(shopeeLink, posterId))
        } else {
          setPreviewLink('')
        }
      } else {
        setPreviewLink(getGameLink(selectedGame, posterId))
      }
    } catch (err) {
      setPreviewLink('')
    }
  }, [type, shopeeLink, selectedGame, posterId])

  async function handleBuy(item) {
    if (!item.affiliate_link) return

    if (item.type === 'shopee' && item.has_gift_delivery) {
      setGiftItem(item)
      setGiftDetails(null)
      setGiftError('')
      setGiftLoading(true)
      try {
        const { data, error } = await supabase.rpc('get_wishlist_delivery_details', {
          p_wishlist_id: item.id,
        })
        if (error) throw error
        setGiftDetails(data?.[0] || data || null)
      } catch (err) {
        setGiftError(err.message || 'Could not load private delivery details.')
      } finally {
        setGiftLoading(false)
      }
      return
    }

    // Open affiliate link in new tab
    window.open(item.affiliate_link, '_blank', 'noopener,noreferrer')

    // Increment click count
    try {
      const newCount = (item.click_count || 0) + 1
      await supabase
        .from('wishlists')
        .update({ click_count: newCount })
        .eq('id', item.id)

      setWishlists((prev) =>
        prev.map((w) => (w.id === item.id ? { ...w, click_count: newCount } : w))
      )
    } catch (err) {
      console.error('Failed to increment click count:', err)
    }
  }

  async function openShopeeForGift() {
    if (!giftItem || !giftDetails) return
    window.open(giftItem.affiliate_link, '_blank', 'noopener,noreferrer')
    const deliveryText = [
      `Recipient: ${giftDetails.recipient_name}`,
      `Phone: ${giftDetails.recipient_phone}`,
      `Address: ${giftDetails.delivery_address}`,
    ].join('\n')
    try {
      await navigator.clipboard.writeText(deliveryText)
    } catch (err) {
      console.warn('Could not copy delivery details:', err)
    }
    setGiftItem(null)
    setGiftDetails(null)
  }

  async function removeGiftDelivery(item) {
    const { error: detailsError } = await supabase
      .from('wishlist_delivery_details')
      .delete()
      .eq('wishlist_id', item.id)
    if (detailsError) {
      console.error('Could not remove gift delivery details:', detailsError)
      return
    }
    const { error: wishError } = await supabase
      .from('wishlists')
      .update({ has_gift_delivery: false })
      .eq('id', item.id)
    if (wishError) console.error('Could not disable gift delivery:', wishError)
    setWishlists((prev) => prev.map((wish) => wish.id === item.id ? { ...wish, has_gift_delivery: false } : wish))
  }

  async function handlePostWish(e) {
    e.preventDefault()
    setErrorMsg('')

    let finalTitle = title.trim()
    let originalLink = ''
    let affiliateLink = ''
    let gameName = ''

    if (type === 'shopee') {
      if (!shopeeLink.trim().toLowerCase().includes('shopee.ph')) {
        setErrorMsg('Please enter a valid shopee.ph link')
        return
      }
      try {
        affiliateLink = convertLink(shopeeLink, posterId)
        originalLink = shopeeLink.trim()
        if (!finalTitle) finalTitle = 'Shopee Wish Item'
      } catch (err) {
        setErrorMsg(err.message || 'Invalid link')
        return
      }
    } else {
      const matchedGame = GAME_LIST.find((game) => game === selectedGame)
      gameName = matchedGame ? formatGameName(matchedGame) : selectedGame
      const codashopSlug = GAME_CODASHOP_SLUGS[selectedGame] || selectedGame
      originalLink = `https://www.codashop.com/en-ph/${codashopSlug}`
      affiliateLink = getGameLink(selectedGame, posterId)
      if (!finalTitle) {
        finalTitle = amount.trim() ? `${gameName} (${amount.trim()})` : `${gameName} Top-up`
      }
    }

    setPosting(true)
    try {
      const wishlistInsert = {
        poster_id: posterId,
        poster_username: profile?.username || user?.email?.split('@')[0] || 'anonymous',
        original_link: originalLink,
        affiliate_link: affiliateLink,
        type,
        game_name: type === 'game' ? gameName : null,
        title: finalTitle,
        status: 'active',
        click_count: 0,
      }

      // Shopee posts do not need game-recipient columns, so they remain usable
      // even before the optional wishlist game-details migration is applied.
      if (type === 'game') {
        wishlistInsert.recipient_id = recipientId.trim()
        wishlistInsert.recipient_server = recipientServer.trim() || null
      }
      if (type === 'shopee' && saveGiftDelivery) wishlistInsert.has_gift_delivery = true

      const { data: createdWish, error } = await supabase
        .from('wishlists')
        .insert(wishlistInsert)
        .select('id')
        .single()

      if (error) throw error

      if (type === 'shopee' && saveGiftDelivery) {
        const { error: detailsError } = await supabase.from('wishlist_delivery_details').insert({
          wishlist_id: createdWish.id,
          owner_id: user.id,
          recipient_name: recipientName.trim(),
          recipient_phone: recipientPhone.trim(),
          delivery_address: deliveryAddress.trim(),
        })
        if (detailsError) {
          await supabase.from('wishlists').update({ status: 'draft' }).eq('id', createdWish.id)
          throw detailsError
        }
      }

      setShowAddModal(false)
      setShopeeLink('')
      setSaveGiftDelivery(false)
      setRecipientName('')
      setRecipientPhone('')
      setDeliveryAddress('')
      setTitle('')
      setAmount('')
      setRecipientId('')
      setRecipientServer('')
      fetchWishlists()
    } catch (err) {
      const giftSchemaMissing = /PGRST204|PGRST205|42P01/.test(err.code || '')
        && /recipient_id|recipient_server|has_gift_delivery|wishlist_delivery_details|get_wishlist_delivery_details/i.test(err.message || '')
      setErrorMsg(giftSchemaMissing
        ? 'Wishlist database setup is incomplete. Run the wishlist migrations in supabase/migrations in your Supabase SQL Editor, then try again.'
        : err.message || 'Failed to post wish')
    } finally {
      setPosting(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      {/* Top Banner */}
      <div className="bg-card rounded-2xl p-6 border border-line shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-ink flex items-center gap-2">
            <span>🎁</span> Wishlist Feed
          </h1>
          <p className="text-sm text-muted mt-1">
            Post your Shopee wishlist or game top-up requests for admirers to send you!
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="bg-brand hover:bg-brand/90 text-white font-semibold px-5 py-2.5 rounded-xl shadow transition"
        >
          + Add Wish
        </button>
      </div>

      {/* Feed list */}
      {loading ? (
        <div className="text-center py-12 text-muted">Loading wishes...</div>
      ) : wishlists.length === 0 ? (
        <div className="bg-card rounded-2xl p-8 text-center border border-line">
          <p className="text-lg font-semibold text-ink">No wishes posted yet</p>
          <p className="text-sm text-muted mt-1">Be the first to add an item to your wishlist!</p>
          <button
            onClick={() => setShowAddModal(true)}
            className="mt-4 bg-brand text-white font-medium px-4 py-2 rounded-xl"
          >
            Create a Wish
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {wishlists.map((item) => (
            <div
              key={item.id}
              className="bg-card rounded-2xl p-5 border border-line flex flex-col justify-between shadow-sm hover:border-brand/50 transition"
            >
              <div>
                <div className="flex items-center justify-between text-xs mb-3">
                  <span className="bg-brand/10 text-brand px-2.5 py-1 rounded-full font-semibold">
                    {item.type === 'shopee' ? '🛍️ Shopee' : '🎮 Game Top-up'}
                  </span>
                  <span className="text-muted">by @{item.poster_username || 'anonymous'}</span>
                </div>
                <h3 className="font-bold text-ink text-base line-clamp-2">{item.title}</h3>
                {item.game_name && (
                  <p className="text-xs text-muted mt-1">Game: {item.game_name}</p>
                )}
                {item.type === 'shopee' && !item.has_gift_delivery && (
                  <p className="mt-3 rounded-xl bg-brand/5 border border-brand/15 p-3 text-xs text-muted">
                    Want to ship this to them? Ask for their delivery details privately, then enter them at Shopee checkout. Don’t post addresses or phone numbers here.
                  </p>
                )}
                {item.type === 'shopee' && item.has_gift_delivery && (
                  <p className="mt-2 text-[11px] text-emerald-600 dark:text-emerald-300">Gift delivery is enabled. Signed-in buyers can reveal the recipient details to enter at Shopee checkout.</p>
                )}
                {item.type === 'game' && (item.recipient_id || item.mlbb_user_id) && (
                  <div className="mt-3 rounded-xl bg-brand/5 border border-brand/15 p-3 text-xs text-ink">
                    <p className="font-semibold mb-1">Recipient details</p>
                    <p>{GAME_RECIPIENT_FIELDS[GAME_LIST.find((game) => formatGameName(game) === item.game_name)]?.idLabel || 'Player ID'}: <span className="font-mono break-all">{item.recipient_id || item.mlbb_user_id}</span></p>
                    {(item.recipient_server || item.mlbb_zone_id) && <p>{GAME_RECIPIENT_FIELDS[GAME_LIST.find((game) => formatGameName(game) === item.game_name)]?.serverLabel || 'Server / Zone'}: <span className="font-mono">{item.recipient_server || item.mlbb_zone_id}</span></p>}
                    <p className="text-muted mt-1">Double-check these details on the top-up page before paying.</p>
                  </div>
                )}
                {item.type === 'game' && GAME_RECIPIENT_FIELDS[GAME_LIST.find((game) => formatGameName(game) === item.game_name)]?.note && (
                  <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-300">{GAME_RECIPIENT_FIELDS[GAME_LIST.find((game) => formatGameName(game) === item.game_name)]?.note}</p>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-line flex items-center justify-between">
                <span className="text-xs text-muted font-medium">
                  👆 {item.click_count || 0} clicks
                </span>
                <button
                  onClick={() => handleBuy(item)}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold px-4 py-2 rounded-xl transition flex items-center gap-1.5"
                >
                  <span>🎁</span> Buy For Them
                </button>
              </div>
              {item.has_gift_delivery && item.poster_id === user?.id && (
                <button onClick={() => removeGiftDelivery(item)} className="mt-2 self-end text-[11px] text-muted hover:text-rose-500">
                  Remove saved delivery details
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Add Wish Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-md rounded-2xl p-6 border border-line shadow-xl space-y-4 relative">
            <button
              onClick={() => setShowAddModal(false)}
              className="absolute top-4 right-4 text-muted hover:text-ink text-lg font-bold"
            >
              ✕
            </button>

            <h2 className="text-xl font-bold text-ink">✨ Add a Wish</h2>

            {errorMsg && (
              <div className="bg-rose-500/10 text-rose-500 text-xs p-3 rounded-xl border border-rose-500/20">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handlePostWish} className="space-y-4">
              {/* Type Picker */}
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">
                  Wishlist Type
                </label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  className="w-full bg-surface border border-line rounded-xl p-2.5 text-sm text-ink focus:outline-none focus:border-brand"
                >
                  <option value="shopee">Shopee Product</option>
                  <option value="game">Game Top-up (Codashop)</option>
                </select>
              </div>

              {/* Title input */}
              <div>
                <label className="block text-xs font-semibold text-muted mb-1">
                  Title / Item Name
                </label>
                <input
                  type="text"
                  placeholder="e.g. Cute Plushie, 100 Diamonds"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full bg-surface border border-line rounded-xl p-2.5 text-sm text-ink focus:outline-none focus:border-brand"
                />
              </div>

              {/* Conditional Inputs */}
              {type === 'shopee' ? (
                <div>
                  <label className="block text-xs font-semibold text-muted mb-1">
                    Shopee Link
                  </label>
                  <input
                    type="url"
                    placeholder="https://shopee.ph/product-link"
                    value={shopeeLink}
                    onChange={(e) => setShopeeLink(e.target.value)}
                    className="w-full bg-surface border border-line rounded-xl p-2.5 text-sm text-ink focus:outline-none focus:border-brand"
                  />
                  <p className="text-[11px] text-muted mt-1">Paste any shopee.ph product link.</p>
                  <label className="mt-3 flex items-start gap-2 rounded-xl border border-line bg-surface p-3 text-xs text-muted">
                    <input type="checkbox" checked={saveGiftDelivery} onChange={(e) => setSaveGiftDelivery(e.target.checked)} className="mt-0.5 accent-brand" />
                    <span>Enable gift delivery. I have permission to share these details, and agree that signed-in users who request them to buy this wish can view them.</span>
                  </label>
                  {saveGiftDelivery && (
                    <div className="mt-3 space-y-3 rounded-xl border border-line p-3">
                      <p className="text-xs font-semibold text-ink">Private delivery details</p>
                      <input type="text" required autoComplete="name" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Recipient name" className="w-full bg-surface border border-line rounded-xl p-2.5 text-sm text-ink focus:outline-none focus:border-brand" />
                      <input type="tel" required autoComplete="tel" value={recipientPhone} onChange={(e) => setRecipientPhone(e.target.value)} placeholder="Recipient phone number" className="w-full bg-surface border border-line rounded-xl p-2.5 text-sm text-ink focus:outline-none focus:border-brand" />
                      <textarea required autoComplete="street-address" value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder="Complete delivery address" rows={3} className="w-full bg-surface border border-line rounded-xl p-2.5 text-sm text-ink focus:outline-none focus:border-brand" />
                      <p className="text-[11px] text-muted">Only enable this with the recipient’s permission. These details are not shown on public wish cards, but signed-in buyers can reveal them for this wish.</p>
                    </div>
                  )}
                  <p className="text-[11px] text-muted mt-2">Buyers can enter the recipient’s delivery details at Shopee checkout. Keep addresses and phone numbers private; never add them to this public wish.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-muted mb-1">
                      Select Game
                    </label>
                    <select
                      value={selectedGame}
                      onChange={(e) => {
                        setSelectedGame(e.target.value)
                        setRecipientId('')
                        setRecipientServer('')
                      }}
                      className="w-full bg-surface border border-line rounded-xl p-2.5 text-sm text-ink focus:outline-none focus:border-brand"
                    >
                      {GAME_LIST.map((game) => (
                        <option key={game} value={game}>
                          {formatGameName(game)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {GAME_RECIPIENT_FIELDS[selectedGame] && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-muted mb-1" htmlFor="game-recipient-id">{GAME_RECIPIENT_FIELDS[selectedGame].idLabel}</label>
                        <input
                          id="game-recipient-id"
                          type="text"
                          autoComplete="off"
                          required
                          value={recipientId}
                          onChange={(e) => setRecipientId(e.target.value)}
                          placeholder="Enter the recipient details"
                          className="w-full bg-surface border border-line rounded-xl p-2.5 text-sm text-ink focus:outline-none focus:border-brand"
                        />
                      </div>
                      {GAME_RECIPIENT_FIELDS[selectedGame].serverLabel && <div>
                        <label className="block text-xs font-semibold text-muted mb-1" htmlFor="game-recipient-server">{GAME_RECIPIENT_FIELDS[selectedGame].serverLabel}</label>
                        <input
                          id="game-recipient-server"
                          type="text"
                          autoComplete="off"
                          required={GAME_RECIPIENT_FIELDS[selectedGame].serverRequired}
                          value={recipientServer}
                          onChange={(e) => setRecipientServer(e.target.value)}
                          placeholder="Enter the server or zone"
                          className="w-full bg-surface border border-line rounded-xl p-2.5 text-sm text-ink focus:outline-none focus:border-brand"
                        />
                      </div>}
                      <p className="col-span-2 text-[11px] text-muted">Only enter game account IDs. Never share your password.</p>
                      {GAME_RECIPIENT_FIELDS[selectedGame].note && <p className="col-span-2 text-[11px] text-amber-600 dark:text-amber-300">{GAME_RECIPIENT_FIELDS[selectedGame].note}</p>}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-muted mb-1">
                      Top-Up Amount / Detail
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 100 dias, Genesis Crystals"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="w-full bg-surface border border-line rounded-xl p-2.5 text-sm text-ink focus:outline-none focus:border-brand"
                    />
                  </div>
                </div>
              )}

              {/* Preview */}
              {previewLink && (
                <div className="bg-brand/5 border border-brand/20 p-3 rounded-xl space-y-1">
                  <p className="text-[11px] font-bold text-brand">🔗 Converted Affiliate Link:</p>
                  <p className="text-[10px] text-muted break-all">{previewLink}</p>
                </div>
              )}

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-muted hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={posting}
                  className="bg-brand hover:bg-brand/90 text-white px-5 py-2 rounded-xl text-xs font-bold shadow disabled:opacity-50"
                >
                  {posting ? 'Posting...' : 'Post Wish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {giftItem && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-card w-full max-w-md rounded-2xl p-6 border border-line shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-ink">Gift delivery details</h2>
                <p className="text-xs text-muted mt-1">Shared privately for this purchase.</p>
              </div>
              <button onClick={() => setGiftItem(null)} className="text-muted hover:text-ink" aria-label="Close delivery details">✕</button>
            </div>
            {giftLoading ? (
              <p className="text-sm text-muted">Loading recipient details…</p>
            ) : giftError ? (
              <p className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs text-rose-500">{giftError}</p>
            ) : giftDetails ? (
              <>
                <div className="rounded-xl bg-surface border border-line p-4 text-sm text-ink space-y-1">
                  <p><span className="text-muted">Recipient:</span> {giftDetails.recipient_name}</p>
                  <p><span className="text-muted">Phone:</span> {giftDetails.recipient_phone}</p>
                  <p className="whitespace-pre-wrap"><span className="text-muted">Address:</span> {giftDetails.delivery_address}</p>
                </div>
                <p className="text-[11px] text-muted">We’ll copy these details. Paste them into the delivery address at Shopee checkout and verify them before paying.</p>
                <button onClick={openShopeeForGift} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold px-4 py-3 rounded-xl transition">
                  Copy details &amp; open Shopee
                </button>
              </>
            ) : (
              <p className="text-sm text-muted">No delivery details are available for this wish.</p>
            )}
            <button onClick={() => setGiftItem(null)} className="w-full px-4 py-2 rounded-xl text-xs font-semibold text-muted hover:text-ink">Close</button>
          </div>
        </div>
      )}
    </div>
  )
}
