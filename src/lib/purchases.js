import { Capacitor, registerPlugin } from '@capacitor/core'
import { supabase } from '../supabaseClient'

const GooglePlayBilling = registerPlugin('GooglePlayBilling')
const COIN_PRODUCT_ID = 'coins_100'

let initializationPromise = null
let purchaseListener = null
const processingTokens = new Set()

/**
 * Starts native billing and replays any purchased tokens left unconsumed by a
 * previous app session.
 */
export async function initPurchases() {
  if (!Capacitor.isNativePlatform()) return false
  if (initializationPromise) return initializationPromise

  initializationPromise = (async () => {
    purchaseListener = await GooglePlayBilling.addListener('purchasePending', async ({ purchaseToken }) => {
      if (!purchaseToken || processingTokens.has(purchaseToken)) return
      processingTokens.add(purchaseToken)

      try {
        const { error } = await supabase.rpc('grant_google_play_coins', {
          p_product_id: COIN_PRODUCT_ID,
          p_purchase_token: purchaseToken,
        })
        if (error) throw error
        await GooglePlayBilling.completePurchase({ purchaseToken })
        window.dispatchEvent(new CustomEvent('crush-counter:coins-purchased'))
      } catch (error) {
        // Do not consume on failure. The native restore query will replay this
        // token on the next connection so the user does not lose the purchase.
        console.error('Could not grant purchased coins', error)
      } finally {
        processingTokens.delete(purchaseToken)
      }
    })

    await GooglePlayBilling.addListener('billingError', ({ message }) => {
      console.error(message || 'Google Play Billing error')
    })
    await GooglePlayBilling.initialize()
    return true
  })()

  try {
    return await initializationPromise
  } catch (error) {
    initializationPromise = null
    purchaseListener?.remove?.()
    purchaseListener = null
    throw error
  }
}

export async function getCoinProductDetails() {
  await initPurchases()
  if (!Capacitor.isNativePlatform()) return null
  return GooglePlayBilling.getProductDetails({ productId: COIN_PRODUCT_ID })
}

export async function purchaseCoins(productId = COIN_PRODUCT_ID) {
  await initPurchases()
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Google Play purchases are only available in the Android app.')
  }
  return GooglePlayBilling.purchaseCoins({ productId })
}

export async function restorePurchases() {
  await initPurchases()
  if (!Capacitor.isNativePlatform()) return false
  await GooglePlayBilling.restorePurchases()
  return true
}
