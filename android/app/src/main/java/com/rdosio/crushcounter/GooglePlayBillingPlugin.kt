package com.rdosio.crushcounter

import com.android.billingclient.api.Purchase
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "GooglePlayBilling")
class GooglePlayBillingPlugin : Plugin() {
    private lateinit var billingManager: BillingManager

    override fun load() {
        billingManager = BillingManager(
            context = context,
            onPurchaseReady = ::notifyPurchaseReady,
            onError = { message -> notifyError(message) }
        )
    }

    @PluginMethod
    fun initialize(call: PluginCall) {
        billingManager.startConnection()
        call.resolve()
    }

    @PluginMethod
    fun getProductDetails(call: PluginCall) {
        billingManager.queryProductDetails { details ->
            if (details == null) {
                call.reject("Product ${BillingManager.PRODUCT_ID} is unavailable")
                return@queryProductDetails
            }
            val offer = details.oneTimePurchaseOfferDetailsList?.firstOrNull()
            call.resolve(JSObject().apply {
                put("productId", details.productId)
                put("title", details.title)
                put("description", details.description)
                put("formattedPrice", offer?.formattedPrice ?: "")
                put("priceAmountMicros", offer?.priceAmountMicros ?: 0L)
                put("priceCurrencyCode", offer?.priceCurrencyCode ?: "")
            })
        }
    }

    @PluginMethod
    fun purchaseCoins(call: PluginCall) {
        val productId = call.getString("productId", BillingManager.PRODUCT_ID)
        if (productId != BillingManager.PRODUCT_ID) {
            call.reject("Unsupported product: $productId")
            return
        }
        val activity = activity
        if (activity == null) {
            call.reject("Google Play Billing requires an active Activity")
            return
        }
        billingManager.launchCoinPurchase(activity) { launched, error ->
            if (launched) call.resolve()
            else call.reject(error ?: "Could not start Google Play purchase")
        }
    }

    @PluginMethod
    fun completePurchase(call: PluginCall) {
        val token = call.getString("purchaseToken")
        if (token.isNullOrBlank()) {
            call.reject("Missing purchase token")
            return
        }
        billingManager.consumePurchase(token) { consumed, error ->
            if (consumed) call.resolve()
            else call.reject(error ?: "Could not consume purchase")
        }
    }

    @PluginMethod
    fun restorePurchases(call: PluginCall) {
        billingManager.restoreUnconsumedPurchases()
        call.resolve()
    }

    override fun handleOnStart() {
        billingManager.startConnection()
        super.handleOnStart()
    }

    override fun handleOnDestroy() {
        billingManager.close()
        super.handleOnDestroy()
    }

    private fun notifyPurchaseReady(purchase: Purchase) {
        notifyListeners("purchasePending", JSObject().apply {
            put("productId", BillingManager.PRODUCT_ID)
            put("purchaseToken", purchase.purchaseToken)
            purchase.orderId?.let { put("orderId", it) }
        })
    }

    private fun notifyError(message: String) {
        notifyListeners("billingError", JSObject().apply { put("message", message) })
    }
}
