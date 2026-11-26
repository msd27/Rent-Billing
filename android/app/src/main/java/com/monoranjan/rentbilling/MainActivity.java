package com.monoranjan.rentbilling;

import android.animation.ValueAnimator;
import android.graphics.ImageDecoder;
import android.graphics.drawable.Animatable2;
import android.graphics.drawable.AnimatedImageDrawable;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import androidx.annotation.RequiresApi;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;
import java.io.IOException;

public class MainActivity extends BridgeActivity {
    private static final String INTRO_ASSET = "public/startup-intro.webp";
    private static final long INTRO_TIMEOUT_MS = 6500;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            SplashScreen splash = SplashScreen.installSplashScreen(this);
            if (ValueAnimator.areAnimatorsEnabled()) {
                int splashDuration = getResources().getInteger(R.integer.system_splash_duration_ms);
                // Keep the system window attached so the final brush stroke keeps animating.
                long finishAt = SystemClock.uptimeMillis() + splashDuration;
                splash.setKeepOnScreenCondition(() -> SystemClock.uptimeMillis() < finishAt);
            }
        }
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void load() {
        WebView webView = findViewById(com.getcapacitor.android.R.id.webview);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ||
            (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P &&
                (!ValueAnimator.areAnimatorsEnabled() || showStartupIntro(webView)))) {
            webView.addJavascriptInterface(new NativeStartup(), "RentBillingNativeStartup");
        }
        super.load();
    }

    @RequiresApi(Build.VERSION_CODES.P)
    private boolean showStartupIntro(WebView webView) {
        AnimatedImageDrawable animation;
        try {
            Drawable drawable = ImageDecoder.decodeDrawable(ImageDecoder.createSource(getAssets(), INTRO_ASSET));
            if (!(drawable instanceof AnimatedImageDrawable)) {
                return false;
            }
            animation = (AnimatedImageDrawable) drawable;
        } catch (IOException error) {
            Log.w("RentBilling", "Unable to load the native startup animation", error);
            return false;
        }

        ViewGroup content = findViewById(android.R.id.content);
        FrameLayout intro = new FrameLayout(this);
        intro.setBackgroundColor(getColor(R.color.ic_launcher_background));
        intro.setClickable(true);

        ImageView logo = new ImageView(this);
        logo.setImageDrawable(animation);
        logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        DisplayMetrics screen = getResources().getDisplayMetrics();
        int size = Math.round(Math.min(480 * screen.density, Math.min(screen.widthPixels * 0.86f, screen.heightPixels * 0.72f)));
        intro.addView(logo, new FrameLayout.LayoutParams(size, size, Gravity.CENTER));

        int accessibility = webView.getImportantForAccessibility();
        webView.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        content.addView(intro, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        Runnable dismissIntro = () -> {
            animation.clearAnimationCallbacks();
            animation.stop();
            content.removeView(intro);
            webView.setImportantForAccessibility(accessibility);
        };
        animation.setRepeatCount(0);
        animation.registerAnimationCallback(new Animatable2.AnimationCallback() {
            @Override
            public void onAnimationEnd(Drawable drawable) {
                intro.removeCallbacks(dismissIntro);
                dismissIntro.run();
            }
        });
        intro.postDelayed(dismissIntro, INTRO_TIMEOUT_MS);
        intro.post(animation::start);
        return true;
    }

    public static final class NativeStartup {
        @JavascriptInterface
        public boolean isHandled() {
            return true;
        }
    }
}
