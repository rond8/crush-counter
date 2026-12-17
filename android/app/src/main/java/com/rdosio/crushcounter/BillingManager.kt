package com.rdosio.crushcounter

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.ConsumeParams
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.PurchasesUpdatedListener
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams

/**
 * Lifecycle-safe wrapper around Google Play Billing for the consumable coin pack.
 *
 * The host supplies the authenticated coin-grant callback. The purchase token is
 * consumed only after that callback confirms the server grant succeeded.
 */
class BillingManager(
    context: Context,
    private val onPurchaseReady: (Purchase) -> Unit,
    private val onError: (String) -> Unit = {}
) : PurchasesUpdatedListener {
    companion object {
        const val PRODUCT_ID = "coins_100"
        const val COIN_AMOUNT = 100
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val announcedTokens = mutableSetOf<String>()
    private val billingClient: BillingClient
    private val pendingProductCallbacks = mutableListOf<(ProductDetails?) -> Unit>()
    private var reconnectAttempt = 0
    private var connectionInProgress = false
    private var productDetails: ProductDetails? = null

    init {
        billingClient = BillingClient.newBuilder(context.applicationContext)
            .setListener(this)
            .enablePendingPurchases(
                PendingPurchasesParams.newBuilder()
                    .enableOneTimeProducts()
                    .build()
            )
            .build()
    }

    fun startConnection() {
        if (billingClient.isReady) {
            queryProductDetails { restoreUnconsumedPurchases() }
            return
        }
        if (connectionInProgress) return
        connectionInProgress = true

        billingClient.startConnection(object : BillingClientStateListener {
            override fun onBillingSetupFinished(billingResult: BillingResult) {
                connectionInProgress = false
                if (billingResult.responseCode == BillingClient.BillingResponseCode.OK) {
                    reconnectAttempt = 0
                    queryProductDetails { restoreUnconsumedPurchases() }
                } else {
                    onError("Google Play Billing unavailable: ${billingResult.debugMessage}")
                    scheduleReconnect()
                }
            }

            override fun onBillingServiceDisconnected() {
                connectionInProgress = false
                scheduleReconnect()
            }
        })
    }

    fun queryProductDetails(onComplete: (ProductDetails?) -> Unit = {}) {
        pendingProductCallbacks += onComplete
        if (!billingClient.isReady) {
            startConnection()
            return
        }

        executeProductDetailsQuery()
    }

    private fun executeProductDetailsQuery() {
        if (!billingClient.isReady || pendingProductCallbacks.isEmpty()) return

        val product = QueryProductDetailsParams.Product.newBuilder()
            .setProductId(PRODUCT_ID)
            .setProductType(BillingClient.ProductType.INAPP)
            .build()
        val params = QueryProductDetailsParams.newBuilder()
            .setProductList(listOf(product))
            .build()

        billingClient.queryProductDetailsAsync(params) { billingResult, result ->
            if (billingResult.responseCode == BillingClient.BillingResponseCode.OK) {
                productDetails = result.productDetailsList.firstOrNull { it.productId == PRODUCT_ID }
            } else {
                onError("Could not load coin pack: ${billingResult.debugMessage}")
            }
            val callbacks = pendingProductCallbacks.toList()
            pendingProductCallbacks.clear()
            callbacks.forEach { it(productDetails) }
        }
    }

    fun launchCoinPurchase(activity: Activity, onLaunched: (Boolean, String?) -> Unit = { _, _ -> }) {
        queryProductDetails { details ->
            if (details == null) {
                onLaunched(false, "The coin pack is not available in Google Play yet.")
                return@queryProductDetails
            }

            val offerToken = details.oneTimePurchaseOfferDetailsList
                ?.firstOrNull()
                ?.offerToken
            if (offerToken.isNullOrBlank()) {
                onLaunched(false, "Google Play did not return an offer for this product.")
                return@queryProductDetails
            }

            val productParams = BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(details)
                .setOfferToken(offerToken)
                .build()
            val flowParams = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(listOf(productParams))
                .build()
            val result = billingClient.launchBillingFlow(activity, flowParams)
            onLaunched(
                result.responseCode == BillingClient.BillingResponseCode.OK,
                if (result.responseCode == BillingClient.BillingResponseCode.OK) null else result.debugMessage
            )
        }
    }

    /** Replays purchases that were still owned because the app stopped before consuming them. */
    fun restoreUnconsumedPurchases() {
        if (!billingClient.isReady) {
            startConnection()
            return
        }

        val params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.INAPP)
            .build()
        billingClient.queryPurchasesAsync(params) { billingResult, purchases ->
            if (billingResult.responseCode == BillingClient.BillingResponseCode.OK) {
                // Allow a previously announced token to be replayed if the
                // JavaScript grant failed before the token was consumed.
                announcedTokens.clear()
                processPurchases(purchases)
            } else {
                onError("Could not restore purchases: ${billingResult.debugMessage}")
            }
        }
    }

    /** Consume only after the authenticated server has granted the virtual currency. */
    fun consumePurchase(purchaseToken: String, onComplete: (Boolean, String?) -> Unit) {
        if (!billingClient.isReady) {
            onComplete(false, "Google Play Billing is not connected.")
            return
        }
        val params = ConsumeParams.newBuilder()
            .setPurchaseToken(purchaseToken)
            .build()
        billingClient.consumeAsync(params) { billingResult, _ ->
            val success = billingResult.responseCode == BillingClient.BillingResponseCode.OK
            if (success) announcedTokens.remove(purchaseToken)
            onComplete(success, if (success) null else billingResult.debugMessage)
        }
    }

    override fun onPurchasesUpdated(
        billingResult: BillingResult,
        purchases: MutableList<Purchase>?
    ) {
        when {
            billingResult.responseCode == BillingClient.BillingResponseCode.OK && purchases != null ->
                processPurchases(purchases)
            billingResult.responseCode != BillingClient.BillingResponseCode.USER_CANCELED ->
                onError("Purchase failed: ${billingResult.debugMessage}")
        }
    }

    fun close() {
        mainHandler.removeCallbacksAndMessages(null)
        if (billingClient.isReady) billingClient.endConnection()
    }

    private fun processPurchases(purchases: List<Purchase>) {
        purchases
            .filter { it.products.contains(PRODUCT_ID) }
            .filter { it.purchaseState == Purchase.PurchaseState.PURCHASED }
            .forEach { purchase ->
                if (announcedTokens.add(purchase.purchaseToken)) onPurchaseReady(purchase)
            }
    }

    private fun scheduleReconnect() {
        val delay = (1000L shl reconnectAttempt.coerceAtMost(5)).coerceAtMost(30_000L)
        reconnectAttempt++
        mainHandler.removeCallbacksAndMessages(null)
        mainHandler.postDelayed({ startConnection() }, delay)
    }
}
