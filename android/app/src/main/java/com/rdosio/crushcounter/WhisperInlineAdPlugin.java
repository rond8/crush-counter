package com.rdosio.crushcounter;

import android.app.Activity;
import android.content.Context;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;

import com.getcapacitor.Bridge;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.AdSize;
import com.google.android.gms.ads.AdView;

import java.util.HashMap;
import java.util.Map;

@CapacitorPlugin(name = "WhisperInlineAd")
public class WhisperInlineAdPlugin extends Plugin {
    private final Map<String, AdView> adViews = new HashMap<>();

    @PluginMethod
    public void updateBanner(PluginCall call) {
        String placementId = call.getString("placementId");
        String adUnitId = call.getString("adUnitId");
        if (placementId == null || adUnitId == null) {
            call.reject("Missing inline ad placement or unit ID");
            return;
        }

        Activity activity = getActivity();
        Context context = getContext();
        Bridge bridge = getBridge();
        if (activity == null || context == null || bridge == null) {
            call.reject("Ad view is unavailable");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                View content = activity.findViewById(android.R.id.content);
                if (!(content instanceof ViewGroup)) {
                    call.reject("Could not locate app content view");
                    return;
                }
                ViewGroup root = (ViewGroup) content;
                WebView webView = bridge.getWebView();
                int[] rootLocation = new int[2];
                int[] webLocation = new int[2];
                root.getLocationOnScreen(rootLocation);
                webView.getLocationOnScreen(webLocation);

                float density = context.getResources().getDisplayMetrics().density;
                int widthDp = Math.max(1, call.getInt("width", 320));
                AdSize size = AdSize.getCurrentOrientationAnchoredAdaptiveBannerAdSize(context, widthDp);
                int adWidthPx = size.getWidthInPixels(context);
                int adHeightPx = size.getHeightInPixels(context);
                int slotX = call.getInt("x", 0);
                int slotY = call.getInt("y", 0);
                int slotWidth = call.getInt("width", widthDp);
                int xPx = webLocation[0] - rootLocation[0] + Math.round(slotX * density);
                int yPx = webLocation[1] - rootLocation[1] + Math.round(slotY * density);
                xPx += Math.max(0, (Math.round(slotWidth * density) - adWidthPx) / 2);

                AdView adView = adViews.get(placementId);
                if (adView == null || !adUnitId.equals(adView.getAdUnitId())) {
                    if (adView != null) {
                        root.removeView(adView);
                        adView.destroy();
                    }
                    adView = new AdView(context);
                    adView.setAdUnitId(adUnitId);
                    adView.setAdSize(size);
                    adViews.put(placementId, adView);
                    root.addView(adView);
                    adView.loadAd(new AdRequest.Builder().build());
                }

                FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(adWidthPx, adHeightPx, Gravity.TOP | Gravity.LEFT);
                params.leftMargin = xPx;
                params.topMargin = yPx;
                adView.setLayoutParams(params);
                adView.setVisibility(View.VISIBLE);
                call.resolve();
            } catch (Exception error) {
                call.reject("Could not show inline banner", error);
            }
        });
    }

    @PluginMethod
    public void removeBanner(PluginCall call) {
        String placementId = call.getString("placementId");
        if (placementId == null) {
            call.resolve();
            return;
        }
        Activity activity = getActivity();
        if (activity == null) {
            AdView adView = adViews.remove(placementId);
            if (adView != null) adView.destroy();
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            AdView adView = adViews.remove(placementId);
            if (adView == null) {
                call.resolve();
                return;
            }
            View content = activity.findViewById(android.R.id.content);
            if (content instanceof ViewGroup) ((ViewGroup) content).removeView(adView);
            adView.destroy();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        Activity activity = getActivity();
        Runnable cleanup = () -> {
            for (AdView adView : adViews.values()) {
                adView.destroy();
            }
            adViews.clear();
        };
        if (activity != null) {
            activity.runOnUiThread(cleanup);
        } else {
            cleanup.run();
        }
        super.handleOnDestroy();
    }
}
