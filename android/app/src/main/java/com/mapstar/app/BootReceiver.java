package com.mapstar.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Restarts the persistent call watcher after a device reboot, so closed-app
 * ringing keeps working without the user reopening Mapstar first.
 */
public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
            PersistentCallService.start(context);
        }
    }
}
