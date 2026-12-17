package com.rdosio.crushcounter;

import com.getcapacitor.BridgeActivity;
import com.rdosio.crushcounter.GooglePlayBillingPlugin;
import com.rdosio.crushcounter.WhisperInlineAdPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(WhisperInlineAdPlugin.class);
        registerPlugin(GooglePlayBillingPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
