package com.mapstar.app;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/**
 * Periodic revival for the persistent call watcher. Aggressive OEM battery
 * managers eventually kill even sticky foreground services on devices that
 * haven't opened Mapstar for a while; WorkManager's periodic schedule
 * (minimum 15 minutes) re-starts it when the system next runs scheduled
 * work. start() is credential-gated and idempotent.
 */
public class WatcherRevivalWorker extends Worker {

    public WatcherRevivalWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        PersistentCallService.start(getApplicationContext());
        return Result.success();
    }
}
