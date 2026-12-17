import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import {
  getMyInventory,
  sellInventoryItem,
  useFire,
  useLighter,
  useSword,
  useStar,
  useShield,
  useArrow,
  useMagnet,
  useClover,
  useMirror,
  useSpear,
  usePetTreat,
  usePetToy,
  usePetMedicine,
  useMysteryBox,
} from '../lib/game'
import { ITEMS } from '../lib/items'
import UsernameSearchInput from '../components/UsernameSearchInput'
import ItemAnimationOverlay from '../components/ItemAnimationOverlay'
import PunchOverlay from '../components/PunchOverlay'
import './Inventory.css'

const TABS = [
  { key: 'all', label: 'All', icon: '✦' },
  { key: 'offensive', label: 'Offense', icon: '⚔️', types: ['arrow', 'magnet', 'spear', 'punching_gloves'] },
  { key: 'defensive', label: 'Defense', icon: '🛡️', types: ['shield', 'mirror', 'shield_gold'] },
  { key: 'consumables', label: 'Boosts', icon: '✨', types: ['fire', 'star', 'sword', 'clover'] },
  { key: 'gifts', label: 'Gifts', icon: '🎁', types: ['lighter', 'handshake', 'rose', 'chocolate', 'crown'] },
  { key: 'petcare', label: 'Pet care', icon: '🐾', types: ['pettreat', 'pettoy', 'petmedicine'] },
  { key: 'special', label: 'Special', icon: '💎', types: ['mysterybox'] },
]

const RARITY_ORDER = {
  fire: 2,
  sword: 3,
  star: 5,
  arrow: 2,
  shield: 3,
  magnet: 4,
  clover: 1,
  mirror: 4,
  spear: 5,
  lighter: 2,
  punching_gloves: 4,
  pettreat: 1,
  pettoy: 1,
  petmedicine: 3,
  handshake: 3,
  rose: 2,
  chocolate: 2,
  crown: 5,
  mysterybox: 4,
  shield_gold: 5,
}

const RARITY_META = {
  1: { label: 'Common', color: '#9AA6B8' },
  2: { label: 'Rare', color: '#5AA9FF' },
  3: { label: 'Epic', color: '#B57BFF' },
  4: { label: 'Legendary', color: '#F5B84C' },
  5: { label: 'Mythic', color: '#FF5C7A' },
}

// Keep these payouts in sync with sell_inventory_item() in
// supabase/migrations/20261021_sell_inventory_items.sql.
const SELL_PRICE_BY_RARITY = {
  1: 2,
  2: 3,
  3: 5,
  4: 8,
  5: 12,
}

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest received' },
  { value: 'rarity', label: 'Rarity' },
  { value: 'quantity', label: 'Quantity' },
]

// Short, MLBB-style stat lines for the item detail panel.
const ITEM_STATS = {
  fire: { effect: '+5 Fame', usage: 'Self' },
  lighter: { effect: '+5 Fame', usage: 'Gift' },
  sword: { effect: 'Priority messages', usage: '24 hours' },
  star: { effect: '+10 Fame', usage: 'Self' },
  arrow: { effect: '-5 Fame', usage: 'Target' },
  shield: { effect: 'Arrow block', usage: '24 hours' },
  magnet: { effect: '-3 Fame steal', usage: 'Target' },
  clover: { effect: '+10 Coins', usage: 'Instant' },
  mirror: { effect: 'Arrow reflect', usage: '24 hours' },
  spear: { effect: '-8 Fame', usage: 'Pierce' },
  handshake: { effect: '+3 Fame each', usage: 'Crush' },
  punching_gloves: { effect: 'Punch session', usage: '10 seconds' },
  pettreat: { effect: 'Hunger refill', usage: 'Pet' },
  pettoy: { effect: '+Happiness', usage: 'Pet' },
  petmedicine: { effect: 'Heal + cure', usage: 'Pet' },
  rose: { effect: 'Gift', usage: 'Love' },
  chocolate: { effect: 'Gift', usage: 'Sweet' },
  crown: { effect: 'Gift', usage: 'Legend' },
  mysterybox: { effect: 'Random reward', usage: 'Open' },
  shield_gold: { effect: 'Arrow block', usage: '7 days' },
}

const FALLBACK_ICONS = {
  fire: '🔥',
  lighter: '🕯️',
  sword: '⚔️',
  star: '⭐',
  arrow: '🏹',
  shield: '🛡️',
  magnet: '🧲',
  clover: '🍀',
  mirror: '🪞',
  spear: '🗡️',
  handshake: '🤝',
  punching_gloves: '🥊',
  pettreat: '🍖',
  pettoy: '🎾',
  petmedicine: '💊',
  rose: '🌹',
  chocolate: '🍫',
  crown: '👑',
  mysterybox: '📦',
  shield_gold: '🛡️',
}

// Items that fire instantly against the caller's own account
const SELF_USE_HANDLERS = {
  fire: { fn: useFire, message: () => '🔥 Fame +5!' },
  star: { fn: useStar, message: () => '🌟 Fame +10!' },
  shield: { fn: useShield, message: () => '🛡️ Shielded from Arrows for the next 24h.' },
  clover: { fn: useClover, message: () => '🍀 +10 coins!' },
  mirror: { fn: useMirror, message: () => '🪞 Reflecting Arrows for the next 24h.' },
  sword: { fn: useSword, message: () => '⚔️ Your messages to your crush are priority for the next 24h.' },
  pettreat: { fn: usePetTreat, message: () => "🍖 Your pet's hunger is refilled!" },
  pettoy: { fn: usePetToy, message: () => '🎾 Your pet is delighted!' },
  petmedicine: { fn: usePetMedicine, message: () => '💊 Your pet is healed!' },
  mysterybox: {
    fn: useMysteryBox,
    message: (res) =>
      res?.won_coins > 0
        ? `📦 You won ${res.won_coins} coins!`
        : `📦 You won ${res?.won_item_type ? `a ${res.won_item_type}` : 'a mystery prize'}!`,
  },
}

// Items that need a target username
const TARGETED_USE_HANDLERS = {
  lighter: { fn: useLighter, message: (u) => `🕯️ Gifted +5 fame to @${u}.`, cta: 'Gift' },
  arrow: { fn: useArrow, message: (u) => `🏹 -5 fame to @${u}.`, cta: 'Attack' },
  magnet: { fn: useMagnet, message: (u) => `🧲 Stole 3 fame from @${u}.`, cta: 'Steal' },
  spear: { fn: useSpear, message: (u) => `🗡️ Pierced @${u} for -8 fame.`, cta: 'Attack' },
  punching_gloves: {
    // Not fired through fn: the shared PunchOverlay consumes the item and
    // runs the full tap-to-punch session once a target is chosen.
    message: (u) => `🥊 Started a 10-second punch session on @${u}. Tap the screen to punch!`,
    cta: 'Punch',
  },
}

function rarityOf(type) {
  return RARITY_ORDER[type] ?? 1
}

function withAlpha(hex, alpha) {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function groupByType(items) {
  const groups = {}
  for (const item of items) {
    if (!ITEMS[item.item_type]) continue
    if (!groups[item.item_type]) groups[item.item_type] = []
    groups[item.item_type].push(item)
  }
  return groups
}

function ItemIcon({ type, className = '' }) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [type])

  const config = ITEMS[type]
  if (!config?.icon || failed) {
    return (
      <span className={`inv-fallback ${className}`} aria-hidden="true">
        {FALLBACK_ICONS[type] || '📦'}
      </span>
    )
  }

  return (
    <img
      src={config.icon}
      alt=""
      className={className}
      loading="lazy"
      draggable="false"
      onError={() => setFailed(true)}
    />
  )
}

export default function Inventory() {
  const { profile, refreshProfile } = useAuth()

  const [groups, setGroups] = useState({})
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('all')
  const [sortMode, setSortMode] = useState('newest')
  const [search, setSearch] = useState('')

  const [selectedType, setSelectedType] = useState(null)
  const [sheetOpen, setSheetOpen] = useState(false)

  const [sortOpen, setSortOpen] = useState(false)
  const sortRef = useRef(null)

  const [giftTarget, setGiftTarget] = useState('')
  const [actingType, setActingType] = useState(null)

  const [sellConfirm, setSellConfirm] = useState(null)
  const [selling, setSelling] = useState(false)

  // Item Animation overlay state
  const [activeAnim, setActiveAnim] = useState(null)

  // Live punch session (shared PunchOverlay) — { itemId, targetUsername }
  const [punchUse, setPunchUse] = useState(null)

  const [dialogNotice, setDialogNotice] = useState({ isOpen: false, type: 'success', message: '' })
  const closeDialog = () => setDialogNotice((prev) => ({ ...prev, isOpen: false }))
  const showSuccess = (msg, title = 'Item used') => setDialogNotice({ isOpen: true, type: 'success', message: msg, title })
  const showError = (msg) => setDialogNotice({ isOpen: true, type: 'error', message: msg })

  const refresh = useCallback(async () => {
    const items = await getMyInventory()
    setGroups(groupByType(items))
  }, [])

  useEffect(() => {
    refresh().finally(() => setLoading(false))
  }, [refresh])

  const handleSelfUse = async (type, itemId) => {
    const handler = SELF_USE_HANDLERS[type]
    if (!handler) return
    setActingType(type)
    setActiveAnim({ type, targetUsername: '' })
    try {
      const result = await handler.fn(itemId)
      showSuccess(handler.message(result))
      await Promise.all([refreshProfile(), refresh()])
    } catch (err) {
      showError(err.message || 'Could not use that item.')
    } finally {
      setActingType(null)
    }
  }

  const handleTargetedUse = async (type, itemId) => {
    const handler = TARGETED_USE_HANDLERS[type]
    if (!handler) return
    const cleanTarget = giftTarget.trim().toLowerCase()
    if (!cleanTarget) {
      showError('Please enter a target username.')
      return
    }
    if (type === 'punching_gloves') {
      // The overlay consumes the glove and runs the live 10-second session
      // — firing the RPC here would eat the item with nothing to punch.
      setGiftTarget('')
      setPunchUse({ itemId, targetUsername: cleanTarget })
      return
    }
    setActingType(type)
    setActiveAnim({ type, targetUsername: cleanTarget })
    try {
      await handler.fn(itemId, cleanTarget)
      showSuccess(handler.message(cleanTarget))
      setGiftTarget('')
      await Promise.all([refreshProfile(), refresh()])
    } catch (err) {
      showError(err.message || 'Could not use that item.')
    } finally {
      setActingType(null)
    }
  }

  const handlePunchClosed = async (res) => {
    setPunchUse(null)
    if (res?.started) {
      showSuccess(
        `🥊 Landed ${res.punches} punch${res.punches === 1 ? '' : 'es'} on @${res.target} — -${res.fameDealt} fame!`,
      )
    } else if (res?.error) {
      showError(res.error)
    }
    try {
      await Promise.all([refreshProfile(), refresh()])
    } catch {
      // Inventory refresh is best-effort here.
    }
  }

  const totalOwned = useMemo(
    () => Object.values(groups).reduce((sum, list) => sum + list.length, 0),
    [groups],
  )

  const filteredTypes = useMemo(() => {
    const types = Object.keys(groups)
    const normalizedSearch = search.trim().toLowerCase()
    const tab = TABS.find((item) => item.key === activeTab)

    const visible = types.filter((type) => {
      const config = ITEMS[type]
      const matchesTab = activeTab === 'all' || tab?.types?.includes(type)
      const matchesSearch =
        !normalizedSearch ||
        config?.name?.toLowerCase().includes(normalizedSearch) ||
        config?.tagline?.toLowerCase().includes(normalizedSearch)
      return matchesTab && matchesSearch
    })

    const latestReceived = (type) =>
      (groups[type] ?? []).reduce((latest, item) => {
        const time = item.created_at ? Date.parse(item.created_at) : 0
        return time > latest ? time : latest
      }, 0)

    return visible.sort((a, b) => {
      if (sortMode === 'rarity') {
        return (RARITY_ORDER[b] ?? 0) - (RARITY_ORDER[a] ?? 0)
      }
      if (sortMode === 'newest') {
        return latestReceived(b) - latestReceived(a) || groups[b].length - groups[a].length
      }
      return groups[b].length - groups[a].length
    })
  }, [activeTab, groups, search, sortMode])

  // Keep a valid selection as filters, search, and inventory change.
  useEffect(() => {
    if (!filteredTypes.length) {
      if (selectedType) setSelectedType(null)
      return
    }
    if (!selectedType || !filteredTypes.includes(selectedType)) {
      setSelectedType(filteredTypes[0])
    }
  }, [filteredTypes, selectedType])

  const filteredQty = useMemo(
    () => filteredTypes.reduce((sum, type) => sum + (groups[type]?.length ?? 0), 0),
    [filteredTypes, groups],
  )

  const selectedConfig = selectedType ? ITEMS[selectedType] : null
  const selectedItems = selectedType ? groups[selectedType] ?? [] : []
  const selectedRarity = selectedType ? rarityOf(selectedType) : 1
  const selectedMeta = RARITY_META[selectedRarity]
  const selectedStats = (selectedType && ITEM_STATS[selectedType]) || { effect: '—', usage: '—' }
  const selectedSelfHandler = selectedType ? SELF_USE_HANDLERS[selectedType] : null
  const selectedTargetHandler = selectedType ? TARGETED_USE_HANDLERS[selectedType] : null
  const selectedTabLabel = TABS.find((tab) => tab.key === activeTab)?.label ?? 'All'
  const selectedSellPrice = SELL_PRICE_BY_RARITY[selectedRarity] ?? 2

  const sellConfig = sellConfirm ? ITEMS[sellConfirm.type] : null
  const sellMeta = sellConfirm ? RARITY_META[rarityOf(sellConfirm.type)] : null
  const sellQty = sellConfirm ? groups[sellConfirm.type]?.length ?? 0 : 0

  const countForTab = (tab) => {
    if (tab.key === 'all') return totalOwned
    return Object.entries(groups).reduce(
      (sum, [type, list]) => (tab.types?.includes(type) ? sum + list.length : sum),
      0,
    )
  }

  const selectItem = (type) => {
    setSelectedType(type)
    setGiftTarget('')
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1179px)').matches) {
      setSheetOpen(true)
    }
  }

  const closeSheet = () => setSheetOpen(false)

  // Lock background scrolling and allow Escape to dismiss the mobile sheet.
  useEffect(() => {
    if (!sheetOpen) return undefined
    const previousOverflow = document.body.style.overflow
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !sellConfirm) setSheetOpen(false)
    }
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [sheetOpen, sellConfirm])

  // Close the custom sort menu when clicking outside it.
  useEffect(() => {
    if (!sortOpen) return undefined
    const handlePointerDown = (event) => {
      if (sortRef.current && !sortRef.current.contains(event.target)) {
        setSortOpen(false)
      }
    }
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setSortOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [sortOpen])

  // Escape closes the sell confirmation.
  useEffect(() => {
    if (!sellConfirm) return undefined
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !selling) setSellConfirm(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [sellConfirm, selling])

  const openSellConfirm = (type) => {
    const price = SELL_PRICE_BY_RARITY[rarityOf(type)] ?? 2
    setSellConfirm({ type, price })
  }

  const cancelSell = () => {
    if (!selling) setSellConfirm(null)
  }

  const handleSell = async () => {
    if (!sellConfirm || selling) return
    const { type, price } = sellConfirm
    const items = groups[type] ?? []
    if (!items.length) {
      setSellConfirm(null)
      showError('That item is no longer in your inventory.')
      return
    }

    setSelling(true)
    try {
      const result = await sellInventoryItem(items[0].id)
      setSellConfirm(null)
      showSuccess(
        `Sold ${ITEMS[type]?.name ?? type} for ${result?.coins_awarded ?? price} coins.`,
        'Item sold',
      )
      // The sale already succeeded; a stale profile refresh shouldn't turn it
      // into an error message.
      await Promise.allSettled([refreshProfile(), refresh()])
    } catch (err) {
      setSellConfirm(null)
      const raw = err.message || 'Could not sell that item.'
      showError(
        /sell_inventory_item|function.*not found|schema cache/i.test(raw)
          ? 'Selling is not enabled on the server yet. Apply the latest database migration and try again.'
          : raw,
      )
    } finally {
      setSelling(false)
    }
  }

  return (
    <div className="inventory-shell">
      <div className="inventory-page">
        {/* Item Action Flying Animation */}
        {activeAnim && (
          <ItemAnimationOverlay
            itemType={activeAnim.type}
            targetUsername={activeAnim.targetUsername}
            onComplete={() => setActiveAnim(null)}
          />
        )}

        {/* Live punch session overlay */}
        {punchUse && (
          <PunchOverlay
            itemId={punchUse.itemId}
            targetUsername={punchUse.targetUsername}
            onClose={handlePunchClosed}
          />
        )}

        {dialogNotice.isOpen && (
          <div className="inv-modal-scrim" onClick={closeDialog}>
            <div className="inv-modal" onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true">
              <span className={`inv-modal-badge ${dialogNotice.type === 'error' ? 'is-error' : 'is-success'}`}>
                {dialogNotice.type === 'error' ? '!' : '✓'}
              </span>
              <h3>{dialogNotice.type === 'error' ? 'Action failed' : dialogNotice.title || 'Item used'}</h3>
              <p>{dialogNotice.message}</p>
              <button type="button" className="inv-btn" onClick={closeDialog}>Continue</button>
            </div>
          </div>
        )}

        {sellConfirm && sellConfig && sellMeta && (
          <div className="inv-modal-scrim" onClick={cancelSell}>
            <div
              className="inv-modal inv-sell-modal"
              onClick={(event) => event.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label={`Sell ${sellConfig.name}`}
              style={{
                '--r-color': sellMeta.color,
                '--r-glow': withAlpha(sellMeta.color, 0.2),
                '--r-soft': withAlpha(sellMeta.color, 0.42),
              }}
            >
              <div className="inv-sell-art">
                <ItemIcon type={sellConfirm.type} />
              </div>
              <p className="inv-sell-kicker">{sellMeta.label} · {sellQty} owned</p>
              <h3>Sell {sellConfig.name}?</h3>
              <p className="inv-sell-copy">
                You'll receive <b>{sellConfirm.price} coins</b> and lose 1 item. This can't be undone.
              </p>
              <div className="inv-sell-actions">
                <button type="button" className="inv-btn" onClick={handleSell} disabled={selling}>
                  {selling ? 'Selling…' : `Sell for ${sellConfirm.price} coins`}
                </button>
                <button type="button" className="inv-btn inv-btn-ghost" onClick={cancelSell} disabled={selling}>
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        <header className="inv-header">
          <div className="inv-header-copy">
            <p className="inv-kicker">Crush Counter <span>//</span> Armory</p>
            <h1 className="inv-title">Inventory</h1>
            <p className="inv-sub">Your collected boosts, battle items, gifts and pet supplies.</p>
          </div>

          <div className="inv-resources">
            <div className="inv-resource">
              <span className="inv-resource-icon" aria-hidden="true">🪙</span>
              <div>
                <b>{Number(profile?.coins ?? 0).toLocaleString()}</b>
                <span>Coins</span>
              </div>
            </div>
            <div className="inv-resource">
              <span className="inv-resource-icon" aria-hidden="true">🎒</span>
              <div>
                <b>{totalOwned}</b>
                <span>Items</span>
              </div>
            </div>
            <Link to="/spin" className="inv-spin-btn">
              <span className="inv-spin-icon" aria-hidden="true">🎡</span>
              <span>
                <b>Spin wheel</b>
                <small>10 coins per spin</small>
              </span>
            </Link>
          </div>
        </header>

        <div className="inv-toolbar">
          <label className="inv-search">
            <span className="inv-search-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.2-3.2" />
              </svg>
            </span>
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search the armory"
              aria-label="Search items"
            />
            {search && (
              <button type="button" className="inv-search-clear" onClick={() => setSearch('')} aria-label="Clear search">
                ×
              </button>
            )}
          </label>

          <div className={`inv-sort ${sortOpen ? 'is-open' : ''}`} ref={sortRef}>
            <span>Sort</span>
            <button
              type="button"
              className="inv-sort-trigger"
              onClick={() => setSortOpen((open) => !open)}
              aria-haspopup="listbox"
              aria-expanded={sortOpen}
              aria-label="Sort items"
            >
              {SORT_OPTIONS.find((option) => option.value === sortMode)?.label ?? 'Newest received'}
              <span className="inv-sort-chevron" aria-hidden="true">⌄</span>
            </button>

            {sortOpen && (
              <div className="inv-sort-menu" role="listbox" aria-label="Sort items">
                {SORT_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={sortMode === option.value}
                    className={`inv-sort-option ${sortMode === option.value ? 'is-active' : ''}`}
                    onClick={() => {
                      setSortMode(option.value)
                      setSortOpen(false)
                    }}
                  >
                    <span>{option.label}</span>
                    {sortMode === option.value && <span className="inv-sort-check" aria-hidden="true">✓</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <nav className="inv-tabs" aria-label="Inventory categories">
          {TABS.map((tab) => {
            const count = countForTab(tab)
            return (
              <button
                key={tab.key}
                type="button"
                className={`inv-tab ${activeTab === tab.key ? 'is-active' : ''}`}
                onClick={() => {
                  setActiveTab(tab.key)
                  setSheetOpen(false)
                }}
                aria-pressed={activeTab === tab.key}
              >
                <span aria-hidden="true">{tab.icon}</span>
                {tab.label}
                <span className="inv-tab-count">{count}</span>
              </button>
            )
          })}
        </nav>

        <div className={`inv-layout ${selectedConfig ? 'has-detail' : ''}`}>
          <section className="inv-main" aria-label="Inventory items">
            <div className="inv-results">
              <span>
                {filteredTypes.length} {filteredTypes.length === 1 ? 'item type' : 'item types'}
                <i>·</i>
                {filteredQty} total
              </span>
              <span className="inv-results-tab">{selectedTabLabel}</span>
            </div>

            {loading ? (
              <div className="inv-grid" aria-hidden="true">
                {Array.from({ length: 8 }).map((_, index) => (
                  <div className="inv-skeleton" key={index} />
                ))}
              </div>
            ) : totalOwned === 0 ? (
              <div className="inv-empty">
                <span className="inv-empty-icon" aria-hidden="true">🎒</span>
                <h2>Your armory is empty</h2>
                <p>Spin the wheel to collect your first item.</p>
                <Link to="/spin" className="inv-btn inv-btn-inline">Go to spin wheel</Link>
              </div>
            ) : filteredTypes.length === 0 ? (
              <div className="inv-empty">
                <span className="inv-empty-icon" aria-hidden="true">🔍</span>
                <h2>No matching items</h2>
                <p>Try another category or clear your search.</p>
                <button
                  type="button"
                  className="inv-btn inv-btn-inline"
                  onClick={() => {
                    setSearch('')
                    setActiveTab('all')
                  }}
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="inv-grid">
                {filteredTypes.map((type) => {
                  const config = ITEMS[type]
                  const items = groups[type]
                  const rarity = rarityOf(type)
                  const meta = RARITY_META[rarity]
                  const isSelected = selectedType === type

                  return (
                    <button
                      key={type}
                      type="button"
                      className={`inv-slot ${isSelected ? 'is-selected' : ''}`}
                      style={{
                        '--r-color': meta.color,
                        '--r-glow': withAlpha(meta.color, 0.24),
                        '--r-soft': withAlpha(meta.color, 0.42),
                      }}
                      onClick={() => selectItem(type)}
                      aria-pressed={isSelected}
                      aria-label={`${config.name}, ${meta.label}, ${items.length} owned`}
                    >
                      <span className="inv-slot-tag">{meta.label}</span>
                      <span className="inv-slot-qty">×{items.length}</span>
                      <span className="inv-slot-art">
                        <ItemIcon type={type} />
                      </span>
                      <span className="inv-slot-name">{config.name}</span>
                      <span className="inv-slot-gem" aria-hidden="true" />
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          {selectedConfig && selectedItems.length > 0 && (
            <>
              <div className={`inv-scrim ${sheetOpen ? 'is-open' : ''}`} onClick={closeSheet} aria-hidden="true" />

              <aside
                className={`inv-detail ${sheetOpen ? 'is-open' : ''}`}
                style={{
                  '--r-color': selectedMeta.color,
                  '--r-glow': withAlpha(selectedMeta.color, 0.2),
                  '--r-soft': withAlpha(selectedMeta.color, 0.42),
                }}
                aria-label={`${selectedConfig.name} details`}
              >
                <span className="inv-sheet-handle" aria-hidden="true" />
                <button type="button" className="inv-detail-close" onClick={closeSheet} aria-label="Close item details">
                  ×
                </button>

                <div className="inv-detail-art">
                  <span className="inv-detail-rarity">{selectedMeta.label}</span>
                  <ItemIcon type={selectedType} />
                  <span className="inv-detail-glow" aria-hidden="true" />
                </div>

                <div className="inv-detail-head">
                  <div>
                    <p className="inv-detail-kicker">{selectedTabLabel} · Item</p>
                    <h2>{selectedConfig.name}</h2>
                  </div>
                  <span className="inv-detail-qty">×{selectedItems.length}</span>
                </div>

                <p className="inv-detail-desc">{selectedConfig.tagline}</p>

                <div className="inv-stats">
                  <div className="inv-stat">
                    <span>Effect</span>
                    <b>{selectedStats.effect}</b>
                  </div>
                  <div className="inv-stat">
                    <span>Usage</span>
                    <b>{selectedStats.usage}</b>
                  </div>
                </div>

                <div className="inv-action">
                  {selectedSelfHandler && (
                    <>
                      <p className="inv-action-note">Ready to use from your armory.</p>
                      <button
                        type="button"
                        className="inv-btn"
                        onClick={() => handleSelfUse(selectedType, selectedItems[0].id)}
                        disabled={actingType === selectedType}
                      >
                        {actingType === selectedType ? 'Using…' : 'Use item'}
                      </button>
                    </>
                  )}

                  {selectedTargetHandler && (
                    <>
                      <p className="inv-action-note">Choose who receives this item.</p>
                      <UsernameSearchInput
                        className="inv-target-search"
                        value={giftTarget}
                        onChange={setGiftTarget}
                        excludeUsername={profile?.username}
                        placeholder="target username"
                      />
                      <button
                        type="button"
                        className="inv-btn"
                        onClick={() => handleTargetedUse(selectedType, selectedItems[0].id)}
                        disabled={actingType === selectedType || !giftTarget.trim()}
                      >
                        {actingType === selectedType ? 'Using…' : selectedTargetHandler.cta}
                      </button>
                    </>
                  )}

                  {!selectedSelfHandler && !selectedTargetHandler && (
                    <p className="inv-noaction">
                      This is a collectible gift item. No use action is available from the armory yet.
                    </p>
                  )}

                  <div className="inv-action-divider" />
                  <button
                    type="button"
                    className="inv-btn inv-btn-sell"
                    onClick={() => openSellConfirm(selectedType)}
                  >
                    <span aria-hidden="true">🪙</span>
                    Sell one for {selectedSellPrice} coins
                  </button>
                </div>

                <div className="inv-detail-foot">
                  <span>Crush Counter armory</span>
                  <span className="inv-detail-dots" aria-hidden="true">◆ ◆ ◆</span>
                </div>
              </aside>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
