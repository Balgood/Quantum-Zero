# ClankWidget

Clanker ecosystem market desk and native widget companion.

## Web app
- React + Vite
- Cloudflare Pages Functions
- Clanker.world public API (no API key)
- Responsive market desk, token search, watchlist and Widget Studio

## Android companion
The native Android project lives in `android/` and uses Kotlin, Jetpack Glance and WorkManager.

- Base network (chain ID 8453)
- Resizable home-screen widget with compact and wide layouts
- Shows the current trending token, price, 24-hour change and volume
- Lime, blue and amber accent settings
- Imports the `clankwidget-config.json` file exported by Widget Studio
- Manual refresh plus a 30-minute periodic refresh request (Android may defer background work to protect battery)

### Build the APK
Open the `android/` directory in Android Studio, or run:

```bash
gradle :app:assembleDebug
```

The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.

GitHub Actions also builds the debug APK when files in `android/` change. Download it from the workflow run's Artifacts section as `clankwidget-android-debug`.

### Install and add the widget
1. Install the debug APK on your Android phone.
2. Open ClankWidget once and optionally import your exported JSON configuration.
3. Long-press an empty area of the home screen, open Widgets, find ClankWidget, then drag it onto the home screen.
4. Use the refresh action on the widget when you want to request an immediate update.

The app does not request wallet access, signatures or transactions. It reads public token data only.

## Windows
The Windows Widgets Board companion is not included in this Android build. It needs a separate Windows App SDK widget provider and will be developed separately.

## Development
```bash
npm install
npm run dev
npm run build
```
